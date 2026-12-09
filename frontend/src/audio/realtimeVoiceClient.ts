import { api, getAuthToken } from '../api/client';
import type {
  EmotionAnalysisResponse,
  OrbState,
  TranscriptTurn,
  VoiceSessionStartResponse,
} from '../types';

export interface VoiceClientCallbacks {
  onStateChange: (state: OrbState) => void;
  onInputLevel: (level: number, bins: Uint8Array) => void;
  onOutputLevel: (level: number, bins: Uint8Array) => void;
  onLiveCaption: (role: 'user' | 'assistant', text: string) => void;
  onTurnComplete: (turns: TranscriptTurn[]) => void;
  onEmotionUpdate: (analysis: EmotionAnalysisResponse) => void;
  onToolActivity: (label: string | null) => void;
  onError: (message: string) => void;
}

const PCM16_CAPTURE_WORKLET = `
class Pcm16CaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.targetRate = 16000;
    this.buffer = [];
    this.inputRate = sampleRate;
    this.ratio = this.inputRate / this.targetRate;
    this.phase = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];
    for (let i = 0; i < channel.length; i++) {
      this.phase += 1;
      if (this.phase >= this.ratio) {
        this.phase -= this.ratio;
        const s = Math.max(-1, Math.min(1, channel[i]));
        this.buffer.push(s < 0 ? s * 0x8000 : s * 0x7fff);
      }
    }
    if (this.buffer.length >= 320) {
      const chunk = new Int16Array(this.buffer.splice(0, 320));
      this.port.postMessage(chunk.buffer, [chunk.buffer]);
    }
    return true;
  }
}
registerProcessor('pcm16-capture-processor', Pcm16CaptureProcessor);
`;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToInt16(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

export class RealtimeVoiceClient {
  private callbacks: VoiceClientCallbacks;
  private sessionInfo: VoiceSessionStartResponse | null = null;
  private audioCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private inputAnalyser: AnalyserNode | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private meterRaf: number | null = null;
  private muted = false;
  private state: OrbState = 'idle';

  // OpenAI WebRTC
  private pc: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private remoteAudioEl: HTMLAudioElement | null = null;
  private pendingAssistantText = '';

  // Gemini WebSocket
  private ws: WebSocket | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private nextPlayTime = 0;
  private activeSources: Set<AudioBufferSourceNode> = new Set();

  // Optional consented recording
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private recordingDest: MediaStreamAudioDestinationNode | null = null;

  // Conversation & Emotion telemetry
  private turns: TranscriptTurn[] = [];
  private voiceSignalsConsented = false;
  private bargeInCount = 0;
  private lockedLanguage = '';

  constructor(callbacks: VoiceClientCallbacks) {
    this.callbacks = callbacks;
  }

  private setState(next: OrbState) {
    this.state = next;
    this.callbacks.onStateChange(next);
  }

  async connect(
    sessionInfo: VoiceSessionStartResponse,
    options: { recordingConsented: boolean; voiceSignalsConsented: boolean },
  ): Promise<void> {
    this.sessionInfo = sessionInfo;
    this.voiceSignalsConsented = options.voiceSignalsConsented;
    this.lockedLanguage =
      sessionInfo.language && !sessionInfo.language.toLowerCase().startsWith('auto')
        ? sessionInfo.language
        : '';
    this.turns = [];
    this.bargeInCount = 0;
    this.setState('connecting');

    this.audioCtx = new AudioContext({ latencyHint: 'interactive' });
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }

    this.micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });

    const micSource = this.audioCtx.createMediaStreamSource(this.micStream);
    this.inputAnalyser = this.audioCtx.createAnalyser();
    this.inputAnalyser.fftSize = 256;
    micSource.connect(this.inputAnalyser);

    this.outputAnalyser = this.audioCtx.createAnalyser();
    this.outputAnalyser.fftSize = 256;

    if (options.recordingConsented && typeof MediaRecorder !== 'undefined') {
      this.recordingDest = this.audioCtx.createMediaStreamDestination();
      micSource.connect(this.recordingDest);
      this.recordedChunks = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      try {
        this.mediaRecorder = mimeType
          ? new MediaRecorder(this.recordingDest.stream, { mimeType })
          : new MediaRecorder(this.recordingDest.stream);
        this.mediaRecorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) this.recordedChunks.push(ev.data);
        };
        this.mediaRecorder.start(1000);
      } catch {
        this.mediaRecorder = null;
      }
    }

    this.startAudioMeterLoop();

    if (sessionInfo.provider === 'openai' && sessionInfo.transport === 'webrtc') {
      await this.connectOpenAIWebRTC(sessionInfo);
    } else if (sessionInfo.provider === 'gemini') {
      await this.connectGeminiWebSocket(sessionInfo);
    } else {
      throw new Error(`Unsupported transport for provider ${sessionInfo.provider}`);
    }
  }

  private async connectOpenAIWebRTC(info: VoiceSessionStartResponse): Promise<void> {
    if (!info.client_secret || !info.webrtc_url || !this.micStream) {
      throw new Error('Missing OpenAI Realtime session credentials');
    }

    const pc = new RTCPeerConnection();
    this.pc = pc;

    this.micStream.getTracks().forEach((track) => pc.addTrack(track, this.micStream!));

    pc.ontrack = (event) => {
      const stream = event.streams[0];
      if (!stream) return;

      const audio = document.createElement('audio');
      audio.srcObject = stream;
      audio.autoplay = true;
      this.remoteAudioEl = audio;

      if (this.audioCtx && this.outputAnalyser) {
        const remoteSrc = this.audioCtx.createMediaStreamSource(stream);
        remoteSrc.connect(this.outputAnalyser);
        if (this.recordingDest) {
          remoteSrc.connect(this.recordingDest);
        }
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        this.callbacks.onError('Voice connection interrupted. You can reconnect anytime.');
        this.setState('disconnected');
      }
    };

    const dc = pc.createDataChannel('oai-events');
    this.dataChannel = dc;

    dc.onopen = () => {
      this.setState('listening');
      const langNote = this.lockedLanguage
        ? ` Speak strictly in ${this.lockedLanguage} ONLY.`
        : '';
      dc.send(
        JSON.stringify({
          type: 'response.create',
          response: {
            instructions: `Warmly welcome the user aloud right now by saying "Welcome to Vaibhav's AURA" (always pronounce the creator's name as "Vaibhav" with a soft V, never a hard B) and briefly asking what is on their mind today.${langNote}`,
          },
        }),
      );
    };

    dc.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        this.handleOpenAIEvent(msg);
      } catch {
        // ignore non-JSON frames
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    const sdpResp = await fetch(info.webrtc_url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${info.client_secret}`,
        'Content-Type': 'application/sdp',
      },
      body: offer.sdp || '',
    });

    if (!sdpResp.ok) {
      const errText = await sdpResp.text();
      throw new Error(`OpenAI WebRTC negotiation failed (${sdpResp.status}): ${errText.slice(0, 220)}`);
    }

    const answerSdp = await sdpResp.text();
    await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
  }

  private async handleOpenAIEvent(event: Record<string, any>) {
    const type = event.type as string;

    switch (type) {
      case 'input_audio_buffer.speech_started': {
        if (this.state === 'speaking') {
          this.bargeInCount += 1;
          this.setState('interrupted');
          setTimeout(() => {
            if (this.state === 'interrupted') this.setState('listening');
          }, 260);
        } else {
          this.setState('listening');
        }
        break;
      }
      case 'input_audio_buffer.speech_stopped': {
        this.setState('processing');
        break;
      }
      case 'output_audio_buffer.started':
      case 'response.audio.delta': {
        if (this.state !== 'speaking') {
          this.setState('speaking');
        }
        break;
      }
      case 'output_audio_buffer.stopped':
      case 'response.done': {
        if (this.pendingAssistantText.trim()) {
          this.turns.push({ role: 'assistant', text: this.pendingAssistantText.trim() });
          this.callbacks.onTurnComplete([...this.turns]);
          this.pendingAssistantText = '';
        }
        this.setState('listening');
        break;
      }
      case 'conversation.item.input_audio_transcription.completed': {
        const transcript = (event.transcript || '').trim();
        if (transcript) {
          this.turns.push({ role: 'user', text: transcript });
          this.callbacks.onLiveCaption('user', transcript);
          this.callbacks.onTurnComplete([...this.turns]);
          void this.runEmotionCheck(transcript, this.bargeInCount > 0);
          this.bargeInCount = 0;
        }
        break;
      }
      case 'response.audio_transcript.delta':
      case 'response.output_audio_transcript.delta': {
        const delta = event.delta || '';
        this.pendingAssistantText += delta;
        this.callbacks.onLiveCaption('assistant', this.pendingAssistantText);
        break;
      }
      case 'response.function_call_arguments.done': {
        const callId = event.call_id;
        const name = event.name;
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(event.arguments || '{}');
        } catch {
          args = {};
        }
        await this.executeAndReplyOpenAITool(callId, name, args);
        break;
      }
      case 'error': {
        const msg = event.error?.message || 'Realtime voice provider error';
        this.callbacks.onError(msg);
        break;
      }
    }
  }

  private async executeAndReplyOpenAITool(
    callId: string,
    toolName: string,
    args: Record<string, unknown>,
  ) {
    if (!this.dataChannel || this.dataChannel.readyState !== 'open') return;
    const labelMap: Record<string, string> = {
      search_knowledge_base: 'Consulting your Knowledge Center…',
      recall_memory: 'Recalling past mentoring context…',
      save_memory_observation: 'Saving insight to memory…',
    };
    this.callbacks.onToolActivity(labelMap[toolName] || `Running ${toolName}…`);
    try {
      const result = await api.executeVoiceTool({
        tool_name: toolName,
        arguments: args,
        mentor_id: this.sessionInfo?.mentor_id,
        session_id: this.sessionInfo?.session_id,
      });
      this.dataChannel.send(
        JSON.stringify({
          type: 'conversation.item.create',
          item: {
            type: 'function_call_output',
            call_id: callId,
            output: JSON.stringify(result),
          },
        }),
      );
      this.dataChannel.send(JSON.stringify({ type: 'response.create' }));
    } catch (err) {
      this.callbacks.onError(err instanceof Error ? err.message : 'Tool lookup failed');
    } finally {
      this.callbacks.onToolActivity(null);
    }
  }

  private async connectGeminiWebSocket(info: VoiceSessionStartResponse): Promise<void> {
    if (!info.ws_path || !this.audioCtx || !this.micStream) {
      throw new Error('Missing Gemini Live WebSocket configuration');
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const base = import.meta.env.VITE_WS_BASE_URL || `${proto}//${window.location.host}`;
    const token = getAuthToken() || '';
    const url = `${base}${info.ws_path}?mode=${encodeURIComponent(info.mode)}&voice=${encodeURIComponent(
      info.voice,
    )}&language=${encodeURIComponent(info.language || '')}&token=${encodeURIComponent(
      token,
    )}&voice_signals_consented=${this.voiceSignalsConsented}`;

    const blob = new Blob([PCM16_CAPTURE_WORKLET], { type: 'application/javascript' });
    const workletUrl = URL.createObjectURL(blob);
    await this.audioCtx.audioWorklet.addModule(workletUrl);
    URL.revokeObjectURL(workletUrl);

    const micSource = this.audioCtx.createMediaStreamSource(this.micStream);
    this.workletNode = new AudioWorkletNode(this.audioCtx, 'pcm16-capture-processor');
    micSource.connect(this.workletNode);

    const ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.nextPlayTime = this.audioCtx.currentTime;

    this.workletNode.port.onmessage = (ev) => {
      if (this.muted || ws.readyState !== WebSocket.OPEN) return;
      ws.send(ev.data as ArrayBuffer);
    };

    ws.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) {
        this.setState('speaking');
        this.playGeminiPcm24kBytes(ev.data);
        return;
      }
      const msg = JSON.parse(ev.data);
      if (msg.type === 'ready') {
        this.setState('listening');
      } else if (msg.type === 'audio_delta') {
        this.setState('speaking');
        this.playGeminiPcm24k(msg.data);
      } else if (msg.type === 'interrupted') {
        this.flushGeminiPlayback();
        this.setState('interrupted');
        setTimeout(() => {
          if (this.state === 'interrupted') this.setState('listening');
        }, 260);
      } else if (msg.type === 'transcript') {
        const role = msg.role === 'user' ? 'user' : 'assistant';
        const text = (msg.text || '').trim();
        if (text) {
          this.callbacks.onLiveCaption(role, text);
          const last = this.turns[this.turns.length - 1];
          if (last && last.role === role) {
            last.text = `${last.text} ${text}`.trim();
          } else {
            this.turns.push({ role, text });
          }
          this.callbacks.onTurnComplete([...this.turns]);
          if (role === 'user') {
            void this.runEmotionCheck(text, false);
          }
        }
      } else if (msg.type === 'turn_complete') {
        this.setState('listening');
      } else if (msg.type === 'error') {
        this.callbacks.onError(msg.message || 'Gemini Live connection error');
        this.setState('disconnected');
      }
    };

    ws.onclose = () => {
      if (this.state !== 'idle' && this.state !== 'disconnected') {
        this.setState('disconnected');
      }
    };
  }

  private playGeminiPcm24kBytes(buffer: ArrayBuffer) {
    const int16 = new Int16Array(buffer);
    this.schedulePcm24kPlayback(int16);
  }

  private playGeminiPcm24k(base64: string) {
    const int16 = base64ToInt16(base64);
    this.schedulePcm24kPlayback(int16);
  }

  private schedulePcm24kPlayback(int16: Int16Array) {
    if (!this.audioCtx || !this.outputAnalyser || int16.length === 0) return;
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768;
    }
    const audioBuffer = this.audioCtx.createBuffer(1, float32.length, 24000);
    audioBuffer.getChannelData(0).set(float32);

    const src = this.audioCtx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(this.outputAnalyser);
    src.connect(this.audioCtx.destination);
    if (this.recordingDest) {
      src.connect(this.recordingDest);
    }

    const startAt = Math.max(this.audioCtx.currentTime, this.nextPlayTime);
    src.start(startAt);
    this.nextPlayTime = startAt + audioBuffer.duration;
    this.activeSources.add(src);
    src.onended = () => {
      this.activeSources.delete(src);
    };
  }

  private flushGeminiPlayback() {
    this.activeSources.forEach((src) => {
      try {
        src.stop();
      } catch {
        // ignore already stopped
      }
    });
    this.activeSources.clear();
    if (this.audioCtx) {
      this.nextPlayTime = this.audioCtx.currentTime;
    }
  }

  private async runEmotionCheck(utterance: string, bargeIn: boolean) {
    try {
      const analysis = await api.analyzeEmotion({
        utterance,
        history: this.turns.slice(-6),
        barge_in: bargeIn,
        voice_signals_consented: this.voiceSignalsConsented,
      });
      this.callbacks.onEmotionUpdate(analysis);

      // Gently nudge OpenAI Realtime session context if strong adaptation or safety cue emerges
      if (
        this.dataChannel &&
        this.dataChannel.readyState === 'open' &&
        (analysis.safety_flag || analysis.confidence_level === 'moderate')
      ) {
        const langReminder = this.lockedLanguage
          ? ` [STRICT LANGUAGE LOCK: Reply ONLY in ${this.lockedLanguage}. Never switch or mix languages.]`
          : '';
        const guidance = analysis.crisis_guidance
          ? `SAFETY PRIORITY: ${analysis.crisis_guidance}${langReminder}`
          : `EMOTIONAL CONTEXT HYPOTHESIS (${analysis.confidence_level} confidence): Possible ${
              analysis.primary_hypothesis
            }. Stance: ${analysis.recommended_stance}. ${analysis.response_adaptation_rules.join(
              ' ',
            )}${langReminder}`;
        this.dataChannel.send(
          JSON.stringify({
            type: 'conversation.item.create',
            item: {
              type: 'message',
              role: 'system',
              content: [{ type: 'input_text', text: guidance }],
            },
          }),
        );
      }
    } catch {
      // non-fatal telemetry failure
    }
  }

  private inBins: Uint8Array<ArrayBuffer> | null = null;
  private outBins: Uint8Array<ArrayBuffer> | null = null;

  private startAudioMeterLoop() {
    this.inBins = new Uint8Array(this.inputAnalyser ? this.inputAnalyser.frequencyBinCount : 64);
    this.outBins = new Uint8Array(this.outputAnalyser ? this.outputAnalyser.frequencyBinCount : 64);
    let lastTick = 0;

    const tick = (now: number) => {
      this.meterRaf = requestAnimationFrame(tick);
      if (now - lastTick < 32) return; // ~30fps cap saves CPU/battery on mobile
      lastTick = now;

      if (this.inputAnalyser && this.inBins) {
        this.inputAnalyser.getByteFrequencyData(this.inBins);
        let sum = 0;
        if (!this.muted) {
          for (let i = 0; i < this.inBins.length; i++) sum += this.inBins[i];
        }
        const avgIn = sum / Math.max(1, this.inBins.length) / 255;
        this.callbacks.onInputLevel(avgIn, this.inBins);
      }
      if (this.outputAnalyser && this.outBins) {
        this.outputAnalyser.getByteFrequencyData(this.outBins);
        let sum = 0;
        for (let i = 0; i < this.outBins.length; i++) sum += this.outBins[i];
        const avgOut = sum / Math.max(1, this.outBins.length) / 255;
        this.callbacks.onOutputLevel(avgOut, this.outBins);
      }
    };
    this.meterRaf = requestAnimationFrame(tick);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.micStream?.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });
  }

  interruptAI() {
    if (this.dataChannel && this.dataChannel.readyState === 'open') {
      this.dataChannel.send(JSON.stringify({ type: 'response.cancel' }));
      this.dataChannel.send(JSON.stringify({ type: 'output_audio_buffer.clear' }));
    }
    this.flushGeminiPlayback();
    this.setState('interrupted');
    setTimeout(() => {
      if (this.state === 'interrupted') this.setState('listening');
    }, 260);
  }

  getTurns(): TranscriptTurn[] {
    return [...this.turns];
  }

  async disconnect(): Promise<Blob | null> {
    if (this.meterRaf !== null) {
      cancelAnimationFrame(this.meterRaf);
      this.meterRaf = null;
    }

    let recordedBlob: Blob | null = null;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      recordedBlob = await new Promise<Blob | null>((resolve) => {
        if (!this.mediaRecorder) return resolve(null);
        this.mediaRecorder.onstop = () => {
          resolve(
            this.recordedChunks.length > 0
              ? new Blob(this.recordedChunks, { type: 'audio/webm' })
              : null,
          );
        };
        this.mediaRecorder.stop();
      });
    }

    this.flushGeminiPlayback();

    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'end' }));
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    if (this.dataChannel) {
      this.dataChannel.close();
      this.dataChannel = null;
    }
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
    if (this.remoteAudioEl) {
      this.remoteAudioEl.srcObject = null;
      this.remoteAudioEl = null;
    }

    this.workletNode?.disconnect();
    this.workletNode = null;

    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = null;

    if (this.audioCtx) {
      await this.audioCtx.close().catch(() => undefined);
      this.audioCtx = null;
    }

    this.setState('idle');
    return recordedBlob;
  }
}

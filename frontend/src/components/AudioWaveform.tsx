import React, { useEffect, useRef } from 'react';
import type { OrbState } from '../types';

interface AudioWaveformProps {
  state: OrbState;
  inputBins: Uint8Array | null;
  outputBins: Uint8Array | null;
}

export const AudioWaveform: React.FC<AudioWaveformProps> = ({
  state,
  inputBins,
  outputBins,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = 320;
    const height = 44;
    if (canvas.width !== width * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const bars = 36;
    const gap = 4;
    const barW = (width - gap * (bars - 1)) / bars;
    const activeBins = state === 'speaking' ? outputBins : inputBins;
    const isSpeaking = state === 'speaking';
    const isActive = state === 'listening' || state === 'speaking' || state === 'processing';

    for (let i = 0; i < bars; i++) {
      const idx = Math.floor((i / bars) * (activeBins ? Math.min(activeBins.length, 48) : 48));
      const rawVal = activeBins && isActive ? (activeBins[idx] || 0) / 255 : 0;
      const centerWeight = 1 - Math.abs(i - bars / 2) / (bars / 2) * 0.45;
      const h = Math.max(3, rawVal * height * 0.88 * centerWeight);
      const x = i * (barW + gap);
      const y = (height - h) / 2;

      ctx.fillStyle = isSpeaking
        ? 'rgba(167, 139, 250, 0.85)'
        : isActive
          ? 'rgba(56, 189, 248, 0.85)'
          : 'rgba(100, 116, 139, 0.35)';
      ctx.beginPath();
      ctx.roundRect(x, y, barW, h, 999);
      ctx.fill();
    }
  }, [state, inputBins, outputBins]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Live audio waveform"
      className="w-[260px] sm:w-[320px] h-[44px] opacity-90"
    />
  );
};

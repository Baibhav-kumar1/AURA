import React, { useEffect, useRef } from 'react';
import type { OrbState } from '../types';
import type { AudioLevelsData } from './AIOrb';

interface AudioWaveformProps {
  state: OrbState;
  levelsRef: React.MutableRefObject<AudioLevelsData>;
}

export const AudioWaveform: React.FC<AudioWaveformProps> = ({ state, levelsRef }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<OrbState>(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isMobile = window.innerWidth < 768;
    let rafId = 0;
    let lastDraw = 0;

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      const curState = stateRef.current;
      const isActive = curState === 'listening' || curState === 'speaking' || curState === 'processing';
      const interval = isActive ? (isMobile ? 45 : 24) : 250;
      if (now - lastDraw < interval) return;
      lastDraw = now;

      const dpr = isMobile ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      const width = 300;
      const height = 40;
      if (canvas.width !== width * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const bars = 32;
      const gap = 4;
      const barW = (width - gap * (bars - 1)) / bars;
      const { inputBins, outputBins } = levelsRef.current;
      const activeBins = curState === 'speaking' ? outputBins : inputBins;
      const isSpeaking = curState === 'speaking';

      ctx.fillStyle = isSpeaking
        ? 'rgba(167, 139, 250, 0.85)'
        : isActive
          ? 'rgba(56, 189, 248, 0.85)'
          : 'rgba(100, 116, 139, 0.35)';

      for (let i = 0; i < bars; i++) {
        const idx = Math.floor((i / bars) * (activeBins ? Math.min(activeBins.length, 48) : 48));
        const rawVal = activeBins && isActive ? (activeBins[idx] || 0) / 255 : 0;
        const centerWeight = 1 - (Math.abs(i - bars / 2) / (bars / 2)) * 0.45;
        const h = Math.max(3, rawVal * height * 0.88 * centerWeight);
        const x = i * (barW + gap);
        const y = (height - h) / 2;

        ctx.beginPath();
        ctx.roundRect(x, y, barW, h, 999);
        ctx.fill();
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [levelsRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Live audio waveform"
      className="w-[240px] sm:w-[300px] h-[40px] opacity-90"
    />
  );
};

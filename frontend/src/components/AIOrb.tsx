import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import type { OrbState } from '../types';

interface AIOrbProps {
  state: OrbState;
  inputLevel: number;
  outputLevel: number;
  accentColor?: string;
  onClick?: () => void;
}

const STATE_PALETTE: Record<OrbState, { core: string; ring: string; glow: string }> = {
  idle: { core: '#8B5CF6', ring: '#38BDF8', glow: 'rgba(139, 92, 246, 0.25)' },
  connecting: { core: '#6366F1', ring: '#38BDF8', glow: 'rgba(99, 102, 241, 0.35)' },
  listening: { core: '#38BDF8', ring: '#818CF8', glow: 'rgba(56, 189, 248, 0.38)' },
  processing: { core: '#A855F7', ring: '#60A5FA', glow: 'rgba(168, 85, 247, 0.38)' },
  speaking: { core: '#8B5CF6', ring: '#C084FC', glow: 'rgba(139, 92, 246, 0.48)' },
  interrupted: { core: '#F472B6', ring: '#38BDF8', glow: 'rgba(244, 114, 182, 0.42)' },
  disconnected: { core: '#475569', ring: '#334155', glow: 'rgba(71, 85, 105, 0.18)' },
};

export const AIOrb: React.FC<AIOrbProps> = ({
  state,
  inputLevel,
  outputLevel,
  accentColor,
  onClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const levelRef = useRef({ input: 0, output: 0, state });

  useEffect(() => {
    levelRef.current = { input: inputLevel, output: outputLevel, state };
  }, [inputLevel, outputLevel, state]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    let smoothAmp = 0;

    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      const size = 320;
      if (canvas.width !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const { input, output, state: curState } = levelRef.current;
      const palette = STATE_PALETTE[curState] || STATE_PALETTE.idle;
      const targetAmp =
        curState === 'speaking'
          ? Math.min(1, output * 2.6 + 0.15)
          : curState === 'listening'
            ? Math.min(1, input * 2.4 + 0.08)
            : curState === 'processing'
              ? 0.25
              : curState === 'interrupted'
                ? 0.55
                : 0.04;

      smoothAmp += (targetAmp - smoothAmp) * 0.16;
      phase += curState === 'processing' ? 0.045 : curState === 'speaking' ? 0.032 : 0.015;

      const cx = size / 2;
      const cy = size / 2;
      const baseRadius = 84 + smoothAmp * 20;

      // Ambient outer radial bloom
      const bloom = ctx.createRadialGradient(cx, cy, baseRadius * 0.35, cx, cy, baseRadius * 1.75);
      bloom.addColorStop(0, palette.glow);
      bloom.addColorStop(1, 'rgba(6, 9, 19, 0)');
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 1.75, 0, Math.PI * 2);
      ctx.fill();

      // Organic harmonic rings
      const rings = curState === 'disconnected' ? 1 : 3;
      for (let r = 0; r < rings; r++) {
        ctx.beginPath();
        const points = 96;
        const ringOffset = r * 1.4;
        const ampScale = (curState === 'idle' ? 2.5 : 4 + smoothAmp * 16) * (1 - r * 0.2);

        for (let i = 0; i <= points; i++) {
          const angle = (i / points) * Math.PI * 2;
          const wave =
            Math.sin(angle * (3 + r) + phase * (1.2 + r * 0.35) + ringOffset) * ampScale +
            Math.cos(angle * 5 - phase * 0.9) * (ampScale * 0.45);
          const rad = baseRadius + r * 8 + wave;
          const x = cx + Math.cos(angle) * rad;
          const y = cy + Math.sin(angle) * rad;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = r === 0 ? (accentColor || palette.core) : palette.ring;
        ctx.globalAlpha = curState === 'disconnected' ? 0.3 : 0.65 - r * 0.18;
        ctx.lineWidth = r === 0 ? 2.2 : 1.3;
        ctx.stroke();
      }

      // Inner luminous core sphere
      ctx.globalAlpha = 1;
      const coreGrad = ctx.createRadialGradient(
        cx - baseRadius * 0.22,
        cy - baseRadius * 0.25,
        8,
        cx,
        cy,
        baseRadius * 0.92,
      );
      coreGrad.addColorStop(0, '#E0E7FF');
      coreGrad.addColorStop(0.35, accentColor || palette.core);
      coreGrad.addColorStop(0.8, 'rgba(30, 27, 75, 0.72)');
      coreGrad.addColorStop(1, 'rgba(6, 9, 19, 0.9)');

      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 0.88, 0, Math.PI * 2);
      ctx.fill();

      // Processing orbital dot
      if (curState === 'processing' || curState === 'connecting') {
        const orbitR = baseRadius + 22;
        for (let k = 0; k < 2; k++) {
          const a = phase * 2.2 + k * Math.PI;
          const px = cx + Math.cos(a) * orbitR;
          const py = cy + Math.sin(a) * orbitR;
          ctx.fillStyle = '#38BDF8';
          ctx.beginPath();
          ctx.arc(px, py, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [accentColor]);

  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-label="Talk to your AI Mentor"
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      animate={{
        scale:
          state === 'interrupted'
            ? [1.06, 0.96, 1]
            : state === 'speaking'
              ? 1 + Math.min(0.08, outputLevel * 0.16)
              : 1,
      }}
      transition={{ duration: 0.25 }}
      className="relative flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 cursor-pointer"
    >
      <canvas ref={canvasRef} className="w-[280px] h-[280px] sm:w-[320px] sm:h-[320px]" />
    </motion.button>
  );
};

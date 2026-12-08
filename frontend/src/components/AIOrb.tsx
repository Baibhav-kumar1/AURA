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

const STATE_PALETTE: Record<OrbState, { core: string; secondary: string; ring: string; glow: string }> = {
  idle: { core: '#8B5CF6', secondary: '#38BDF8', ring: '#6366F1', glow: 'rgba(139, 92, 246, 0.32)' },
  connecting: { core: '#6366F1', secondary: '#38BDF8', ring: '#818CF8', glow: 'rgba(99, 102, 241, 0.42)' },
  listening: { core: '#38BDF8', secondary: '#818CF8', ring: '#22D3EE', glow: 'rgba(56, 189, 248, 0.46)' },
  processing: { core: '#A855F7', secondary: '#38BDF8', ring: '#C084FC', glow: 'rgba(168, 85, 247, 0.44)' },
  speaking: { core: '#9333EA', secondary: '#38BDF8', ring: '#C084FC', glow: 'rgba(147, 51, 234, 0.56)' },
  interrupted: { core: '#F472B6', secondary: '#38BDF8', ring: '#FB7185', glow: 'rgba(244, 114, 182, 0.48)' },
  disconnected: { core: '#475569', secondary: '#334155', ring: '#334155', glow: 'rgba(71, 85, 105, 0.18)' },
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
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = 340;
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
          ? Math.min(1, output * 2.7 + 0.18)
          : curState === 'listening'
            ? Math.min(1, input * 2.5 + 0.1)
            : curState === 'processing'
              ? 0.28
              : curState === 'interrupted'
                ? 0.6
                : 0.05;

      smoothAmp += (targetAmp - smoothAmp) * 0.16;
      phase += curState === 'processing' ? 0.05 : curState === 'speaking' ? 0.036 : 0.016;

      const cx = size / 2;
      const cy = size / 2;
      const baseRadius = 86 + smoothAmp * 20;

      // Deep volumetric halo
      const bloom = ctx.createRadialGradient(cx, cy, baseRadius * 0.3, cx, cy, baseRadius * 1.85);
      bloom.addColorStop(0, palette.glow);
      bloom.addColorStop(0.55, 'rgba(56, 189, 248, 0.09)');
      bloom.addColorStop(1, 'rgba(3, 5, 13, 0)');
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 1.85, 0, Math.PI * 2);
      ctx.fill();

      // Subtle rotating dashed telemetry halo
      if (curState !== 'disconnected') {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(phase * 0.35);
        ctx.setLineDash([4, 10]);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.26)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, baseRadius + 30, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Multi-shell organic plasma rings
      const rings = curState === 'disconnected' ? 1 : 4;
      for (let r = 0; r < rings; r++) {
        ctx.beginPath();
        const points = 110;
        const ringOffset = r * 1.25;
        const ampScale = (curState === 'idle' ? 2.4 : 4.2 + smoothAmp * 16) * (1 - r * 0.16);

        for (let i = 0; i <= points; i++) {
          const angle = (i / points) * Math.PI * 2;
          const wave =
            Math.sin(angle * (3 + r) + phase * (1.2 + r * 0.3) + ringOffset) * ampScale +
            Math.cos(angle * 6 - phase * 0.85) * (ampScale * 0.42);
          const rad = baseRadius + r * 7 + wave;
          const x = cx + Math.cos(angle) * rad;
          const y = cy + Math.sin(angle) * rad;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = r === 0 ? accentColor || palette.core : r % 2 === 1 ? palette.secondary : palette.ring;
        ctx.globalAlpha = curState === 'disconnected' ? 0.28 : 0.72 - r * 0.15;
        ctx.lineWidth = r === 0 ? 2.4 : 1.25;
        ctx.stroke();
      }

      // Core 3D glassmorphic plasma sphere
      ctx.globalAlpha = 1;
      const coreR = baseRadius * 0.88;
      const coreGrad = ctx.createRadialGradient(
        cx - coreR * 0.28,
        cy - coreR * 0.3,
        6,
        cx,
        cy,
        coreR,
      );
      coreGrad.addColorStop(0, '#F5F3FF');
      coreGrad.addColorStop(0.24, accentColor || palette.core);
      coreGrad.addColorStop(0.62, 'rgba(56, 189, 248, 0.38)');
      coreGrad.addColorStop(0.86, 'rgba(24, 24, 66, 0.82)');
      coreGrad.addColorStop(1, 'rgba(6, 9, 22, 0.96)');

      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();

      // Inner specular rim highlight
      ctx.strokeStyle = 'rgba(224, 231, 255, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR - 1, -Math.PI * 0.85, -Math.PI * 0.18);
      ctx.stroke();

      // Processing / connecting orbital satellites
      if (curState === 'processing' || curState === 'connecting') {
        const orbitR = baseRadius + 24;
        for (let k = 0; k < 3; k++) {
          const a = phase * 2.4 + (k * Math.PI * 2) / 3;
          const px = cx + Math.cos(a) * orbitR;
          const py = cy + Math.sin(a) * orbitR;
          ctx.fillStyle = k === 0 ? '#38BDF8' : '#C084FC';
          ctx.beginPath();
          ctx.arc(px, py, 3, 0, Math.PI * 2);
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
      whileHover={{ scale: 1.025 }}
      whileTap={{ scale: 0.965 }}
      animate={{
        scale:
          state === 'interrupted'
            ? [1.06, 0.96, 1]
            : state === 'speaking'
              ? 1 + Math.min(0.08, outputLevel * 0.16)
              : 1,
      }}
      transition={{ duration: 0.24 }}
      className="relative flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 cursor-pointer"
    >
      <canvas ref={canvasRef} className="w-[270px] h-[270px] sm:w-[340px] sm:h-[340px]" />
    </motion.button>
  );
};

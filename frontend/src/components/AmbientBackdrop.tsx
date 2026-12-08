import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import type { OrbState } from '../types';

interface AmbientBackdropProps {
  orbState?: OrbState;
}

export const AmbientBackdrop: React.FC<AmbientBackdropProps> = ({ orbState = 'idle' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<OrbState>(orbState);

  useEffect(() => {
    stateRef.current = orbState;
  }, [orbState]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let t = 0;

    const nodes = Array.from({ length: 44 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.8 + Math.random() * 1.5,
      vx: (Math.random() - 0.5) * 0.00028,
      vy: (Math.random() - 0.5) * 0.00022 - 0.00005,
      alpha: 0.22 + Math.random() * 0.48,
      hue: Math.random() > 0.5 ? '139, 92, 246' : '56, 189, 248',
    }));

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const drawWaveRibbon = (
      w: number,
      h: number,
      baseY: number,
      amp: number,
      freq: number,
      speed: number,
      color: string,
      lineWidth: number,
    ) => {
      ctx.beginPath();
      const step = 16;
      for (let x = 0; x <= w + step; x += step) {
        const nx = x / w;
        const y =
          baseY +
          Math.sin(nx * freq + t * speed) * amp +
          Math.cos(nx * (freq * 0.65) - t * speed * 0.7) * (amp * 0.45);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    };

    const draw = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      const cur = stateRef.current;
      const energy =
        cur === 'speaking' ? 1.85 : cur === 'listening' ? 1.45 : cur === 'processing' ? 1.3 : 1.0;
      t += 0.012 * energy;

      // Flowing silky aurora wave ribbons across the mid/lower cosmos
      const ribbons = [
        { y: h * 0.48, amp: 36 * energy, freq: 4.5, speed: 0.9, color: 'rgba(139, 92, 246, 0.14)', lw: 1.6 },
        { y: h * 0.52, amp: 44 * energy, freq: 3.8, speed: -0.75, color: 'rgba(56, 189, 248, 0.12)', lw: 1.4 },
        { y: h * 0.56, amp: 28 * energy, freq: 5.4, speed: 1.1, color: 'rgba(192, 132, 252, 0.10)', lw: 1.2 },
        { y: h * 0.61, amp: 38 * energy, freq: 3.1, speed: -0.6, color: 'rgba(99, 102, 241, 0.11)', lw: 1.4 },
      ];
      for (const r of ribbons) {
        drawWaveRibbon(w, h, r.y, r.amp, r.freq, r.speed, r.color, r.lw);
      }

      // Neural constellation particles + subtle connecting filaments
      for (let i = 0; i < nodes.length; i++) {
        const p = nodes[i];
        p.x += p.vx * energy;
        p.y += p.vy * energy;
        if (p.y < -0.03) p.y = 1.03;
        if (p.y > 1.03) p.y = -0.03;
        if (p.x < -0.03) p.x = 1.03;
        if (p.x > 1.03) p.x = -0.03;

        const px = p.x * w;
        const py = p.y * h;

        for (let j = i + 1; j < nodes.length; j++) {
          const q = nodes[j];
          const dx = px - q.x * w;
          const dy = py - q.y * h;
          const distSq = dx * dx + dy * dy;
          if (distSq < 19000) {
            const lineAlpha = (1 - distSq / 19000) * 0.11;
            ctx.strokeStyle = `rgba(148, 163, 184, ${lineAlpha})`;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(q.x * w, q.y * h);
            ctx.stroke();
          }
        }

        ctx.fillStyle = `rgba(${p.hue}, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const isSpeaking = orbState === 'speaking';
  const isListening = orbState === 'listening';

  return (
    <div className="fixed inset-0 -z-20 overflow-hidden pointer-events-none bg-[#03050d]">
      {/* Deep cosmic base gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 85% 65% at 50% 0%, rgba(49, 46, 129, 0.32) 0%, rgba(15, 23, 42, 0.16) 45%, rgba(3, 5, 13, 1) 100%)',
        }}
      />

      {/* Animated volumetric aurora fields */}
      <motion.div
        animate={{
          x: ['-8%', '8%', '-8%'],
          y: ['-5%', '6%', '-5%'],
          scale: isSpeaking ? [1.1, 1.24, 1.1] : [1, 1.1, 1],
          opacity: isSpeaking ? 0.52 : isListening ? 0.4 : 0.32,
        }}
        transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -top-28 left-1/5 w-[640px] h-[640px] rounded-full blur-[130px]"
        style={{
          background:
            'radial-gradient(circle, rgba(139, 92, 246, 0.58) 0%, rgba(88, 28, 135, 0.24) 55%, transparent 75%)',
        }}
      />

      <motion.div
        animate={{
          x: ['8%', '-9%', '8%'],
          y: ['5%', '-7%', '5%'],
          scale: isListening ? [1.12, 1.24, 1.12] : [1, 1.08, 1],
          opacity: isListening ? 0.46 : 0.28,
        }}
        transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -bottom-32 right-1/6 w-[660px] h-[660px] rounded-full blur-[140px]"
        style={{
          background:
            'radial-gradient(circle, rgba(56, 189, 248, 0.48) 0%, rgba(29, 78, 216, 0.2) 55%, transparent 75%)',
        }}
      />

      {/* Subtle rotating orbital radar rings */}
      <motion.div
        animate={{ rotate: 360 }}
        transition={{ duration: 70, repeat: Infinity, ease: 'linear' }}
        className="absolute left-1/2 top-[48%] -translate-x-1/2 -translate-y-1/2 w-[780px] h-[780px] rounded-full border border-dashed border-violet-400/[0.08]"
      />
      <motion.div
        animate={{ rotate: -360 }}
        transition={{ duration: 95, repeat: Infinity, ease: 'linear' }}
        className="absolute left-1/2 top-[48%] -translate-x-1/2 -translate-y-1/2 w-[540px] h-[540px] rounded-full border border-sky-400/[0.08]"
      />

      {/* Flowing harmonic ribbons & neural constellation canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Edge vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, transparent 52%, rgba(2, 4, 10, 0.74) 100%)',
        }}
      />
    </div>
  );
};

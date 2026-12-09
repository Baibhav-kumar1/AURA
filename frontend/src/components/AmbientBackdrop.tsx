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

    const isMobile = window.innerWidth < 768;
    let rafId = 0;
    let lastDraw = 0;
    let t = 0;

    const nodeCount = isMobile ? 16 : 36;
    const nodes = Array.from({ length: nodeCount }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.8 + Math.random() * 1.4,
      vx: (Math.random() - 0.5) * 0.00028,
      vy: (Math.random() - 0.5) * 0.00022 - 0.00005,
      alpha: 0.22 + Math.random() * 0.45,
      hue: Math.random() > 0.5 ? '139, 92, 246' : '56, 189, 248',
    }));

    const resize = () => {
      const dpr = isMobile ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const drawWaveRibbon = (
      w: number,
      baseY: number,
      amp: number,
      freq: number,
      speed: number,
      color: string,
      lineWidth: number,
    ) => {
      ctx.beginPath();
      const step = isMobile ? 28 : 18;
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

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      // Throttle background canvas to ~24fps on mobile, ~45fps on desktop
      if (now - lastDraw < (isMobile ? 42 : 22)) return;
      lastDraw = now;

      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      const cur = stateRef.current;
      const energy =
        cur === 'speaking' ? 1.75 : cur === 'listening' ? 1.4 : cur === 'processing' ? 1.25 : 1.0;
      t += (isMobile ? 0.022 : 0.014) * energy;

      const ribbons = isMobile
        ? [
            { y: h * 0.49, amp: 28 * energy, freq: 4.2, speed: 0.9, color: 'rgba(139, 92, 246, 0.14)', lw: 1.4 },
            { y: h * 0.54, amp: 32 * energy, freq: 3.5, speed: -0.75, color: 'rgba(56, 189, 248, 0.12)', lw: 1.2 },
          ]
        : [
            { y: h * 0.48, amp: 36 * energy, freq: 4.5, speed: 0.9, color: 'rgba(139, 92, 246, 0.14)', lw: 1.6 },
            { y: h * 0.52, amp: 44 * energy, freq: 3.8, speed: -0.75, color: 'rgba(56, 189, 248, 0.12)', lw: 1.4 },
            { y: h * 0.56, amp: 28 * energy, freq: 5.4, speed: 1.1, color: 'rgba(192, 132, 252, 0.10)', lw: 1.2 },
            { y: h * 0.61, amp: 38 * energy, freq: 3.1, speed: -0.6, color: 'rgba(99, 102, 241, 0.11)', lw: 1.4 },
          ];
      for (const r of ribbons) {
        drawWaveRibbon(w, r.y, r.amp, r.freq, r.speed, r.color, r.lw);
      }

      for (let i = 0; i < nodes.length; i++) {
        const p = nodes[i];
        p.x += p.vx * energy * (isMobile ? 1.8 : 1);
        p.y += p.vy * energy * (isMobile ? 1.8 : 1);
        if (p.y < -0.03) p.y = 1.03;
        if (p.y > 1.03) p.y = -0.03;
        if (p.x < -0.03) p.x = 1.03;
        if (p.x > 1.03) p.x = -0.03;

        const px = p.x * w;
        const py = p.y * h;

        if (!isMobile) {
          for (let j = i + 1; j < nodes.length; j++) {
            const q = nodes[j];
            const dx = px - q.x * w;
            const dy = py - q.y * h;
            const distSq = dx * dx + dy * dy;
            if (distSq < 18000) {
              const lineAlpha = (1 - distSq / 18000) * 0.1;
              ctx.strokeStyle = `rgba(148, 163, 184, ${lineAlpha})`;
              ctx.lineWidth = 0.7;
              ctx.beginPath();
              ctx.moveTo(px, py);
              ctx.lineTo(q.x * w, q.y * h);
              ctx.stroke();
            }
          }
        }

        ctx.fillStyle = `rgba(${p.hue}, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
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
            'radial-gradient(ellipse 85% 65% at 50% 0%, rgba(49, 46, 129, 0.34) 0%, rgba(15, 23, 42, 0.16) 45%, rgba(3, 5, 13, 1) 100%)',
        }}
      />

      {/* GPU-friendly pre-feathered radial aurora fields (zero CSS filter:blur overhead) */}
      <motion.div
        animate={{
          x: ['-6%', '6%', '-6%'],
          y: ['-4%', '4%', '-4%'],
          opacity: isSpeaking ? 0.85 : isListening ? 0.65 : 0.55,
        }}
        transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -top-36 left-1/6 w-[760px] h-[760px] rounded-full will-change-transform"
        style={{
          background:
            'radial-gradient(circle, rgba(139, 92, 246, 0.28) 0%, rgba(88, 28, 135, 0.10) 42%, transparent 70%)',
        }}
      />

      <motion.div
        animate={{
          x: ['6%', '-7%', '6%'],
          y: ['4%', '-5%', '4%'],
          opacity: isListening ? 0.8 : 0.5,
        }}
        transition={{ duration: 20, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -bottom-40 right-1/6 w-[760px] h-[760px] rounded-full will-change-transform"
        style={{
          background:
            'radial-gradient(circle, rgba(56, 189, 248, 0.24) 0%, rgba(29, 78, 216, 0.09) 42%, transparent 70%)',
        }}
      />

      {/* Desktop orbital radar rings */}
      <div className="hidden sm:block absolute left-1/2 top-[48%] -translate-x-1/2 -translate-y-1/2 w-[720px] h-[720px] rounded-full border border-dashed border-violet-400/[0.08] animate-[spin_75s_linear_infinite]" />
      <div className="hidden sm:block absolute left-1/2 top-[48%] -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] rounded-full border border-sky-400/[0.08] animate-[spin_95s_linear_infinite_reverse]" />

      {/* Flowing harmonic ribbons & particles */}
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

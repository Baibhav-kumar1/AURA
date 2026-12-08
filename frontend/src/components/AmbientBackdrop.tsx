import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import type { OrbState } from '../types';

interface AmbientBackdropProps {
  orbState?: OrbState;
}

export const AmbientBackdrop: React.FC<AmbientBackdropProps> = ({ orbState = 'idle' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const particles = Array.from({ length: 48 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.6 + Math.random() * 1.4,
      vx: (Math.random() - 0.5) * 0.00018,
      vy: -0.00008 - Math.random() * 0.00018,
      alpha: 0.15 + Math.random() * 0.45,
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

    const draw = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -0.02) p.y = 1.02;
        if (p.x < -0.02) p.x = 1.02;
        if (p.x > 1.02) p.x = -0.02;

        ctx.fillStyle = `rgba(${p.hue}, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, p.r, 0, Math.PI * 2);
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
            'radial-gradient(ellipse 80% 60% at 50% 0%, rgba(49, 46, 129, 0.28) 0%, rgba(15, 23, 42, 0.15) 45%, rgba(3, 5, 13, 1) 100%)',
        }}
      />

      {/* Animated volumetric aurora fields */}
      <motion.div
        animate={{
          x: ['-6%', '6%', '-6%'],
          y: ['-4%', '5%', '-4%'],
          scale: isSpeaking ? [1.08, 1.18, 1.08] : [1, 1.08, 1],
          opacity: isSpeaking ? 0.45 : isListening ? 0.35 : 0.28,
        }}
        transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -top-32 left-1/4 w-[620px] h-[620px] rounded-full blur-[130px]"
        style={{
          background:
            'radial-gradient(circle, rgba(139, 92, 246, 0.55) 0%, rgba(88, 28, 135, 0.22) 55%, transparent 75%)',
        }}
      />

      <motion.div
        animate={{
          x: ['6%', '-8%', '6%'],
          y: ['4%', '-6%', '4%'],
          scale: isListening ? [1.1, 1.2, 1.1] : [1, 1.06, 1],
          opacity: isListening ? 0.42 : 0.24,
        }}
        transition={{ duration: 20, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -bottom-36 right-1/5 w-[640px] h-[640px] rounded-full blur-[140px]"
        style={{
          background:
            'radial-gradient(circle, rgba(56, 189, 248, 0.45) 0%, rgba(29, 78, 216, 0.18) 55%, transparent 75%)',
        }}
      />

      {/* Subtle architectural orbital hairlines */}
      <div
        className="absolute inset-0 opacity-[0.14]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 48%, transparent 210px, rgba(148,163,184,0.22) 211px, transparent 212px), radial-gradient(circle at 50% 48%, transparent 340px, rgba(139,92,246,0.16) 341px, transparent 342px), radial-gradient(circle at 50% 48%, transparent 490px, rgba(56,189,248,0.1) 491px, transparent 492px)',
        }}
      />

      {/* Subtle micro-grid texture */}
      <div
        className="absolute inset-0 opacity-[0.045]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148,163,184,0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.4) 1px, transparent 1px)',
          backgroundSize: '56px 56px',
          maskImage: 'radial-gradient(ellipse at 50% 45%, black 20%, transparent 75%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 50% 45%, black 20%, transparent 75%)',
        }}
      />

      {/* Floating ambient starlight particles */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Edge vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, transparent 55%, rgba(2, 4, 10, 0.72) 100%)',
        }}
      />
    </div>
  );
};

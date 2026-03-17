'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';

interface SplashScreenProps {
  onFinish: () => void;
}

export default function SplashScreen({ onFinish }: SplashScreenProps) {
  const [fadeOut, setFadeOut] = useState(false);
  const [progress, setProgress] = useState(0);

  const SPLASH_DURATION_MS = 5000; // 5 seconds
  const FADE_OUT_MS = 500;

  useEffect(() => {
    // Smooth progress fill over 5 seconds
    const start = Date.now();
    const tick = () => {
      const elapsed = Date.now() - start;
      const p = Math.min(100, (elapsed / SPLASH_DURATION_MS) * 100);
      setProgress(p);
      if (p < 100) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    // Show splash for 5 seconds, then fade out, then call onFinish
    let finishTimerRef: ReturnType<typeof setTimeout> | undefined;
    const showTimer = setTimeout(() => {
      setFadeOut(true);
      finishTimerRef = setTimeout(onFinish, FADE_OUT_MS);
    }, SPLASH_DURATION_MS);

    return () => {
      clearTimeout(showTimer);
      if (finishTimerRef != null) clearTimeout(finishTimerRef);
    };
  }, [onFinish]);

  return (
    <div
      className={`fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden transition-opacity duration-500 ${
        fadeOut ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* VIP dark gradient background */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#0a0a0f] via-[#0f1419] to-[#050810]" />

      {/* Animated ambient glow */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-blue-500/10 rounded-full blur-[120px] animate-pulse" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] bg-cyan-500/10 rounded-full blur-[80px] animate-pulse" style={{ animationDelay: '0.5s' }} />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_50%_at_50%_50%,transparent_0%,#0a0a0f_70%)]" />
      </div>

      {/* Subtle grid overlay */}
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage: `linear-gradient(rgba(255,255,255,.1) 1px, transparent 1px),
                            linear-gradient(90deg, rgba(255,255,255,.1) 1px, transparent 1px)`,
          backgroundSize: '48px 48px',
        }}
      />

      {/* Main content */}
      <div className="relative z-10 flex flex-col items-center gap-10 px-6">
        {/* Logo container with VIP ring */}
        <div
          className={`relative transition-all duration-700 ${fadeOut ? 'scale-95 opacity-0' : 'scale-100 opacity-100'}`}
        >
          {/* Outer glow ring */}
          <div className="absolute -inset-4 rounded-3xl bg-gradient-to-r from-blue-500/20 via-cyan-500/20 to-blue-500/20 blur-2xl animate-pulse" />
          <div className="absolute -inset-2 rounded-2xl border border-white/10 bg-white/5 backdrop-blur-sm" />

          {/* Logo */}
          <div className="relative px-8 py-6">
            <Image
              src="/mutify-logo.png"
              alt="Mutify"
              width={320}
              height={96}
              priority
              className="w-[200px] sm:w-[260px] md:w-[320px] h-auto drop-shadow-2xl"
            />
          </div>
        </div>

        {/* VIP loader */}
        <div className={`w-full max-w-xs space-y-4 transition-opacity duration-500 ${fadeOut ? 'opacity-0' : 'opacity-100'}`}>
          {/* Circular progress ring */}
          <div className="flex justify-center">
            <div className="relative h-14 w-14">
              <svg className="h-14 w-14 -rotate-90" viewBox="0 0 56 56">
                {/* Track */}
                <circle
                  cx="28"
                  cy="28"
                  r="24"
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="3"
                />
                {/* Progress arc */}
                <circle
                  cx="28"
                  cy="28"
                  r="24"
                  fill="none"
                  stroke="url(#splashGradient)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={150.8}
                  strokeDashoffset={150.8 - (150.8 * progress) / 100}
                  className="transition-all duration-150"
                />
                <defs>
                  <linearGradient id="splashGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#3b82f6" />
                    <stop offset="100%" stopColor="#06b6d4" />
                  </linearGradient>
                </defs>
              </svg>
              {/* Center spinner */}
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="h-2 w-2 rounded-full bg-cyan-400 shadow-lg shadow-cyan-400/50 animate-pulse" />
              </div>
            </div>
          </div>

          {/* Progress bar */}
          <div className="h-0.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-500 transition-all duration-150 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>

          {/* Loading text */}
          <p className="text-center text-xs font-medium uppercase tracking-[0.3em] text-white/50">
            Loading
          </p>
        </div>
      </div>
    </div>
  );
}

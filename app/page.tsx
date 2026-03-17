'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Header from './components/Header';
import YouTubePlayer from './components/YouTubePlayer';
import SearchLanding from './components/SearchLanding';
import SplashScreen from './components/SplashScreen';
import { useAuth } from './auth/AuthProvider';
import { API_URL } from '@/lib/config';
import { setPreProcessPromise, setMetadataPromise, setChunk0Promise, clearPreProcess } from '@/lib/preprocess-state';
import type { PreProcessData } from '@/lib/preprocess-state';

export default function Home() {
  const router = useRouter();
  const [showSplash, setShowSplash] = useState(true);
  const [currentVideoId, setCurrentVideoId] = useState<string>('');
  const [currentView, setCurrentView] = useState<'home' | 'trending' | 'shorts'>('home');
  const [selectedShortId, setSelectedShortId] = useState<string>('');
  const { user, isGuest, isLoading, continueAsGuest, interests } = useAuth();

  // Pre-processing refs — start cleaning as soon as user clicks a video
  const preProcessAbortRef = useRef<AbortController | null>(null);
  const extractClickedRef = useRef(false);
  const preProcessJobIdRef = useRef<string | null>(null);

  const startPreProcess = (videoId: string) => {
    // Cancel any previous pre-processing
    preProcessAbortRef.current?.abort();
    if (!extractClickedRef.current && preProcessJobIdRef.current) {
      fetch(`${API_URL}/cancel-job/${preProcessJobIdRef.current}`, { method: 'DELETE' }).catch(() => {});
    }

    // Reset
    preProcessJobIdRef.current = null;
    extractClickedRef.current = false;
    clearPreProcess();

    const abortController = new AbortController();
    preProcessAbortRef.current = abortController;

    // Two-stage pre-processing:
    //   Stage 1 (metadata): resolves when POST responds (~14s) → VideoWithVocals can show UI
    //   Stage 2 (chunk0):   resolves when GPU cleaning done (~80-90s) → instant playback
    const t0 = Date.now();
    const elapsed = () => ((Date.now() - t0) / 1000).toFixed(1);

    // Stage 1: Metadata promise — resolves FAST
    const metadataPromise = new Promise<PreProcessData | null>(async (resolve) => {
      try {
        const url = `https://www.youtube.com/watch?v=${videoId}`;
        console.log(`[PRE-PROCESS] ⏱ 0.0s — Video clicked, starting backend POST...`);
        const response = await fetch(`${API_URL}/extract-vocals-video-chunks`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, chunk_duration: 10 }),
          signal: abortController.signal,
        });
        console.log(`[PRE-PROCESS] ⏱ ${elapsed()}s — Backend POST responded (status ${response.status})`);
        if (response.ok) {
          const data = await response.json();
          preProcessJobIdRef.current = data.unique_id;
          console.log(`[PRE-PROCESS] ⏱ ${elapsed()}s — Metadata parsed: ${data.total_chunks} chunks, uid=${data.unique_id}, duration=${data.chunks?.reduce((s: number, c: any) => s + c.duration, 0).toFixed(1)}s`);
          resolve(data);
        } else {
          console.log(`[PRE-PROCESS] ⏱ ${elapsed()}s — Backend POST failed (${response.status})`);
          resolve(null);
        }
      } catch (err: any) {
        console.log(`[PRE-PROCESS] ⏱ ${elapsed()}s — Error: ${err?.name === 'AbortError' ? 'Aborted' : err?.message}`);
        resolve(null);
      }
    });

    setMetadataPromise(metadataPromise);

    // Stage 2: Chunk 0 blob promise — starts AFTER metadata resolves, runs in background
    const chunk0Promise = new Promise<Blob | null>(async (resolve) => {
      try {
        const metadata = await metadataPromise;
        if (!metadata) { resolve(null); return; }
        console.log(`[PRE-PROCESS] ⏱ ${elapsed()}s — Fetching chunk 0 (GPU cleaning)...`);
        const chunkRes = await fetch(`${API_URL}/chunk/${metadata.unique_id}/0`, {
          signal: abortController.signal,
        });
        console.log(`[PRE-PROCESS] ⏱ ${elapsed()}s — Chunk 0 response (status ${chunkRes.status})`);
        if (chunkRes.ok) {
          const blob = await chunkRes.blob();
          console.log(`[PRE-PROCESS] ⏱ ${elapsed()}s — Chunk 0 blob ready (${(blob.size / 1024).toFixed(0)}KB) — TOTAL: ${elapsed()}s`);
          resolve(blob);
        } else {
          resolve(null);
        }
      } catch (err: any) {
        console.log(`[PRE-PROCESS] ⏱ ${elapsed()}s — Chunk 0 error: ${err?.name === 'AbortError' ? 'Aborted' : err?.message}`);
        resolve(null);
      }
    });

    setChunk0Promise(chunk0Promise);

    // Pre-queue chunk 1 on the backend — fires the request so backend starts GPU
    // processing chunk 1 immediately after chunk 0 finishes (backend has priority queue)
    // We don't await or store the result — VideoWithVocals handles chunk 1 normally
    (async () => {
      try {
        const metadata = await metadataPromise;
        if (!metadata || metadata.total_chunks < 2) return;
        // Wait a moment for chunk 0 request to arrive at backend first
        await new Promise(r => setTimeout(r, 100));
        console.log(`[PRE-PROCESS] ⏱ ${elapsed()}s — Pre-queuing chunk 1 on backend (will process after chunk 0)...`);
        fetch(`${API_URL}/chunk/${metadata.unique_id}/1`, {
          signal: abortController.signal,
        }).catch(() => {}); // Fire and forget — VideoWithVocals will fetch this later
      } catch {}
    })();

    // Legacy combined promise (for YouTubePlayer.handleExtract compatibility)
    const combinedPromise = new Promise<PreProcessData | null>(async (resolve) => {
      const metadata = await metadataPromise;
      if (!metadata) { resolve(null); return; }
      const blob = await chunk0Promise;
      resolve(blob ? { ...metadata, chunk0Blob: blob } : metadata);
    });

    setPreProcessPromise(combinedPromise);
  };

  // Cleanup pre-processing on unmount
  useEffect(() => {
    return () => {
      preProcessAbortRef.current?.abort();
    };
  }, []);

  // Show splash only on first visit
  useEffect(() => {
    const hasSeenSplash = sessionStorage.getItem('mutify_splash_seen');
    if (hasSeenSplash) {
      setShowSplash(false);
    }
  }, []);

  // Complete flow handler: Check auth → Check interests → Route accordingly
  useEffect(() => {
    if (isLoading) {
      console.log('⏳ [Home] Loading auth state...');
      return;
    }

    console.log('🏠 [Home] Flow check:', { 
      hasUser: !!user, 
      userEmail: user?.email || 'none',
      userId: user?.uid || 'none',
      isGuest, 
      interestsCount: interests?.length || 0,
      hasInterests: interests && interests.length > 0
    });
    
    // Check if user needs to select interests
    const needsInterests = (user || isGuest) && (!interests || interests.length === 0);
    
    if (needsInterests) {
      console.log('⚠️ [Home] User logged in but NO interests → Redirect to /interests');
      router.push('/interests');
    } else if (user && interests && interests.length > 0) {
      console.log('✅ [Home] USER AUTHENTICATED + INTERESTS EXIST → Show web app');
      console.log(`📊 [Home] User: ${user.email} | Interests: [${interests.join(', ')}]`);
    } else if (isGuest && interests && interests.length > 0) {
      console.log('👤 [Home] GUEST MODE + INTERESTS EXIST → Show web app');
      console.log(`📊 [Home] Guest interests: [${interests.join(', ')}]`);
    } else {
      console.log('🔓 [Home] NO AUTH → Show login prompt');
    }
  }, [interests, isGuest, isLoading, router, user]);

  // When the player overlay is open, prevent background scroll.
  useEffect(() => {
    if (!currentVideoId) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [currentVideoId]);

  const handleSplashFinish = () => {
    setShowSplash(false);
    sessionStorage.setItem('mutify_splash_seen', '1');
  };

  if (showSplash) {
    return <SplashScreen onFinish={handleSplashFinish} />;
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#1e293b] via-[#0f172a] to-[#020617] text-white">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-white/70">Loading…</p>
        </div>
      </div>
    );
  }

  if (!user && !isGuest) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#1e293b] via-[#0f172a] to-[#020617] text-white flex items-center justify-center px-4">
        <div className="absolute inset-0 overflow-hidden">
          <div className="absolute -top-24 -right-24 w-96 h-96 bg-blue-500/20 rounded-full blur-3xl" />
          <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-cyan-500/15 rounded-full blur-3xl" />
        </div>
        <div className="relative w-full max-w-lg">
          <div className="bg-white/5 border border-white/10 backdrop-blur-xl rounded-3xl shadow-2xl p-6">
            <div className="flex items-center justify-center mb-6">
              <img src="/mutify-logo.png" alt="Mutify" className="w-48 h-auto" />
            </div>

            <p className="text-sm text-white/70 mb-5 text-center">
              Sign in to extract vocals and play cleaned audio/video without distractions.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Link
                href="/login"
                className="text-center py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-cyan-600 font-semibold shadow-lg shadow-blue-500/25 hover:opacity-95 active:scale-[0.99] transition"
              >
                Continue with Login
              </Link>
              <Link
                href="/signup"
                className="text-center py-3 rounded-2xl bg-white/5 border border-white/10 font-semibold hover:bg-white/10 active:scale-[0.99] transition"
              >
                Continue with Signup
              </Link>
            </div>

            <div className="mt-4 text-center">
              <button
                onClick={continueAsGuest}
                className="text-sm text-white/70 hover:text-white underline underline-offset-4"
              >
                Skip for now (continue as guest)
              </button>
              <p className="mt-1 text-xs text-white/40">If login doesn't work, you can still use the app.</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const handleVideoSelect = (videoId: string) => {
    startPreProcess(videoId); // Start cleaning IMMEDIATELY, before render
    setCurrentVideoId(videoId);
    setSelectedShortId('');
  };

  // When clicking a short from home, open shorts view
  const handleShortSelect = (videoId: string) => {
    setSelectedShortId(videoId);
    setCurrentVideoId('');
    setCurrentView('shorts');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleHomeClick = () => {
    setCurrentVideoId('');
    setSelectedShortId('');
    setCurrentView('home');
  };

  // Back from player: go back to the previous browse screen without resetting view/data
  const handleBackFromPlayer = () => {
    // Cancel pre-processing if user didn't click Extract
    if (!extractClickedRef.current) {
      preProcessAbortRef.current?.abort();
      if (preProcessJobIdRef.current) {
        fetch(`${API_URL}/cancel-job/${preProcessJobIdRef.current}`, { method: 'DELETE' }).catch(() => {});
      }
    }
    clearPreProcess();
    preProcessJobIdRef.current = null;
    setCurrentVideoId('');
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#0f0f0f]">
      <Header
        onHomeClick={handleHomeClick}
      />

      {/* Main Content */}
      <main className="pt-0">
        <SearchLanding
          onVideoSelect={handleVideoSelect}
          onShortSelect={handleShortSelect}
          initialView={currentView}
          selectedShortId={selectedShortId}
          exploreEnabled={isGuest}
          interests={interests || []}
        />

        {/* Player Overlay (keeps feed mounted, so Back returns instantly) */}
        {currentVideoId && (
          <div className="fixed inset-0 z-[60] bg-white dark:bg-[#0f0f0f] overflow-auto">
            <YouTubePlayer
              currentVideoId={currentVideoId}
              onVideoClick={handleVideoSelect}
              onBack={handleBackFromPlayer}
              onExtractStarted={() => { extractClickedRef.current = true; }}
            />
          </div>
        )}
      </main>
    </div>
  );
}

'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { API_URL } from '@/lib/config';
import { getPreProcessPromise, getMetadataPromise, getChunk0Promise, getChunk0Blob } from '@/lib/preprocess-state';
import type { PreProcessData } from '@/lib/preprocess-state';

interface VideoWithVocalsProps {
  videoId: string;
  videoTitle: string;
  onClose: () => void;
  onBackToHome?: () => void;
  preProcessedData?: PreProcessData | null;
}

interface VideoChunk {
  index: number;
  start_time: number;
  end_time: number;
  duration: number;
  chunk_id: string;
}

// Queue status for each chunk
type ChunkStatus = 'pending' | 'processing' | 'ready' | 'error';

export default function VideoWithVocals({ videoId, videoTitle, onClose, onBackToHome, preProcessedData }: VideoWithVocalsProps) {
  // Main states
  const [isInitializing, setIsInitializing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('Starting...');

  // Timer: track seconds from extract click to first playback
  const extractStartTimeRef = useRef<number>(Date.now());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [firstPlayTime, setFirstPlayTime] = useState<number | null>(null);

  // Timer: track gap between chunks (waiting for next chunk processing)
  const chunkWaitStartRef = useRef<number>(0);
  const [chunkWaitSeconds, setChunkWaitSeconds] = useState(0);
  
  // Video data
  const [chunks, setChunks] = useState<VideoChunk[]>([]);
  const [uniqueId, setUniqueId] = useState<string | null>(null);
  const [chunkStatus, setChunkStatus] = useState<Map<number, ChunkStatus>>(new Map());
  const [isDirectMode, setIsDirectMode] = useState(false); // true = whole video (≤20s), false = chunks
  const [directVideoUrl, setDirectVideoUrl] = useState<string | null>(null);
  
  // Config
  const MAX_DIRECT_DURATION = 5; // If video ≤ 5 seconds, process whole video at once
  const CHUNK_DURATION = 10; // 10s chunks — GPU processes in ~6s, plays 10s = zero gaps
  
  // Playback states
  const [activePlayer, setActivePlayer] = useState<'A' | 'B'>('A');
  const [srcA, setSrcA] = useState<string | null>(null);
  const [srcB, setSrcB] = useState<string | null>(null);
  const [chunkIndexA, setChunkIndexA] = useState<number>(-1);
  const [chunkIndexB, setChunkIndexB] = useState<number>(-1);
  const [playerAReady, setPlayerAReady] = useState(false);
  const [playerBReady, setPlayerBReady] = useState(false);
  
  const [currentChunkIndex, setCurrentChunkIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [showControls, setShowControls] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isWaitingForNextChunk, setIsWaitingForNextChunk] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false); // Normal video buffering (within chunk)

  // Refs
  const videoRefA = useRef<HTMLVideoElement>(null);
  const videoRefB = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  
  // Queue management refs
  const chunkUrlsRef = useRef<Map<number, string>>(new Map());
  const processingChunksRef = useRef<Set<number>>(new Set()); // Currently processing chunks
  const abortControllerRef = useRef<AbortController | null>(null);
  
  // SEQUENTIAL QUEUE SYSTEM - Process one chunk at a time
  const processingChunkRef = useRef<number | null>(null); // Currently processing chunk (only one)
  const processingQueueRef = useRef<number[]>([]); // Queue of chunks waiting to be processed
  const chunkAbortRef = useRef<AbortController | null>(null); // Abort current chunk fetch on seek
  const seekTargetRef = useRef<number | null>(null); // When set, AUTO-QUEUE must not queue other chunks
  const playAttemptedRef = useRef(false); // Guard against double play() calls

  // Elapsed timer: ticks every second until first playback starts
  useEffect(() => {
    if (firstPlayTime !== null) return; // Stop once first play happens
    const interval = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - extractStartTimeRef.current) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [firstPlayTime]);

  // Chunk wait timer: ticks every second while waiting for next chunk
  useEffect(() => {
    if (!isWaitingForNextChunk) {
      setChunkWaitSeconds(0);
      return;
    }
    chunkWaitStartRef.current = Date.now();
    setChunkWaitSeconds(0);
    const interval = setInterval(() => {
      setChunkWaitSeconds(Math.floor((Date.now() - chunkWaitStartRef.current) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [isWaitingForNextChunk]);

  // Process a single chunk (SEQUENTIAL - one at a time)
  const processChunk = useCallback(async (index: number, uid: string): Promise<boolean> => {
    // Skip if already have it
    if (chunkUrlsRef.current.has(index)) return true;
    
    // Skip if already processing
    if (processingChunkRef.current === index) return false;
    
    // If another chunk is processing, add to queue
    if (processingChunkRef.current !== null) {
      if (!processingQueueRef.current.includes(index)) {
        processingQueueRef.current.push(index);
        console.log(`[QUEUE] Added chunk ${index} to queue. Queue: [${processingQueueRef.current.join(', ')}]`);
      }
      return false;
    }
    
    // Start processing this chunk
    processingChunkRef.current = index;
    processingChunksRef.current.add(index);
    // Create abort controller for this chunk fetch (so seek can cancel it)
    const chunkAbort = new AbortController();
    chunkAbortRef.current = chunkAbort;
    const chunkStartMs = Date.now();
    const elapsed = ((chunkStartMs - extractStartTimeRef.current) / 1000).toFixed(1);
    console.log(`[TIMER] ⏱ Chunk ${index} fetch START at ${elapsed}s`);
    console.log(`[PROCESS] 🚀 Starting chunk ${index}... (sequential - one at a time)`);
    setChunkStatus(prev => new Map(prev).set(index, 'processing'));

    try {
      const response = await fetch(`${API_URL}/chunk/${uid}/${index}`, { signal: chunkAbort.signal });

      if (!response.ok) {
        throw new Error(`Server error: ${response.status}`);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      chunkUrlsRef.current.set(index, url);

      const chunkElapsed = ((Date.now() - chunkStartMs) / 1000).toFixed(1);
      const totalElapsed = ((Date.now() - extractStartTimeRef.current) / 1000).toFixed(1);
      console.log(`[TIMER] ⏱ Chunk ${index} READY in ${chunkElapsed}s (total: ${totalElapsed}s)`);
      setChunkStatus(prev => new Map(prev).set(index, 'ready'));
      return true;

    } catch (err: any) {
      if (err?.name === 'AbortError') {
        console.log(`[PROCESS] ⏹ Chunk ${index} ABORTED (user seeked elsewhere)`);
        setChunkStatus(prev => new Map(prev).set(index, 'pending'));
        return false;
      }
      console.error(`[PROCESS] ❌ Chunk ${index} failed:`, err.message);
      setChunkStatus(prev => new Map(prev).set(index, 'error'));
      return false;
    } finally {
      chunkAbortRef.current = null;
      // CRITICAL: Clear processing state FIRST, then immediately start next chunk
      processingChunkRef.current = null;
      processingChunksRef.current.delete(index);
      
      // CRITICAL: Process next chunk in queue IMMEDIATELY (one at a time)
      // This ensures chunk 1 starts cleaning as soon as chunk 0 finishes processing
      // (before chunk 0 even starts playing, giving chunk 1 maximum time to clean)
      if (processingQueueRef.current.length > 0) {
        const nextIndex = processingQueueRef.current.shift();
        if (nextIndex !== undefined && !chunkUrlsRef.current.has(nextIndex)) {
          console.log(`[QUEUE] ⚡⚡ Chunk ${index} finished processing! IMMEDIATELY starting chunk ${nextIndex} from queue (before chunk ${index} plays)...`);
          // Start immediately - no setTimeout delay
          processChunk(nextIndex, uid);
        }
      }
    }
  }, []);

  // Queue next chunk for processing (sequential)
  const queueNextChunk = useCallback((index: number, uid: string) => {
    if (chunkUrlsRef.current.has(index)) return; // Already have it
    if (processingChunkRef.current === index) return; // Already processing
    if (processingQueueRef.current.includes(index)) return; // Already in queue
    
    // If nothing is processing, start IMMEDIATELY (no delay)
    if (processingChunkRef.current === null) {
      console.log(`[QUEUE] ⚡ Nothing processing! Starting chunk ${index} IMMEDIATELY...`);
      processChunk(index, uid);
    } else {
      // Add to queue - will start when current chunk finishes
      processingQueueRef.current.push(index);
      console.log(`[QUEUE] Added chunk ${index} to queue. Queue: [${processingQueueRef.current.join(', ')}] (will start when chunk ${processingChunkRef.current} finishes)`);
    }
  }, [processChunk]);

  // Queue chunk for processing (backwards compatible)
  const queueChunk = useCallback((index: number) => {
    if (chunkUrlsRef.current.has(index)) return;
    if (processingChunksRef.current.has(index)) return;
    setChunkStatus(prev => {
      if (prev.get(index)) return prev;
      return new Map(prev).set(index, 'pending');
    });
  }, []);

  // Queue next chunk for sequential processing
  const processNextInQueue = useCallback(async (uid: string) => {
    // Find next chunk that needs processing
    for (let i = 0; i < 10; i++) { // Look ahead 10 chunks
      if (!chunkUrlsRef.current.has(i) && processingChunkRef.current !== i) {
        queueNextChunk(i, uid);
        break; // Only queue one at a time (sequential)
      }
    }
  }, [queueNextChunk]);

  // Load a ready chunk into a player
  const loadChunkToPlayer = useCallback((index: number, player: 'A' | 'B') => {
    const url = chunkUrlsRef.current.get(index);
    if (!url) {
      console.log(`[LOAD] Chunk ${index} not ready yet`);
      return false;
    }
    
    const playerRef = player === 'A' ? videoRefA : videoRefB;
    
    // Reset player before loading
    if (playerRef.current) {
      playerRef.current.pause();
      playerRef.current.currentTime = 0;
    }
    
    console.log(`[LOAD] Loading chunk ${index} into player ${player}`);
    
    if (player === 'A') {
      setSrcA(url);
      setChunkIndexA(index);
      setPlayerAReady(false);
    } else {
      setSrcB(url);
      setChunkIndexB(index);
      setPlayerBReady(false);
    }
    
    return true;
  }, []);

  // ============================================
  // INITIALIZATION
  // ============================================
  
  useEffect(() => {
    let mounted = true;
    abortControllerRef.current = new AbortController();
    
    const init = async () => {
      extractStartTimeRef.current = Date.now();
      setElapsedSeconds(0);
      setFirstPlayTime(null);
      setIsInitializing(true);
      setError(null);
      setStatusMessage('Downloading video...');
      console.log(`[TIMER] ⏱ Extract clicked — timer started`);
      
      // Reset all states
      setChunks([]);
      setUniqueId(null);
      setChunkStatus(new Map());
      setSrcA(null);
      setSrcB(null);
      setChunkIndexA(-1);
      setChunkIndexB(-1);
      setPlayerAReady(false);
      setPlayerBReady(false);
      setCurrentChunkIndex(0);
      setIsPlaying(false);
      setCurrentTime(0);
      setTotalDuration(0);
      setIsWaitingForNextChunk(false);
      setIsBuffering(false);
      setIsDirectMode(false);
      setDirectVideoUrl(null);
      
      // Clear refs
      chunkUrlsRef.current.forEach(url => URL.revokeObjectURL(url));
      chunkUrlsRef.current.clear();
      processingChunksRef.current.clear();
      processingChunkRef.current = null;
      processingQueueRef.current = [];
      playAttemptedRef.current = false;
      
      try {
        if (!videoId || videoId.length !== 11) {
          throw new Error('Invalid video ID');
        }
        
        const youtubeUrl = `https://www.youtube.com/watch?v=${videoId}`;
        const signal = abortControllerRef.current!.signal;

        let data: any;
        const initElapsed = () => ((Date.now() - extractStartTimeRef.current) / 1000).toFixed(1);

        // Two-stage pre-processing: metadata resolves fast (~14s), chunk0 blob resolves later (~80-90s)
        const metadataPromise = getMetadataPromise();

        if (preProcessedData) {
          // Pre-processing already completed — use it directly!
          console.log(`[INIT] ⏱ ${initElapsed()}s — Using pre-processed data (already done): uid=${preProcessedData.unique_id}, hasBlob=${!!preProcessedData.chunk0Blob}`);
          data = preProcessedData;
        } else if (metadataPromise) {
          // Stage 1: Await metadata only (fast ~14s) — no duplicate POST!
          console.log(`[INIT] ⏱ ${initElapsed()}s — Metadata promise found, awaiting...`);
          setStatusMessage('Downloading video...');
          const result = await metadataPromise;
          if (!mounted) return;
          if (result) {
            console.log(`[INIT] ⏱ ${initElapsed()}s — Metadata resolved: uid=${result.unique_id}, ${result.total_chunks} chunks`);
            data = result;
          } else {
            // Pre-processing failed — fall back to our own POST
            console.log('[INIT] Pre-processing failed, starting fresh...');
            const response = await fetch(`${API_URL}/extract-vocals-video-chunks`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ url: youtubeUrl, chunk_duration: CHUNK_DURATION }),
              signal,
            });
            if (!mounted) return;
            if (!response.ok) {
              let detail = 'Failed to download video';
              try { const errData = await response.json(); if (errData.detail) detail = errData.detail; } catch {}
              throw new Error(detail);
            }
            data = await response.json();
          }
        } else {
          // No pre-processing at all — fire the POST as before
          console.log('[INIT] No pre-processing found, starting fresh...');
          const response = await fetch(`${API_URL}/extract-vocals-video-chunks`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: youtubeUrl, chunk_duration: CHUNK_DURATION }),
            signal,
          });

          if (!mounted) return;

          if (!response.ok) {
            let detail = 'Failed to download video';
            try {
              const errData = await response.json();
              if (errData.detail) detail = errData.detail;
            } catch {}
            throw new Error(detail);
          }

          data = await response.json();
        }
        if (!mounted) return;
        
        const total = data.chunks.reduce((sum: number, chunk: VideoChunk) => sum + chunk.duration, 0);
        setTotalDuration(total);
        
        const metaElapsed = ((Date.now() - extractStartTimeRef.current) / 1000).toFixed(1);
        console.log(`[TIMER] ⏱ Metadata received at ${metaElapsed}s | Video duration: ${total}s | ${data.chunks.length} chunks`);
        
        // ============================================
        // DECISION: Direct mode vs Chunk mode
        // ============================================
        
        // Check for chunk0Blob from any source:
        // 1. Already in data (preProcessedData or combined promise resolved)
        // 2. Already resolved from stage 2 chunk0 promise
        const chunk0Blob = data.chunk0Blob || preProcessedData?.chunk0Blob || getChunk0Blob();

        if (total <= MAX_DIRECT_DURATION) {
          // SHORT VIDEO (≤5s) → Process whole video at once
          console.log(`[INIT] ⏱ ${initElapsed()}s — Short video (${total}s ≤ ${MAX_DIRECT_DURATION}s) → Direct mode`);
          setIsDirectMode(true);
          setStatusMessage('Cleaning video...');

          setChunks(data.chunks);
          setUniqueId(data.unique_id);

          let blob: Blob;
          if (chunk0Blob) {
            console.log(`[INIT] ⏱ ${initElapsed()}s — Using pre-fetched chunk 0 blob — instant!`);
            blob = chunk0Blob;
          } else {
            // Check if chunk0 promise is already running from page.tsx
            const chunk0Promise = getChunk0Promise();
            if (chunk0Promise) {
              console.log(`[INIT] ⏱ ${initElapsed()}s — Awaiting chunk 0 promise (GPU cleaning in progress)...`);
              const preBlob = await chunk0Promise;
              if (!mounted) return;
              if (preBlob) {
                blob = preBlob;
                console.log(`[INIT] ⏱ ${initElapsed()}s — Chunk 0 from pre-process (${(blob.size / 1024).toFixed(0)}KB)`);
              } else {
                console.log(`[INIT] ⏱ ${initElapsed()}s — Chunk 0 promise failed, fetching ourselves...`);
                const chunkResponse = await fetch(`${API_URL}/chunk/${data.unique_id}/0`, { signal });
                if (!chunkResponse.ok) throw new Error('Failed to process video');
                blob = await chunkResponse.blob();
              }
            } else {
              console.log(`[INIT] ⏱ ${initElapsed()}s — Fetching chunk 0 (GPU cleaning)...`);
              const chunkResponse = await fetch(`${API_URL}/chunk/${data.unique_id}/0`, { signal });
              if (!chunkResponse.ok) throw new Error('Failed to process video');
              blob = await chunkResponse.blob();
              console.log(`[INIT] ⏱ ${initElapsed()}s — Chunk 0 cleaned (${(blob.size / 1024).toFixed(0)}KB)`);
            }
          }

          const url = URL.createObjectURL(blob);

          if (!mounted) {
            URL.revokeObjectURL(url);
            return;
          }

          console.log(`[INIT] ⏱ ${initElapsed()}s — Video ready! Playing...`);
          setDirectVideoUrl(url);
          setSrcA(url);
          setChunkIndexA(0);
          setChunkStatus(new Map().set(0, 'ready'));
          setIsInitializing(false);

        } else {
          // LONG VIDEO (>5s) → Use chunk system
          console.log(`[INIT] ⏱ ${initElapsed()}s — Long video (${total}s) → Chunk mode (${data.chunks.length} chunks), hasBlob=${!!chunk0Blob}`);
          setIsDirectMode(false);

          setChunks(data.chunks);
          setUniqueId(data.unique_id);

          // If chunk 0 blob is pre-fetched, inject it directly (skip fetch)
          if (chunk0Blob) {
            console.log(`[INIT] ⏱ ${initElapsed()}s — Chunk 0 blob available! Injecting directly into player A`);
            const url = URL.createObjectURL(chunk0Blob);
            chunkUrlsRef.current.set(0, url);
            setChunkStatus(new Map().set(0, 'ready'));
            setSrcA(url);
            setChunkIndexA(0);
            setPlayerAReady(false);
            setIsInitializing(false);

            // Queue chunk 1 immediately so it starts cleaning while chunk 0 plays
            if (data.chunks.length > 1) {
              console.log(`[INIT] ⏱ ${initElapsed()}s — Queueing chunk 1 immediately`);
              queueNextChunk(1, data.unique_id);
            }
          } else {
            // No blob ready yet — check if chunk0 promise is already running from page.tsx
            const chunk0Promise = getChunk0Promise();
            if (chunk0Promise) {
              setStatusMessage('Cleaning video...');
              console.log(`[INIT] ⏱ ${initElapsed()}s — Chunk 0 promise found (GPU cleaning in progress), awaiting...`);
              const blob = await chunk0Promise;
              if (!mounted) return;
              if (blob) {
                console.log(`[INIT] ⏱ ${initElapsed()}s — Chunk 0 blob from pre-process ready (${(blob.size / 1024).toFixed(0)}KB)`);
                const url = URL.createObjectURL(blob);
                chunkUrlsRef.current.set(0, url);
                setChunkStatus(new Map().set(0, 'ready'));
                setSrcA(url);
                setChunkIndexA(0);
                setPlayerAReady(false);
                setIsInitializing(false);
                if (data.chunks.length > 1) {
                  console.log(`[INIT] ⏱ ${initElapsed()}s — Queueing chunk 1 immediately`);
                  queueNextChunk(1, data.unique_id);
                }
              } else {
                // Chunk 0 promise failed — fall back to own fetch
                console.log(`[INIT] ⏱ ${initElapsed()}s — Chunk 0 promise failed, fetching ourselves...`);
                processChunk(0, data.unique_id);
              }
            } else {
              // No chunk0 promise — fetch from GPU ourselves
              setStatusMessage('Cleaning video...');
              console.log(`[INIT] ⏱ ${initElapsed()}s — No blob or promise, fetching chunk 0 from GPU...`);
              processChunk(0, data.unique_id);
            }
          }
        }
        
      } catch (err: any) {
        // Ignore abort errors (caused by React StrictMode unmount/remount)
        if (err?.name === 'AbortError') {
          console.log('[INIT] Request aborted (cleanup)');
          return;
        }
        if (mounted) {
          console.error('[INIT] Error:', err);
          setError(err.message || 'Failed to initialize');
          setIsInitializing(false);
        }
      }
    };
    
    init();
    
    return () => {
      mounted = false;
      abortControllerRef.current?.abort();
      chunkAbortRef.current?.abort();
      chunkUrlsRef.current.forEach(url => URL.revokeObjectURL(url));
      chunkUrlsRef.current.clear();
      processingChunksRef.current.clear();
      processingChunkRef.current = null;
      processingQueueRef.current = [];
    };
  }, [videoId, processChunk, MAX_DIRECT_DURATION, CHUNK_DURATION]);

  // ============================================
  // CHUNK STATUS WATCHER - Auto-load and play
  // ============================================
  
  useEffect(() => {
    // When chunk 0 becomes ready, IMMEDIATELY load it and start playing (NO DELAY)
    if (chunkStatus.get(0) === 'ready' && isInitializing && uniqueId && !srcA) {
      console.log('[PLAY] ⚡ Chunk 0 ready! IMMEDIATELY loading and playing...');
      
      // IMMEDIATELY load chunk 0 into player A
      const loaded = loadChunkToPlayer(0, 'A');
      
      if (loaded) {
        // Hide loading screen immediately
        setIsInitializing(false);
        
        // CRITICAL: Queue chunk 1 IMMEDIATELY when chunk 0 is ready (before it even starts playing)
        if (chunks.length > 1 && uniqueId) {
          const chunk1Status = chunkStatus.get(1);
          const chunk1HasUrl = chunkUrlsRef.current.has(1);
          const chunk1Processing = processingChunkRef.current === 1 || processingChunksRef.current.has(1);
          const chunk1InQueue = processingQueueRef.current.includes(1);
          
          // Queue chunk 1 if not ready, not processing, not in queue, and no URL
          if (chunk1Status !== 'ready' && !chunk1HasUrl && !chunk1Processing && !chunk1InQueue) {
            console.log('[QUEUE] 🚀 IMMEDIATELY queueing chunk 1 (chunk 0 just became ready, will play soon)');
            queueNextChunk(1, uniqueId);
          } else if (chunk1Processing || chunk1InQueue) {
            console.log('[QUEUE] ✅ Chunk 1 already queued/processing');
          }
        }
        
        // Playback will start automatically via handleCanPlayThrough when player is ready
      }
    }
  }, [chunkStatus, isInitializing, uniqueId, srcA, loadChunkToPlayer, chunks.length, queueNextChunk]);

  // ============================================
  // AUTO-RESUME: When waiting chunk becomes ready
  // ============================================

  useEffect(() => {
    if (!isWaitingForNextChunk || !uniqueId) return;

    const hasUrl = chunkUrlsRef.current.has(currentChunkIndex);
    const activeChunkIndex = activePlayer === 'A' ? chunkIndexA : chunkIndexB;

    // Check if the chunk we need is now ready
    if (hasUrl && activeChunkIndex !== currentChunkIndex) {
      // Load it into active player
      loadChunkToPlayer(currentChunkIndex, activePlayer);
    }
  }, [isWaitingForNextChunk, currentChunkIndex, chunkStatus, activePlayer, chunkIndexA, chunkIndexB, uniqueId, loadChunkToPlayer]);

  // ============================================
  // AUTO-QUEUE NEXT CHUNK: When current chunk becomes ready, queue next chunk IMMEDIATELY
  // ============================================
  
  useEffect(() => {
    if (!uniqueId || chunks.length === 0 || isDirectMode) return;

    // CRITICAL: If user has seeked, do NOT auto-queue sequential chunks — let the seek target take priority
    if (seekTargetRef.current !== null) {
      console.log(`[AUTO-QUEUE] ⏸ Skipping — seek target chunk ${seekTargetRef.current} has priority`);
      return;
    }

    // When chunk 0 becomes ready, IMMEDIATELY queue chunk 1 (before chunk 0 even starts playing)
    if (chunkStatus.get(0) === 'ready' && chunks.length > 1) {
      const chunk1Status = chunkStatus.get(1);
      const chunk1HasUrl = chunkUrlsRef.current.has(1);
      const chunk1Processing = processingChunkRef.current === 1 || processingChunksRef.current.has(1);
      const chunk1InQueue = processingQueueRef.current.includes(1);

      if (chunk1Status !== 'ready' && !chunk1HasUrl && !chunk1Processing && !chunk1InQueue) {
        console.log('[AUTO-QUEUE] 🚀🚀 Chunk 0 became ready! IMMEDIATELY queueing chunk 1');
        queueNextChunk(1, uniqueId);
      }
    }

    // When any chunk becomes ready, queue the next chunk if not already queued
    chunkStatus.forEach((status, index) => {
      if (status === 'ready' && index < chunks.length - 1) {
        const nextIndex = index + 1;
        const nextStatus = chunkStatus.get(nextIndex);
        const nextHasUrl = chunkUrlsRef.current.has(nextIndex);
        const nextProcessing = processingChunkRef.current === nextIndex || processingChunksRef.current.has(nextIndex);
        const nextInQueue = processingQueueRef.current.includes(nextIndex);

        if (nextStatus !== 'ready' && !nextHasUrl && !nextProcessing && !nextInQueue) {
          console.log(`[AUTO-QUEUE] 🚀 Chunk ${index} became ready! Queueing chunk ${nextIndex} for cleaning`);
          queueNextChunk(nextIndex, uniqueId);
        }
      }
    });
  }, [chunkStatus, uniqueId, chunks.length, queueNextChunk, isDirectMode]);

  // ============================================
  // AUTO-PRELOAD: Watch chunk status and preload next chunk IMMEDIATELY when ready
  // ============================================
  
  useEffect(() => {
    if (!isPlaying || !uniqueId || chunks.length === 0 || isDirectMode) return;
    
    const nextIndex = currentChunkIndex + 1;
    if (nextIndex >= chunks.length) return;
    
    const nextStatus = chunkStatus.get(nextIndex);
    const inactivePlayer = activePlayer === 'A' ? 'B' : 'A';
    const inactiveChunkIndex = activePlayer === 'A' ? chunkIndexB : chunkIndexA;
    
    // CRITICAL: As soon as next chunk becomes ready, load it into inactive player IMMEDIATELY
    if (nextStatus === 'ready' && inactiveChunkIndex !== nextIndex) {
      console.log(`[AUTO-PRELOAD] ⚡⚡ Chunk ${nextIndex} just became ready! Loading into player ${inactivePlayer} NOW!`);
      loadChunkToPlayer(nextIndex, inactivePlayer);
    }
  }, [chunkStatus, isPlaying, currentChunkIndex, uniqueId, chunks.length, activePlayer, chunkIndexA, chunkIndexB, loadChunkToPlayer, isDirectMode]);

  // ============================================
  // PRELOAD NEXT CHUNKS WHILE PLAYING (PARALLEL)
  // ============================================
  
  useEffect(() => {
    if (!isPlaying || !uniqueId || chunks.length === 0 || isDirectMode) return;
    
    const nextIndex = currentChunkIndex + 1;
    const inactivePlayer = activePlayer === 'A' ? 'B' : 'A';
    const inactiveChunkIndex = activePlayer === 'A' ? chunkIndexB : chunkIndexA;
    
    // PRIORITY 1: Load next chunk into inactive player IMMEDIATELY when ready
    if (nextIndex < chunks.length && inactiveChunkIndex !== nextIndex) {
      const nextStatus = chunkStatus.get(nextIndex);
      
      if (nextStatus === 'ready') {
        console.log(`[PRELOAD] ⚡ Loading chunk ${nextIndex} into player ${inactivePlayer} (ready now!)`);
        loadChunkToPlayer(nextIndex, inactivePlayer);
      }
    }
    
    // SEQUENTIAL: Queue next chunk for processing (one at a time)
    if (nextIndex < chunks.length) {
      const nextStatus = chunkStatus.get(nextIndex);
      const hasUrl = chunkUrlsRef.current.has(nextIndex);
      
      // If next chunk is not ready - queue it for sequential processing
      if (nextStatus !== 'ready' && !hasUrl) {
        console.log(`[QUEUE] Queueing chunk ${nextIndex} for sequential processing (while chunk ${currentChunkIndex} plays)`);
        queueNextChunk(nextIndex, uniqueId);
      }
    }
  }, [isPlaying, currentChunkIndex, uniqueId, chunks.length, activePlayer, chunkIndexA, chunkIndexB, chunkStatus, loadChunkToPlayer, queueNextChunk, isDirectMode]);

  // ============================================
  // START CLEANING NEXT CHUNK WHEN CURRENT STARTS PLAYING
  // ============================================
  
  useEffect(() => {
    if (!isPlaying || !uniqueId || chunks.length === 0 || isDirectMode) return;
    
    const nextIndex = currentChunkIndex + 1;
    if (nextIndex >= chunks.length) return;
    
    const nextStatus = chunkStatus.get(nextIndex);
    const nextHasUrl = chunkUrlsRef.current.has(nextIndex);
    const nextProcessing = processingChunkRef.current === nextIndex || processingChunksRef.current.has(nextIndex);
    const nextInQueue = processingQueueRef.current.includes(nextIndex);
    
    // CRITICAL: When current chunk starts playing, IMMEDIATELY start cleaning next chunk
    if (nextStatus !== 'ready' && !nextHasUrl && !nextProcessing && !nextInQueue) {
      console.log(`[PLAY-START] 🚀 Chunk ${currentChunkIndex} started playing! IMMEDIATELY starting chunk ${nextIndex} cleaning...`);
      queueNextChunk(nextIndex, uniqueId);
    }
  }, [isPlaying, currentChunkIndex, uniqueId, chunks.length, chunkStatus, queueNextChunk, isDirectMode]);

  // ============================================
  // CONTINUOUS PROCESSING CHECK - Ensure next chunk is always cleaning
  // ============================================
  
  useEffect(() => {
    if (!isPlaying || !uniqueId || chunks.length === 0 || isDirectMode) return;
    
    const interval = setInterval(() => {
      const nextIndex = currentChunkIndex + 1;
      const inactivePlayer = activePlayer === 'A' ? 'B' : 'A';
      const inactiveChunkIndex = activePlayer === 'A' ? chunkIndexB : chunkIndexA;
      
      // CRITICAL: Ensure next chunk is ALWAYS being processed
      if (nextIndex < chunks.length) {
        const nextStatus = chunkStatus.get(nextIndex);
        const isProcessing = processingChunksRef.current.has(nextIndex);
        const hasUrl = chunkUrlsRef.current.has(nextIndex);
        
        // If next chunk is ready but not loaded into inactive player - LOAD IT NOW
        if (nextStatus === 'ready' && inactiveChunkIndex !== nextIndex && hasUrl) {
          console.log(`[CONTINUOUS-PRELOAD] ⚡ Chunk ${nextIndex} is ready! Loading into player ${inactivePlayer} NOW!`);
          loadChunkToPlayer(nextIndex, inactivePlayer);
        }
        
        // If next chunk is not ready and not processing - queue it IMMEDIATELY
        if (nextStatus !== 'ready' && !hasUrl && !isProcessing && !processingQueueRef.current.includes(nextIndex)) {
          console.log(`[QUEUE] 🔄 Continuous check: Queueing chunk ${nextIndex} (while chunk ${currentChunkIndex} plays)`);
          queueNextChunk(nextIndex, uniqueId);
        }
      }
    }, 500); // Check every 0.5 seconds for faster response
    
    return () => clearInterval(interval);
  }, [isPlaying, currentChunkIndex, uniqueId, chunks.length, chunkStatus, activePlayer, chunkIndexA, chunkIndexB, queueNextChunk, loadChunkToPlayer, isDirectMode]);

  // ============================================
  // PLAYER EVENT HANDLERS
  // ============================================

  // Helper to try playing chunk 0 immediately
  const tryPlayChunk0 = useCallback((player: 'A' | 'B') => {
    if (isDirectMode) return;
    const chunkIndex = player === 'A' ? chunkIndexA : chunkIndexB;
    const playerRef = player === 'A' ? videoRefA : videoRefB;

    // Only for chunk 0, first play, and active player
    if (chunkIndex !== 0 || isPlaying || isWaitingForNextChunk || player !== 'A' || activePlayer !== 'A') return;

    // Guard: prevent double play() calls (handleLoadedData + handleCanPlayThrough both call this)
    if (playAttemptedRef.current) {
      console.log('[PLAY-TRY] Skipped — play already attempted');
      return;
    }
    playAttemptedRef.current = true;

    console.log('[PLAY] 🎬 Starting playback (chunk 0 ready)...');
    playerRef.current?.play().then(() => {
      setIsPlaying(true);
      setIsBuffering(false);
      const playElapsed = ((Date.now() - extractStartTimeRef.current) / 1000).toFixed(1);
      setFirstPlayTime(parseFloat(playElapsed));
      console.log(`[TIMER] ✅ FIRST PLAYBACK at ${playElapsed}s after extract click`);

      // Queue chunk 1 when chunk 0 starts playing
      if (chunks.length > 1 && uniqueId) {
        const chunk1HasUrl = chunkUrlsRef.current.has(1);
        const chunk1Processing = processingChunkRef.current === 1 || processingChunksRef.current.has(1);
        const chunk1InQueue = processingQueueRef.current.includes(1);

        if (!chunk1HasUrl && !chunk1Processing && !chunk1InQueue) {
          console.log('[PLAY-START] 🚀 Queueing chunk 1 for cleaning');
          queueNextChunk(1, uniqueId);
        }
      }
    }).catch(err => {
      console.error('[PLAY] Auto-play failed:', err);
      playAttemptedRef.current = false; // Reset so fallback/click can retry
    });
  }, [isDirectMode, chunkIndexA, isPlaying, isWaitingForNextChunk, activePlayer, chunks.length, uniqueId, queueNextChunk]);

  // FALLBACK: If video hasn't started playing within 500ms of srcA being set, force play
  useEffect(() => {
    if (isPlaying || !srcA || firstPlayTime !== null || isInitializing || isDirectMode) return;

    const timeout = setTimeout(() => {
      if (!isPlaying && srcA && firstPlayTime === null && chunkIndexA === 0) {
        console.log('[PLAY-FALLBACK] ⚡ Forcing play (500ms timeout)...');
        playAttemptedRef.current = false; // Reset guard for fallback
        const player = videoRefA.current;
        if (player) {
          player.play().then(() => {
            setIsPlaying(true);
            setIsBuffering(false);
            const playElapsed = ((Date.now() - extractStartTimeRef.current) / 1000).toFixed(1);
            setFirstPlayTime(parseFloat(playElapsed));
            console.log(`[PLAY-FALLBACK] ✅ Playback started at ${playElapsed}s`);
          }).catch(err => {
            console.error('[PLAY-FALLBACK] Play failed:', err);
          });
        }
      }
    }, 500);

    return () => clearTimeout(timeout);
  }, [srcA, isPlaying, firstPlayTime, isInitializing, isDirectMode, chunkIndexA]);

  const handleCanPlayThrough = (player: 'A' | 'B') => {
    const chunkIndex = player === 'A' ? chunkIndexA : chunkIndexB;
    
    // Only log for significant events
    if (player === activePlayer) {
      console.log(`[READY] Player ${player} ready${isDirectMode ? ' (direct mode)' : ` (chunk ${chunkIndex})`}`);
    }
    
    if (player === 'A') {
      setPlayerAReady(true);
    } else {
      setPlayerBReady(true);
    }
    
    // Clear buffering state when ready
    if (player === activePlayer) {
      setIsBuffering(false);
    }
    
    // DIRECT MODE: Auto-play the whole video
    if (isDirectMode && player === 'A' && !isPlaying) {
      console.log('[PLAY] 🎬 Starting playback (direct mode)!');
      videoRefA.current?.play().then(() => {
        setIsPlaying(true);
        setIsBuffering(false);
      }).catch(err => {
        console.error('[PLAY] Auto-play failed:', err);
      });
      return;
    }
    
    // CHUNK MODE: Auto-play chunk 0 IMMEDIATELY when ready (first play - NO DELAY)
    tryPlayChunk0(player);
    
    // If waiting for this chunk and it's now ready in active player, play it!
    if (isWaitingForNextChunk && player === activePlayer && chunkIndex === currentChunkIndex) {
      const gapTime = chunkWaitStartRef.current ? ((Date.now() - chunkWaitStartRef.current) / 1000).toFixed(1) : '?';
      console.log(`[TIMER] ⏱ Chunk ${chunkIndex} RESUMED after ${gapTime}s wait gap`);
      const playerRef = player === 'A' ? videoRefA : videoRefB;
      // Use seekTimeInChunkRef if user seeked into this chunk, otherwise start from 0
      const seekOffset = seekTimeInChunkRef.current || 0;
      playerRef.current!.currentTime = seekOffset;
      seekTimeInChunkRef.current = 0; // Reset after use
      seekTargetRef.current = null; // Clear seek lock — AUTO-QUEUE can resume normal behavior
      playerRef.current?.play().then(() => {
        setIsWaitingForNextChunk(false);
        setIsPlaying(true);
        setIsBuffering(false);

        // CRITICAL: Queue next chunk IMMEDIATELY when current chunk resumes playing
        const nextIndex = chunkIndex + 1;
        if (nextIndex < chunks.length && uniqueId) {
          const nextStatus = chunkStatus.get(nextIndex);
          const nextHasUrl = chunkUrlsRef.current.has(nextIndex);
          const nextProcessing = processingChunkRef.current === nextIndex || processingChunksRef.current.has(nextIndex);
          const nextInQueue = processingQueueRef.current.includes(nextIndex);
          
          if (nextStatus !== 'ready' && !nextHasUrl && !nextProcessing && !nextInQueue) {
            console.log(`[RESUME-START] 🚀 Chunk ${chunkIndex} resumed playing! IMMEDIATELY queueing chunk ${nextIndex} for cleaning`);
            queueNextChunk(nextIndex, uniqueId);
          }
        }
      }).catch(err => {
        console.error('[RESUME] Play failed:', err);
      });
    }
  };

  // Also try playing on loadedData for even faster start
  const handleLoadedData = (player: 'A' | 'B') => {
    // Try playing chunk 0 immediately when data is loaded (even before canPlayThrough)
    tryPlayChunk0(player);
  };

  const handleEnded = useCallback(() => {
    // DIRECT MODE: Video complete
    if (isDirectMode) {
      console.log('[ENDED] Video complete (direct mode)!');
      setIsPlaying(false);
      return;
    }
    
    const nextIndex = currentChunkIndex + 1;
    console.log(`[ENDED] Chunk ${currentChunkIndex} ended`);
    
    if (nextIndex >= chunks.length) {
      console.log('[ENDED] Video complete!');
      setIsPlaying(false);
      setIsBuffering(false);
      setIsWaitingForNextChunk(false);
      return;
    }
    
    const nextPlayer = activePlayer === 'A' ? 'B' : 'A';
    const nextPlayerRef = nextPlayer === 'A' ? videoRefA : videoRefB;
    const nextPlayerChunkIndex = nextPlayer === 'A' ? chunkIndexA : chunkIndexB;
    const nextPlayerReady = nextPlayer === 'A' ? playerAReady : playerBReady;
    
    // Pause current player immediately
    const currentPlayerRef = activePlayer === 'A' ? videoRefA : videoRefB;
    currentPlayerRef.current?.pause();
    
    // Cleanup old chunks
    cleanupOldChunks(nextIndex);
    
    // Check if next chunk is ready (has URL)
    const nextChunkReady = chunkStatus.get(nextIndex) === 'ready';
    const nextChunkHasUrl = chunkUrlsRef.current.has(nextIndex);
    
    if (nextChunkReady && nextChunkHasUrl) {
      // NEXT CHUNK IS ALREADY CLEAN - Play immediately
      console.log(`[SWITCH] ✅ Chunk ${nextIndex} is already clean! Loading and playing immediately...`);
      
      // Load into player if not already loaded
      if (nextPlayerChunkIndex !== nextIndex || !nextPlayerReady) {
        loadChunkToPlayer(nextIndex, nextPlayer);
      }
      
      // Switch player
      setActivePlayer(nextPlayer);
      setCurrentChunkIndex(nextIndex);
      setIsBuffering(false);
      setIsWaitingForNextChunk(false);
      
      // Play immediately
      nextPlayerRef.current!.currentTime = 0;
      nextPlayerRef.current?.play().then(() => {
        setIsPlaying(true);
        console.log(`[SWITCH-PLAY] ✅ Chunk ${nextIndex} started playing!`);
        console.log(`[PLAY] ✅ Chunk ${nextIndex} playing (was already clean)!`);
        
        // CRITICAL: Queue next-next chunk IMMEDIATELY when next chunk starts playing
        const nextNextIndex = nextIndex + 1;
        if (nextNextIndex < chunks.length && uniqueId) {
          const nextNextStatus = chunkStatus.get(nextNextIndex);
          const nextNextHasUrl = chunkUrlsRef.current.has(nextNextIndex);
          const nextNextProcessing = processingChunkRef.current === nextNextIndex || processingChunksRef.current.has(nextNextIndex);
          const nextNextInQueue = processingQueueRef.current.includes(nextNextIndex);
          
          if (nextNextStatus !== 'ready' && !nextNextHasUrl && !nextNextProcessing && !nextNextInQueue) {
            console.log(`[SWITCH-PLAY] 🚀 Chunk ${nextIndex} started playing! IMMEDIATELY queueing chunk ${nextNextIndex} for cleaning`);
            queueNextChunk(nextNextIndex, uniqueId);
          }
        }
      }).catch(err => {
        console.error('[SWITCH] Play failed:', err);
      });
      
      // Preload next chunk into old player (for seamless transition)
      const nextNextIndex = nextIndex + 1;
      if (nextNextIndex < chunks.length) {
        const nextNextStatus = chunkStatus.get(nextNextIndex);
        if (nextNextStatus === 'ready') {
          console.log(`[PRELOAD] Loading chunk ${nextNextIndex} into player ${activePlayer} (for next switch)`);
          loadChunkToPlayer(nextNextIndex, activePlayer);
        } else {
          // Queue next-next chunk for sequential processing
          if (!chunkUrlsRef.current.has(nextNextIndex)) {
            console.log(`[QUEUE] Queueing chunk ${nextNextIndex} for sequential processing`);
            queueNextChunk(nextNextIndex, uniqueId!);
          }
        }
      }
    } else {
      // NEXT CHUNK NOT READY YET - Wait for it to finish cleaning
      const waitTotal = ((Date.now() - extractStartTimeRef.current) / 1000).toFixed(1);
      console.log(`[TIMER] ⏱ WAITING for chunk ${nextIndex} at ${waitTotal}s — chunk not ready yet`);

      setActivePlayer(nextPlayer);
      setCurrentChunkIndex(nextIndex);
      setIsWaitingForNextChunk(true);
      setIsBuffering(false);
      
      // Check if it's processing or in queue
      const isProcessing = processingChunkRef.current === nextIndex || processingChunksRef.current.has(nextIndex);
      const inQueue = processingQueueRef.current.includes(nextIndex);
      
      if (isProcessing) {
        console.log(`[WAIT] Chunk ${nextIndex} is currently cleaning, will play when ready...`);
      } else if (inQueue) {
        console.log(`[WAIT] Chunk ${nextIndex} is in queue, will start cleaning soon...`);
      } else if (uniqueId) {
        // Not processing and not in queue - queue it now
        console.log(`[QUEUE] ⚡ Chunk ${nextIndex} not queued yet! Queueing now...`);
        queueNextChunk(nextIndex, uniqueId);
      }
      
      // Also queue next-next chunk for sequential processing
      const nextNextIndex = nextIndex + 1;
      if (nextNextIndex < chunks.length && uniqueId) {
        if (!chunkUrlsRef.current.has(nextNextIndex)) {
          console.log(`[QUEUE] Queueing chunk ${nextNextIndex} for sequential processing`);
          queueNextChunk(nextNextIndex, uniqueId);
        }
      }
    }
  }, [isDirectMode, currentChunkIndex, chunks.length, activePlayer, chunkIndexA, chunkIndexB, playerAReady, playerBReady, chunkStatus, uniqueId, loadChunkToPlayer, queueNextChunk]);

  const cleanupOldChunks = (currentIndex: number) => {
    // Keep ALL chunks in memory — GPU processing is expensive (38-104s per chunk)
    // Revoking forces re-processing on seek which wastes minutes
    // Only cleanup on unmount (handled in useEffect cleanup)
    const keepRange = new Set(Array.from(chunkUrlsRef.current.keys()));

    // Only revoke if we have more than 20 chunks (memory safety for very long videos)
    if (chunkUrlsRef.current.size > 20) {
      chunkUrlsRef.current.forEach((url, index) => {
        if (index < currentIndex - 5) {
          console.log(`[CLEANUP] Revoking old chunk ${index} (memory limit)`);
          URL.revokeObjectURL(url);
          chunkUrlsRef.current.delete(index);
        }
      });
    }
  };

  // ============================================
  // PLAYBACK CONTROLS
  // ============================================

  const togglePlayPause = () => {
    const playerRef = activePlayer === 'A' ? videoRefA : videoRefB;
    if (!playerRef.current) return;
    
    if (isPlaying) {
      playerRef.current.pause();
    } else {
      playerRef.current.play().catch(() => {});
    }
    setIsPlaying(!isPlaying);
  };

  const handleTimeUpdate = () => {
    const playerRef = activePlayer === 'A' ? videoRefA : videoRefB;
    if (!playerRef.current) return;
    
    // DIRECT MODE: Simple time update
    if (isDirectMode) {
      setCurrentTime(playerRef.current.currentTime);
      return;
    }
    
    // CHUNK MODE: Calculate total time across chunks
    if (chunks.length === 0) return;
    
    const chunkTime = playerRef.current.currentTime;
    
    let totalTime = 0;
    for (let i = 0; i < currentChunkIndex; i++) {
      totalTime += chunks[i].duration;
    }
    totalTime += chunkTime;
    setCurrentTime(totalTime);
  };

  // Ref to store seek offset within chunk (used after chunk loads)
  const seekTimeInChunkRef = useRef<number>(0);

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const percent = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetTime = percent * totalDuration;

    // DIRECT MODE: Simple seek
    if (isDirectMode) {
      if (videoRefA.current) {
        videoRefA.current.currentTime = targetTime;
      }
      return;
    }

    // CHUNK MODE: Find which chunk this time falls into
    let accumulatedTime = 0;
    let targetChunkIndex = 0;
    let timeInChunk = 0;

    for (let i = 0; i < chunks.length; i++) {
      if (accumulatedTime + chunks[i].duration > targetTime) {
        targetChunkIndex = i;
        timeInChunk = targetTime - accumulatedTime;
        break;
      }
      accumulatedTime += chunks[i].duration;
      // If we've gone past all chunks, clamp to last chunk
      if (i === chunks.length - 1) {
        targetChunkIndex = i;
        timeInChunk = targetTime - accumulatedTime + chunks[i].duration;
      }
    }

    console.log(`[SEEK] Seeking to ${targetTime.toFixed(1)}s → chunk ${targetChunkIndex} at ${timeInChunk.toFixed(1)}s`);

    // If target chunk is current chunk, just seek within it
    if (targetChunkIndex === currentChunkIndex) {
      const playerRef = activePlayer === 'A' ? videoRefA : videoRefB;
      if (playerRef.current) {
        playerRef.current.currentTime = timeInChunk;
        if (isPlaying) playerRef.current.play().catch(() => {});
      }
      return;
    }

    // Pause current player immediately
    const currentPlayerRef = activePlayer === 'A' ? videoRefA : videoRefB;
    currentPlayerRef.current?.pause();

    // Store seek offset for when chunk loads
    seekTimeInChunkRef.current = timeInChunk;

    // Check if target chunk is already ready
    const hasUrl = chunkUrlsRef.current.has(targetChunkIndex);

    if (hasUrl) {
      // Chunk is ready — load into inactive player, seek, and play
      const newPlayer = activePlayer === 'A' ? 'B' : 'A';
      loadChunkToPlayer(targetChunkIndex, newPlayer);
      setCurrentChunkIndex(targetChunkIndex);
      setActivePlayer(newPlayer);
      setIsWaitingForNextChunk(false);

      // Wait for player to load the source, then seek and play
      const waitForLoad = () => {
        const playerRef = newPlayer === 'A' ? videoRefA : videoRefB;
        if (playerRef.current && playerRef.current.readyState >= 1) {
          playerRef.current.currentTime = seekTimeInChunkRef.current;
          playerRef.current.play().then(() => {
            setIsPlaying(true);
            setIsBuffering(false);
            console.log(`[SEEK] Playing chunk ${targetChunkIndex} at ${seekTimeInChunkRef.current.toFixed(1)}s`);

            // Queue next chunk after seek target
            const nextIdx = targetChunkIndex + 1;
            if (nextIdx < chunks.length && uniqueId && !chunkUrlsRef.current.has(nextIdx)) {
              queueNextChunk(nextIdx, uniqueId);
            }
          }).catch(() => {});
        } else {
          requestAnimationFrame(waitForLoad);
        }
      };
      // Small delay to let React update the src
      setTimeout(waitForLoad, 50);
    } else {
      // Chunk NOT ready — pause, ABORT current processing, prioritize seeked chunk
      const seekTotal = ((Date.now() - extractStartTimeRef.current) / 1000).toFixed(1);
      console.log(`[SEEK] Chunk ${targetChunkIndex} not ready — aborting current & processing (at ${seekTotal}s)`);

      // Set seek target BEFORE aborting — prevents AUTO-QUEUE from re-queuing other chunks
      seekTargetRef.current = targetChunkIndex;

      // ABORT the current in-flight chunk fetch so seeked chunk starts IMMEDIATELY
      if (chunkAbortRef.current) {
        console.log(`[SEEK] Aborting chunk ${processingChunkRef.current} fetch to prioritize chunk ${targetChunkIndex}`);
        chunkAbortRef.current.abort();
      }

      // Clear pending queue so seeked chunk gets priority
      processingQueueRef.current = [];
      console.log(`[SEEK] Cleared queue — prioritizing chunk ${targetChunkIndex}`);

      setIsPlaying(false);
      setIsWaitingForNextChunk(true);
      setCurrentChunkIndex(targetChunkIndex);

      // Switch to inactive player for the new chunk
      const newPlayer = activePlayer === 'A' ? 'B' : 'A';
      setActivePlayer(newPlayer);

      if (uniqueId) {
        // Small delay to let the abort settle, then start seeked chunk
        setTimeout(() => {
          queueNextChunk(targetChunkIndex, uniqueId!);
        }, 50);
      }
    }
  };

  // ============================================
  // VOLUME & MUTE MANAGEMENT
  // ============================================
  
  useEffect(() => {
    const activeRef = activePlayer === 'A' ? videoRefA : videoRefB;
    const inactiveRef = activePlayer === 'A' ? videoRefB : videoRefA;
    
    if (activeRef.current) {
      activeRef.current.muted = false;
      activeRef.current.volume = volume;
    }
    
    if (inactiveRef.current) {
      inactiveRef.current.muted = true;
      inactiveRef.current.volume = 0;
    }
  }, [activePlayer, volume]);

  // ============================================
  // UI HELPERS
  // ============================================

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!isFullscreen) {
      containerRef.current.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
    setIsFullscreen(!isFullscreen);
  };

  const handleMouseMove = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      if (isPlaying) setShowControls(false);
    }, 3000);
  };

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Calculate loading progress
  const getLoadingProgress = (): number => {
    if (chunks.length === 0) return 0;
    let ready = 0;
    chunkStatus.forEach((status) => {
      if (status === 'ready') ready++;
    });
    return Math.round((ready / chunks.length) * 100);
  };

  // ============================================
  // RENDER
  // ============================================

  // Loading screen - only shown during initial load
  if (isInitializing) {
    return (
      <div className="w-full max-w-5xl mx-auto p-4">
        {/* Back Button - Goes to Home */}
        <button
          onClick={onBackToHome || onClose}
          className="flex items-center gap-2 mb-4 text-gray-300 hover:text-white transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          <span className="text-sm font-medium">Back</span>
        </button>

        <div className="relative w-full pb-[56.25%] bg-black rounded-2xl overflow-hidden shadow-2xl">
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center p-8">
              <div className="animate-spin rounded-full h-16 w-16 border-4 border-blue-500/30 border-t-blue-500 mx-auto mb-6"></div>
              <h2 className="text-white text-xl font-semibold mb-2">Processing Audio</h2>
              <p className="text-gray-400 text-sm mb-3">{statusMessage}</p>
              <div className="inline-flex items-center gap-2 bg-white/10 rounded-full px-4 py-2">
                <div className="w-2 h-2 rounded-full bg-blue-400 animate-pulse"></div>
                <span className="text-blue-300 text-lg font-mono font-bold">{elapsedSeconds}s</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Error screen
  if (error) {
    return (
      <div className="w-full max-w-5xl mx-auto p-4">
        {/* Back Button - Goes to Home */}
        <button
          onClick={onBackToHome || onClose}
          className="flex items-center gap-2 mb-4 text-gray-300 hover:text-white transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          <span className="text-sm font-medium">Back to Home</span>
        </button>

        <div className="bg-red-900/20 border border-red-500/50 rounded-2xl p-8 text-center">
          <div className="w-16 h-16 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <h2 className="text-white text-lg font-semibold mb-2">Processing Failed</h2>
          <p className="text-gray-400 text-sm mb-6">{error}</p>
          <button 
            onClick={onBackToHome || onClose} 
            className="px-6 py-2 bg-gradient-to-r from-blue-600 to-cyan-600 hover:opacity-90 text-white rounded-lg transition-all"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-5xl mx-auto p-4">
      {/* Back Button - Goes to Home */}
      <button
        onClick={onBackToHome || onClose}
        className="flex items-center gap-2 mb-4 text-gray-300 hover:text-white transition-colors group"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
        </svg>
        <span className="text-sm font-medium">Back to Home</span>
      </button>

      <div
        ref={containerRef}
        className="relative w-full aspect-video bg-black rounded-2xl overflow-hidden shadow-2xl group"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => isPlaying && setShowControls(false)}
      >
        {/* Player A */}
        <video
          ref={videoRefA}
          src={srcA || undefined}
          className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-200 ${
            activePlayer === 'A' ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
          }`}
          onEnded={activePlayer === 'A' ? handleEnded : undefined}
          onTimeUpdate={activePlayer === 'A' ? handleTimeUpdate : undefined}
          onPlay={() => { if (activePlayer === 'A') { setIsPlaying(true); setIsBuffering(false); } }}
          onPause={() => activePlayer === 'A' && setIsPlaying(false)}
          onCanPlayThrough={() => handleCanPlayThrough('A')}
          onLoadedData={() => handleLoadedData('A')}
          onWaiting={() => activePlayer === 'A' && setIsBuffering(true)}
          onPlaying={() => activePlayer === 'A' && setIsBuffering(false)}
          playsInline
          preload="auto"
        />

        {/* Player B */}
        <video
          ref={videoRefB}
          src={srcB || undefined}
          className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-200 ${
            activePlayer === 'B' ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
          }`}
          onEnded={activePlayer === 'B' ? handleEnded : undefined}
          onTimeUpdate={activePlayer === 'B' ? handleTimeUpdate : undefined}
          onPlay={() => { if (activePlayer === 'B') { setIsPlaying(true); setIsBuffering(false); } }}
          onPause={() => activePlayer === 'B' && setIsPlaying(false)}
          onCanPlayThrough={() => handleCanPlayThrough('B')}
          onLoadedData={() => handleLoadedData('B')}
          onWaiting={() => activePlayer === 'B' && setIsBuffering(true)}
          onPlaying={() => activePlayer === 'B' && setIsBuffering(false)}
          playsInline
          preload="auto"
        />

        {/* Vocals Badge */}
        <div className="absolute top-4 left-4 z-20 bg-gradient-to-r from-blue-600 to-cyan-600 text-white px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider backdrop-blur-sm shadow-lg">
          Vocals Only
        </div>

        {/* Duration Badge */}
        <div className="absolute top-4 right-4 z-20 bg-black/50 text-white px-3 py-1 rounded-full text-xs font-medium backdrop-blur-sm">
          {formatTime(totalDuration)}
        </div>

        {/* First play time badge */}
        {firstPlayTime !== null && (
          <div className="absolute top-3 right-3 z-40 bg-black/70 backdrop-blur-sm rounded-lg px-3 py-1.5 pointer-events-none">
            <span className="text-green-400 text-xs font-mono font-bold">First play: {firstPlayTime}s</span>
          </div>
        )}

        {/* Loading overlay — shows while preparing first chunk for playback (click to force play) */}
        {!isPlaying && !isWaitingForNextChunk && firstPlayTime === null && srcA && (
          <div
            className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 backdrop-blur-sm cursor-pointer"
            onClick={() => {
              console.log('[PLAY-CLICK] User clicked Processing overlay, forcing play...');
              const player = activePlayer === 'A' ? videoRefA.current : videoRefB.current;
              if (player) {
                player.play().then(() => {
                  setIsPlaying(true);
                  setIsBuffering(false);
                  const playElapsed = ((Date.now() - extractStartTimeRef.current) / 1000).toFixed(1);
                  setFirstPlayTime(parseFloat(playElapsed));
                  console.log(`[PLAY-CLICK] ✅ Playback started at ${playElapsed}s`);
                }).catch(err => console.error('[PLAY-CLICK] Play failed:', err));
              }
            }}
          >
            <div className="text-center">
              <div className="animate-spin rounded-full h-14 w-14 border-4 border-blue-500/30 border-t-blue-500 mx-auto mb-4"></div>
              <h3 className="text-white text-lg font-semibold mb-1">Processing</h3>
              <p className="text-gray-400 text-sm mb-3">Preparing vocals...</p>
              <div className="inline-flex items-center gap-2 bg-white/10 rounded-full px-4 py-2">
                <div className="w-2 h-2 rounded-full bg-blue-400 animate-pulse"></div>
                <span className="text-blue-300 text-lg font-mono font-bold">{elapsedSeconds}s</span>
              </div>
            </div>
          </div>
        )}

        {/* Waiting overlay — shows timer for gap between chunks */}
        {isWaitingForNextChunk && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-sm">
            <div className="text-center">
              <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-500/30 border-t-blue-500 mx-auto mb-3"></div>
              <p className="text-white text-sm font-medium mb-2">Processing next chunk...</p>
              <div className="inline-flex items-center gap-2 bg-white/10 rounded-full px-3 py-1.5">
                <div className="w-2 h-2 rounded-full bg-yellow-400 animate-pulse"></div>
                <span className="text-yellow-300 text-base font-mono font-bold">{chunkWaitSeconds}s</span>
              </div>
            </div>
          </div>
        )}

        {/* Play Overlay — only shows after first play (paused state) */}
        {!isPlaying && !isWaitingForNextChunk && firstPlayTime !== null && (
          <div
            className="absolute inset-0 z-30 flex items-center justify-center bg-black/20 cursor-pointer"
            onClick={togglePlayPause}
          >
            <div className="w-16 h-16 bg-white/20 backdrop-blur-md rounded-full flex items-center justify-center hover:bg-white/30 transition-all">
              <svg className="w-8 h-8 text-white ml-1" fill="currentColor" viewBox="0 0 20 20">
                <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
              </svg>
            </div>
          </div>
        )}

        {/* Controls */}
        <div className={`absolute bottom-0 left-0 right-0 z-30 bg-gradient-to-t from-black/80 to-transparent p-4 transition-opacity duration-300 ${showControls ? 'opacity-100' : 'opacity-0'}`}>
          {/* Progress Bar */}
          <div
            className="relative w-full h-2 bg-white/20 rounded-lg mb-4 cursor-pointer group/progress"
            onClick={handleSeek}
          >
            {/* Chunk status segments (background) */}
            {!isDirectMode && chunks.length > 1 && chunks.map((chunk, i) => {
              const startPct = chunks.slice(0, i).reduce((s, c) => s + c.duration, 0) / totalDuration * 100;
              const widthPct = chunk.duration / totalDuration * 100;
              const status = chunkStatus.get(i);
              const bgColor = status === 'ready'
                ? 'bg-green-500/25'
                : status === 'processing'
                  ? 'bg-yellow-500/25'
                  : 'bg-white/5';
              return (
                <div
                  key={i}
                  className={`absolute h-full ${bgColor}`}
                  style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                />
              );
            })}
            {/* Current progress */}
            <div
              className="absolute h-full bg-gradient-to-r from-blue-500 to-cyan-500 rounded-lg transition-all z-10"
              style={{ width: `${totalDuration > 0 ? (currentTime / totalDuration) * 100 : 0}%` }}
            />
            {/* Scrubber dot */}
            <div
              className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-white rounded-full shadow-lg opacity-0 group-hover/progress:opacity-100 transition-opacity z-20"
              style={{ left: `${totalDuration > 0 ? (currentTime / totalDuration) * 100 : 0}%`, marginLeft: '-6px' }}
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button onClick={togglePlayPause} className="text-white hover:text-cyan-400 transition-colors">
                {isPlaying ? (
                  <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                ) : (
                  <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
                  </svg>
                )}
              </button>
              {/* Time Display */}
              <span className="text-white text-sm font-medium">
                {formatTime(currentTime)} / {formatTime(totalDuration)}
              </span>
            </div>
            <div className="flex gap-4">
              <button onClick={toggleFullscreen} className="text-white hover:text-cyan-400 transition-colors">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                </svg>
              </button>
              <button onClick={onBackToHome || onClose} className="text-white hover:text-cyan-400 text-sm font-medium bg-white/10 hover:bg-white/20 px-4 py-1.5 rounded-full transition-colors backdrop-blur-sm">
                Back to Home
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

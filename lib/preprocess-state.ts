// Shared pre-processing state — module-level singleton
// page.tsx sets promises when user clicks a video
// VideoWithVocals awaits them instead of making a duplicate POST
//
// Two-stage design:
//   Stage 1 (metadata): resolves as soon as backend POST responds (~14s)
//   Stage 2 (chunk0):   resolves when GPU cleaning of chunk 0 finishes (~80-90s)
// This lets VideoWithVocals show UI after ~14s instead of blocking for 100+s.

export interface PreProcessData {
  unique_id: string;
  chunks: Array<{ index: number; start_time: number; end_time: number; duration: number; chunk_id: string }>;
  total_chunks: number;
  title?: string;
  video_duration?: number;
  chunk0Blob?: Blob;
}

// Stage 1: metadata (resolves fast)
let _metadataPromise: Promise<PreProcessData | null> | null = null;
let _metadataData: PreProcessData | null = null;

// Stage 2: chunk 0 blob (resolves when GPU done)
let _chunk0Promise: Promise<Blob | null> | null = null;
let _chunk0Blob: Blob | null = null;

// Legacy combined promise (kept for backward compat)
let _promise: Promise<PreProcessData | null> | null = null;
let _data: PreProcessData | null = null;

// --- Stage 1: Metadata ---

export function setMetadataPromise(p: Promise<PreProcessData | null>) {
  _metadataPromise = p;
  _metadataData = null;
  p.then((result) => { _metadataData = result; });
}

export function getMetadataPromise(): Promise<PreProcessData | null> | null {
  return _metadataPromise;
}

export function getMetadataData(): PreProcessData | null {
  return _metadataData;
}

// --- Stage 2: Chunk 0 blob ---

export function setChunk0Promise(p: Promise<Blob | null>) {
  _chunk0Promise = p;
  _chunk0Blob = null;
  p.then((result) => { _chunk0Blob = result; });
}

export function getChunk0Promise(): Promise<Blob | null> | null {
  return _chunk0Promise;
}

export function getChunk0Blob(): Blob | null {
  return _chunk0Blob;
}

// --- Legacy combined (used by YouTubePlayer.handleExtract) ---

export function setPreProcessPromise(p: Promise<PreProcessData | null> | null) {
  _promise = p;
  _data = null;
  if (p) {
    p.then((result) => { _data = result; });
  }
}

export function getPreProcessPromise(): Promise<PreProcessData | null> | null {
  return _promise;
}

export function getPreProcessData(): PreProcessData | null {
  return _data;
}

export function clearPreProcess() {
  _promise = null;
  _data = null;
  _metadataPromise = null;
  _metadataData = null;
  _chunk0Promise = null;
  _chunk0Blob = null;
}

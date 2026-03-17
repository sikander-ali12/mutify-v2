'use client';

import { useState, useEffect } from 'react';
import VideoWithVocals from './VideoWithVocals';
import { getPreProcessData } from '@/lib/preprocess-state';
import type { PreProcessData } from '@/lib/preprocess-state';

// Re-export for backwards compatibility
export type { PreProcessData };

interface YouTubePlayerProps {
  currentVideoId: string;
  onVideoClick?: (videoId: string) => void;
  onBack: () => void;
  onExtractStarted: () => void;
}

export default function YouTubePlayer({ currentVideoId, onVideoClick, onBack, onExtractStarted }: YouTubePlayerProps) {
  const [showVideoWithVocals, setShowVideoWithVocals] = useState(false);
  const [videoTitle, setVideoTitle] = useState('Loading...');
  const [videoChannel, setVideoChannel] = useState('');
  const [preProcessedData, setPreProcessedData] = useState<PreProcessData | null>(null);

  // Fetch video info
  useEffect(() => {
    const fetchVideoInfo = async () => {
      try {
        const response = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${currentVideoId}&format=json`);
        if (response.ok) {
          const data = await response.json();
          setVideoTitle(data.title || 'YouTube Video');
          setVideoChannel(data.author_name || 'YouTube');
        }
      } catch {
        setVideoTitle('YouTube Video');
        setVideoChannel('YouTube');
      }
    };
    if (currentVideoId) {
      fetchVideoInfo();
    }
  }, [currentVideoId]);

  const handleExtract = () => {
    onExtractStarted(); // Signal page.tsx not to cancel the job on back
    // Read latest data from shared module (may be null if still processing)
    setPreProcessedData(getPreProcessData());
    setShowVideoWithVocals(true);
  };

  // Show VideoWithVocals when extracting
  if (showVideoWithVocals) {
    return (
      <VideoWithVocals
        videoId={currentVideoId}
        videoTitle={videoTitle}
        onClose={() => setShowVideoWithVocals(false)}
        onBackToHome={onBack}
        preProcessedData={preProcessedData}
      />
    );
  }

  return (
    <div className="max-w-screen-xl mx-auto p-4 md:p-6">
      {/* Back Button */}
      <button
        onClick={onBack}
        className="flex items-center gap-2 mb-4 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
        </svg>
        <span className="text-sm font-medium">Back</span>
      </button>

      {/* Video Player */}
      <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden shadow-2xl">
        <iframe
          className="absolute inset-0 w-full h-full"
          src={`https://www.youtube.com/embed/${currentVideoId}?autoplay=1&rel=0&modestbranding=1`}
          title={videoTitle}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
        />
      </div>

      {/* Minimal Info + Action */}
      <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-lg md:text-xl font-bold text-gray-900 dark:text-white leading-tight line-clamp-2">
            {videoTitle}
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400 truncate">
            {videoChannel || 'YouTube'}
          </p>
        </div>

        <button
          onClick={handleExtract}
          className="shrink-0 px-6 py-3 bg-gradient-to-r from-blue-600 to-cyan-600 text-white font-bold rounded-full hover:opacity-95 transition shadow-lg shadow-blue-500/25 active:scale-[0.99]"
        >
          Extract Vocals
        </button>
      </div>
    </div>
  );
}

'use client';

import { useState, useRef, useEffect, useCallback } from 'react';

interface Video {
  id: string;
  title: string;
  channel: string;
  views: string;
  duration: string;
  thumbnail: string;
  description?: string;
  channelThumbnail?: string | null;
}

interface ReelsViewerProps {
  videos: Video[];
  onVideoSelect: (videoId: string) => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  loading?: boolean;
  initialVideoId?: string;
}

export default function ReelsViewer({ videos, onVideoSelect, onLoadMore, hasMore = true, loading = false, initialVideoId = '' }: ReelsViewerProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Set initial video index when initialVideoId is provided
  useEffect(() => {
    if (initialVideoId && videos.length > 0) {
      const index = videos.findIndex(v => v.id === initialVideoId);
      if (index !== -1) {
        setCurrentIndex(index);
      }
    }
  }, [initialVideoId, videos]);

  // Load more when near end
  useEffect(() => {
    if (currentIndex >= videos.length - 3 && hasMore && onLoadMore && !loading) {
      onLoadMore();
    }
  }, [currentIndex, videos.length, hasMore, onLoadMore, loading]);

  const goToNext = useCallback(() => {
    if (currentIndex < videos.length - 1 && !isTransitioning) {
      setIsTransitioning(true);
      setCurrentIndex(prev => prev + 1);
      setTimeout(() => setIsTransitioning(false), 400);
    }
  }, [currentIndex, videos.length, isTransitioning]);

  const goToPrev = useCallback(() => {
    if (currentIndex > 0 && !isTransitioning) {
      setIsTransitioning(true);
      setCurrentIndex(prev => prev - 1);
      setTimeout(() => setIsTransitioning(false), 400);
    }
  }, [currentIndex, isTransitioning]);

  // Handle keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        goToNext();
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        goToPrev();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goToNext, goToPrev]);

  // Handle wheel scroll
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let lastScrollTime = 0;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const now = Date.now();
      if (now - lastScrollTime < 500) return; // Debounce
      lastScrollTime = now;
      
      if (e.deltaY > 0) {
        goToNext();
      } else if (e.deltaY < 0) {
        goToPrev();
      }
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, [goToNext, goToPrev]);

  // Touch swipe support
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let touchStartY = 0;
    let touchEndY = 0;

    const handleTouchStart = (e: TouchEvent) => {
      touchStartY = e.touches[0].clientY;
    };

    const handleTouchEnd = (e: TouchEvent) => {
      touchEndY = e.changedTouches[0].clientY;
      const diff = touchStartY - touchEndY;
      
      if (Math.abs(diff) > 50) {
        if (diff > 0) {
          goToNext();
        } else {
          goToPrev();
        }
      }
    };

    container.addEventListener('touchstart', handleTouchStart, { passive: true });
    container.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchend', handleTouchEnd);
    };
  }, [goToNext, goToPrev]);

  if (videos.length === 0 && !loading) {
    return (
      <div className="h-[calc(100vh-4rem)] flex items-center justify-center bg-black">
        <div className="text-center text-white">
          <svg className="w-16 h-16 mx-auto mb-4 text-gray-600" fill="currentColor" viewBox="0 0 24 24">
            <path d="M17.77 10.32l-1.2-.5L18 9.06c1.84-.96 2.53-3.23 1.56-5.06s-3.24-2.53-5.07-1.56L12 3.66l-2.49-1.22C7.68 1.48 5.41 2.17 4.44 4s-.28 4.1 1.56 5.06l1.43.76-1.2.5a4 4 0 00-2.23 5.2l.62 1.5a4 4 0 005.21 2.23L12 18l2.17 1.25a4 4 0 005.21-2.23l.62-1.5a4 4 0 00-2.23-5.2z" />
          </svg>
          <p className="text-xl font-bold">No Shorts Available</p>
          <p className="text-gray-400 mt-2">Check back later for new content</p>
        </div>
      </div>
    );
  }

  if (loading && videos.length === 0) {
    return (
      <div className="h-[calc(100vh-4rem)] flex items-center justify-center bg-black">
        <div className="text-center">
          <div className="animate-spin h-12 w-12 border-4 border-purple-500 border-t-transparent rounded-full mx-auto mb-4"></div>
          <p className="text-white text-lg">Loading Shorts...</p>
        </div>
      </div>
    );
  }

  const currentVideo = videos[currentIndex];

  return (
    <div 
      ref={containerRef}
      className="h-[calc(100vh-4rem)] bg-black relative overflow-hidden"
    >
      {/* Background Blur */}
      <div className="absolute inset-0 scale-150 blur-3xl opacity-20">
        <img
          src={currentVideo?.thumbnail || `https://img.youtube.com/vi/${currentVideo?.id}/maxresdefault.jpg`}
          alt=""
          className="w-full h-full object-cover transition-all duration-500"
          referrerPolicy="no-referrer"
          loading="lazy"
        />
      </div>

      {/* Main Video Container */}
      <div className="relative h-full flex items-center justify-center">
        <div 
          className="relative w-full max-w-[420px] mx-4 h-[85vh] max-h-[750px] transition-all duration-300"
          style={{
            transform: isTransitioning ? 'scale(0.95)' : 'scale(1)',
            opacity: isTransitioning ? 0.8 : 1,
          }}
        >
          {/* Video Player */}
          <div className="relative w-full h-full bg-gray-900 rounded-2xl overflow-hidden shadow-2xl">
            {/* YouTube Embed */}
            <iframe
              key={currentVideo?.id}
              src={`https://www.youtube.com/embed/${currentVideo?.id}?autoplay=1&mute=0&controls=1&loop=1&playlist=${currentVideo?.id}&rel=0&modestbranding=1&playsinline=1`}
              className="absolute inset-0 w-full h-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              title={currentVideo?.title}
            />

            {/* Extract Vocals Button */}
            <button
              onClick={() => onVideoSelect(currentVideo?.id)}
              className="absolute top-4 left-4 px-4 py-2 bg-gradient-to-r from-purple-600 to-pink-600 text-white text-sm font-bold rounded-full shadow-lg hover:scale-105 transition-transform z-20 flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                <path d="M18 3a1 1 0 00-1.196-.98l-10 2A1 1 0 006 5v9.114A4.369 4.369 0 005 14c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V7.82l8-1.6v5.894A4.37 4.37 0 0015 12c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V3z" />
              </svg>
              Extract Vocals
            </button>

            {/* Video Info Overlay */}
            <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent p-4 pt-24 pointer-events-none">
              <div className="flex items-center gap-3 mb-3">
                {/* Channel Avatar */}
                <div className="w-10 h-10 rounded-full overflow-hidden flex-shrink-0 bg-gray-700">
                  {currentVideo?.channelThumbnail ? (
                    <img 
                      src={currentVideo.channelThumbnail} 
                      alt={currentVideo?.channel} 
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-red-500 to-red-600 flex items-center justify-center">
                      <span className="text-white font-bold text-base">{currentVideo?.channel?.charAt(0)?.toUpperCase() || 'Y'}</span>
                    </div>
                  )}
                </div>
                
                <div className="flex-1 min-w-0">
                  <p className="text-white font-semibold text-sm truncate">
                    {currentVideo?.channel}
                  </p>
                  {currentVideo?.views && (
                    <p className="text-white/70 text-xs">{currentVideo?.views} views</p>
                  )}
                </div>
                
                {/* Follow Button */}
                <button className="px-5 py-2 bg-white text-black text-xs font-bold rounded-full hover:bg-gray-100 transition-all pointer-events-auto active:scale-95">
                  Follow
                </button>
              </div>
              <h3 className="text-white font-medium text-sm line-clamp-2 leading-relaxed">{currentVideo?.title}</h3>
            </div>
          </div>
        </div>

        {/* Right Side Actions */}
        <div className="absolute right-4 md:right-8 top-1/2 -translate-y-1/2 flex flex-col items-center gap-4 z-30">
          {/* Previous */}
          <button
            onClick={goToPrev}
            disabled={currentIndex === 0}
            className="w-14 h-14 bg-white/10 backdrop-blur-md rounded-full flex items-center justify-center hover:bg-white/25 transition-all disabled:opacity-30 disabled:cursor-not-allowed group active:scale-90"
          >
            <svg className="w-7 h-7 text-white group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 15l7-7 7 7" />
            </svg>
          </button>

          {/* Next - Main action */}
          <button
            onClick={goToNext}
            disabled={currentIndex >= videos.length - 1 && !hasMore}
            className="w-16 h-16 bg-gradient-to-br from-purple-500 to-pink-500 rounded-full flex items-center justify-center hover:from-purple-400 hover:to-pink-400 transition-all shadow-lg shadow-purple-500/30 group active:scale-90 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <svg className="w-8 h-8 text-white group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          {/* Like */}
          <button className="w-14 h-14 bg-white/10 backdrop-blur-md rounded-full flex flex-col items-center justify-center hover:bg-white/25 transition-all group active:scale-90">
            <svg className="w-6 h-6 text-white group-hover:text-red-500 group-hover:scale-110 transition-all" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
            </svg>
          </button>

          {/* Share */}
          <button className="w-14 h-14 bg-white/10 backdrop-blur-md rounded-full flex items-center justify-center hover:bg-white/25 transition-all group active:scale-90">
            <svg className="w-6 h-6 text-white group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
            </svg>
          </button>
        </div>
      </div>

      {/* Progress Indicator */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20">
        <div className="bg-black/60 backdrop-blur-md px-5 py-2.5 rounded-full flex items-center gap-3">
          <span className="text-white text-sm font-bold">
            {currentIndex + 1}
          </span>
          <div className="w-24 h-1.5 bg-white/20 rounded-full overflow-hidden">
            <div 
              className="h-full bg-gradient-to-r from-purple-500 to-pink-500 rounded-full transition-all duration-300"
              style={{ width: `${((currentIndex + 1) / videos.length) * 100}%` }}
            />
          </div>
          <span className="text-white/60 text-sm">
            {videos.length}
          </span>
        </div>
      </div>

      {/* Loading More Indicator */}
      {loading && currentIndex >= videos.length - 3 && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20">
          <div className="bg-black/60 backdrop-blur-md px-4 py-2 rounded-full flex items-center gap-2">
            <div className="animate-spin h-4 w-4 border-2 border-purple-500 border-t-transparent rounded-full"></div>
            <span className="text-white text-sm">Loading more...</span>
          </div>
        </div>
      )}

      {/* Keyboard Hints */}
      <div className="hidden md:block absolute bottom-4 left-4 z-20">
        <div className="bg-black/50 backdrop-blur-md px-3 py-2 rounded-lg">
          <p className="text-white/60 text-xs">
            <span className="text-white font-medium">↑↓</span> Navigate • <span className="text-white font-medium">Scroll</span> or <span className="text-white font-medium">Swipe</span>
          </p>
        </div>
      </div>

      {/* Swipe Hint for Mobile */}
      <div className="md:hidden absolute bottom-4 left-1/2 -translate-x-1/2 z-20">
        <div className="bg-black/50 backdrop-blur-md px-4 py-2 rounded-full">
          <p className="text-white/70 text-xs flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 11l5-5m0 0l5 5m-5-5v12" />
            </svg>
            Swipe to navigate
          </p>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import ReelsViewer from './ReelsViewer';

interface Video {
  id: string;
  title: string;
  channel: string;
  views: string;
  duration: string;
  thumbnail: string;
  description?: string;
  channelId?: string;
  channelThumbnail?: string | null;
}

interface SearchLandingProps {
  onVideoSelect: (videoId: string) => void;
  onShortSelect?: (videoId: string) => void;
  initialView?: 'home' | 'trending' | 'shorts';
  selectedShortId?: string;
  /** When false, hides Trending/Shorts and avoids YouTube API fetches. */
  exploreEnabled?: boolean;
  /** User-selected interests (used for "For you" on Home). */
  interests?: string[];
}

export default function SearchLanding({ onVideoSelect, onShortSelect, initialView = 'home', selectedShortId = '', exploreEnabled = true, interests = [] }: SearchLandingProps) {
  const [searchInput, setSearchInput] = useState('');
  const [error, setError] = useState('');
  const [forYouVideos, setForYouVideos] = useState<Video[]>([]);
  const [forYouLoading, setForYouLoading] = useState(false);
  const [trendingVideos, setTrendingVideos] = useState<Video[]>([]);
  const [shortsVideos, setShortsVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingShortsMore, setLoadingShortsMore] = useState(false);
  const [searchResults, setSearchResults] = useState<Video[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [lastSearchTerm, setLastSearchTerm] = useState<string | null>(null);
  const [searchNextToken, setSearchNextToken] = useState<string | null>(null);
  const [loadingMoreSearch, setLoadingMoreSearch] = useState(false);
  const [suggestions, setSuggestions] = useState<Video[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const [trendingNextToken, setTrendingNextToken] = useState<string | null>(null);
  const [shortsNextToken, setShortsNextToken] = useState<string | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const shortsContainerRef = useRef<HTMLDivElement>(null);
  const suggestionAbortRef = useRef<AbortController | null>(null);
  const suggestionDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestionBlurTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cacheRef = useRef<
    Record<
      'home' | 'trending' | 'shorts',
      {
        trendingVideos: Video[];
        shortsVideos: Video[];
        trendingNextToken: string | null;
        shortsNextToken: string | null;
      } | null
    >
  >({
    home: null,
    trending: null,
    shorts: null,
  });
  const forYouCacheRef = useRef<{
    key: string;
    videos: Video[];
  } | null>(null);

  const normalizedInterests = interests
    .map((i) => i.toLowerCase().trim())
    .filter(Boolean)
    .slice(0, 20);
  const interestsKey = normalizedInterests.join('|');

  const [forYouNextToken, setForYouNextToken] = useState<string | null>(null);
  const [loadingMoreForYou, setLoadingMoreForYou] = useState(false);

  // Fetch videos based on view
  useEffect(() => {
    fetchInitialData();
  }, [initialView, exploreEnabled, interestsKey]);

  const fetchInitialData = async () => {
    setLoading(true);
    // For You (interest based) - home only
    if (initialView === 'home' && interestsKey.length > 0) {
      const key = interestsKey;
      if (forYouCacheRef.current && forYouCacheRef.current.key === key) {
        setForYouVideos(forYouCacheRef.current.videos);
      } else {
        setForYouLoading(true);
        try {
          const q = normalizedInterests.slice(0, 3).join(' ');
          const res = await fetch(`/api/youtube?type=search&q=${encodeURIComponent(q)}&maxResults=24`);
          const data = await res.json();
          const items = data.items || [];
          setForYouVideos(items);
          setForYouNextToken(data.nextPageToken || null);
          forYouCacheRef.current = { key, videos: items };
        } catch {
          setForYouVideos([]);
          setForYouNextToken(null);
        } finally {
          setForYouLoading(false);
        }
      }
    } else {
      setForYouVideos([]);
      setForYouNextToken(null);
    }

    if (!exploreEnabled) {
      // Logged-in minimal mode: avoid extra API calls/errors (but keep For You)
      setTrendingVideos([]);
      setShortsVideos([]);
      setTrendingNextToken(null);
      setShortsNextToken(null);
      setSearchResults([]);
      setLoading(false);
      return;
    }

    // Use cache to avoid refetching when coming back / switching views
    const cached = cacheRef.current[initialView];
    if (cached) {
      setTrendingVideos(cached.trendingVideos);
      setShortsVideos(cached.shortsVideos);
      setTrendingNextToken(cached.trendingNextToken);
      setShortsNextToken(cached.shortsNextToken);
      setLoading(false);
      return;
    }

    // Add timestamp to force fresh results each time
    const timestamp = Date.now();
    
    try {
      if (initialView === 'shorts') {
        const shortsRes = await fetch(`/api/youtube?type=shorts&maxResults=20&refresh=${timestamp}`);
        const shortsData = await shortsRes.json();
        setShortsVideos(shortsData.items || []);
        setShortsNextToken(shortsData.nextPageToken || null);
        setTrendingVideos([]);
        cacheRef.current.shorts = {
          trendingVideos: [],
          shortsVideos: shortsData.items || [],
          trendingNextToken: null,
          shortsNextToken: shortsData.nextPageToken || null,
        };
      } else if (initialView === 'trending') {
        const trendingRes = await fetch(`/api/youtube?type=trending&maxResults=20&refresh=${timestamp}`);
        const trendingData = await trendingRes.json();
        setTrendingVideos(trendingData.items || []);
        setTrendingNextToken(trendingData.nextPageToken || null);
        setShortsVideos([]);
        cacheRef.current.trending = {
          trendingVideos: trendingData.items || [],
          shortsVideos: [],
          trendingNextToken: trendingData.nextPageToken || null,
          shortsNextToken: null,
        };
      } else {
        // Home - show both with fresh results
        const [trendingRes, shortsRes] = await Promise.all([
          fetch(`/api/youtube?type=trending&maxResults=12&refresh=${timestamp}`),
          fetch(`/api/youtube?type=shorts&maxResults=12&refresh=${timestamp}`),
        ]);
        const trendingData = await trendingRes.json();
        const shortsData = await shortsRes.json();
        setTrendingVideos(trendingData.items || []);
        setShortsVideos(shortsData.items || []);
        setTrendingNextToken(trendingData.nextPageToken || null);
        setShortsNextToken(shortsData.nextPageToken || null);
        cacheRef.current.home = {
          trendingVideos: trendingData.items || [],
          shortsVideos: shortsData.items || [],
          trendingNextToken: trendingData.nextPageToken || null,
          shortsNextToken: shortsData.nextPageToken || null,
        };
      }
    } catch (err) {
      console.error('Failed to fetch videos:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchMoreTrending = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    
    try {
      const response = await fetch(`/api/youtube?type=trending&maxResults=16${trendingNextToken ? `&pageToken=${trendingNextToken}` : ''}`);
      const data = await response.json();

      // Stop on API error
      if (data.error) {
        console.error('API Error:', data.error);
        setTrendingNextToken(null); // Stop infinite scroll on error
        return;
      }

      // Filter out duplicates
      const newVideos = (data.items || []).filter((newVideo: Video) =>
        !trendingVideos.some(existing => existing.id === newVideo.id)
      );

      if (newVideos.length > 0) {
        setTrendingVideos(prev => [...prev, ...newVideos]);
      }
      setTrendingNextToken(data.nextPageToken || null);

      // update cache for current view
      const nextList = [...trendingVideos, ...newVideos];
      cacheRef.current[initialView] = {
        trendingVideos: nextList,
        shortsVideos,
        trendingNextToken: data.nextPageToken || null,
        shortsNextToken,
      };
    } catch (err) {
      console.error('Failed to fetch more videos:', err);
      setTrendingNextToken(null); // Stop on error
    } finally {
      setLoadingMore(false);
    }
  };

  const fetchMoreShorts = useCallback(async () => {
    if (loadingShortsMore) return;
    setLoadingShortsMore(true);
    
    try {
      const response = await fetch(`/api/youtube?type=shorts&maxResults=16${shortsNextToken ? `&pageToken=${shortsNextToken}` : ''}`);
      const data = await response.json();

      // Stop on API error
      if (data.error) {
        console.error('API Error:', data.error);
        setShortsNextToken(null); // Stop infinite scroll on error
        return;
      }

      // Filter out duplicates
      const newShorts = (data.items || []).filter((newVideo: Video) =>
        !shortsVideos.some(existing => existing.id === newVideo.id)
      );

      if (newShorts.length > 0) {
        setShortsVideos(prev => [...prev, ...newShorts]);
      }
      setShortsNextToken(data.nextPageToken || null);

      // update cache for current view
      const nextList = [...shortsVideos, ...newShorts];
      cacheRef.current[initialView] = {
        trendingVideos,
        shortsVideos: nextList,
        trendingNextToken,
        shortsNextToken: data.nextPageToken || null,
      };
    } catch (err) {
      console.error('Failed to fetch more shorts:', err);
      setShortsNextToken(null); // Stop on error
    } finally {
      setLoadingShortsMore(false);
    }
  }, [shortsNextToken, loadingShortsMore, shortsVideos]);

  // Fetch more "For You" videos (interest-based)
  const fetchMoreForYou = useCallback(async () => {
    if (loadingMoreForYou || !forYouNextToken) return;
    setLoadingMoreForYou(true);
    
    try {
      const q = normalizedInterests.slice(0, 3).join(' ');
      const response = await fetch(`/api/youtube?type=search&q=${encodeURIComponent(q)}&maxResults=24&pageToken=${forYouNextToken}`);
      const data = await response.json();
      
      if (data.error) {
        console.error('API Error:', data.error);
        setForYouNextToken(null);
        return;
      }
      
      const newVideos = (data.items || []).filter((newVideo: Video) => 
        !forYouVideos.some(existing => existing.id === newVideo.id)
      );
      
      if (newVideos.length > 0) {
        setForYouVideos(prev => [...prev, ...newVideos]);
      }
      setForYouNextToken(data.nextPageToken || null);
    } catch (err) {
      console.error('Failed to fetch more For You videos:', err);
      setForYouNextToken(null);
    } finally {
      setLoadingMoreForYou(false);
    }
  }, [forYouNextToken, loadingMoreForYou, forYouVideos, normalizedInterests]);

  const fetchMoreSearch = useCallback(async () => {
    if (loadingMoreSearch || !searchNextToken || !lastSearchTerm) return;
    setLoadingMoreSearch(true);
    try {
      const response = await fetch(`/api/youtube?type=search&q=${encodeURIComponent(lastSearchTerm)}&maxResults=20&pageToken=${searchNextToken}`);
      const data = await response.json();
      if (data.error) {
        setSearchNextToken(null);
        return;
      }
      const newVideos = (data.items || []).filter((newVideo: Video) =>
        !searchResults.some(existing => existing.id === newVideo.id)
      );
      if (newVideos.length > 0) {
        setSearchResults(prev => [...prev, ...newVideos]);
      }
      setSearchNextToken(data.nextPageToken || null);
    } catch {
      setSearchNextToken(null);
    } finally {
      setLoadingMoreSearch(false);
    }
  }, [loadingMoreSearch, searchNextToken, lastSearchTerm, searchResults]);

  // Infinite scroll for all views
  const handleObserver = useCallback((entries: IntersectionObserverEntry[]) => {
    const target = entries[0];
    if (!target.isIntersecting || loading) return;

    // Search results infinite scroll
    if (searchResults.length > 0) {
      if (searchNextToken && !loadingMoreSearch) {
        fetchMoreSearch();
      }
      return;
    }

    // Load more based on current view
    if (initialView === 'home') {
      // For "For You" section on home
      if (forYouNextToken && !loadingMoreForYou) {
        fetchMoreForYou();
      }
      // Also load trending if available
      else if (trendingNextToken && !loadingMore) {
        fetchMoreTrending();
      }
    } else if (initialView === 'trending' && trendingNextToken && !loadingMore) {
      fetchMoreTrending();
    } else if (initialView === 'shorts' && shortsNextToken && !loadingShortsMore) {
      fetchMoreShorts();
    }
  }, [loading, searchResults.length, searchNextToken, loadingMoreSearch, fetchMoreSearch, initialView, forYouNextToken, loadingMoreForYou, fetchMoreForYou, trendingNextToken, loadingMore, fetchMoreTrending, shortsNextToken, loadingShortsMore, fetchMoreShorts]);

  useEffect(() => {
    observerRef.current = new IntersectionObserver(handleObserver, {
      root: null,
      rootMargin: '300px',
      threshold: 0.1,
    });
    if (loadMoreRef.current) {
      observerRef.current.observe(loadMoreRef.current);
    }
    return () => {
      if (observerRef.current) observerRef.current.disconnect();
    };
  }, [handleObserver]);

  // Check scroll position for shorts carousel + infinite load
  const checkScrollPosition = useCallback(() => {
    const container = shortsContainerRef.current;
    if (container) {
      const scrollLeft = container.scrollLeft;
      const scrollWidth = container.scrollWidth;
      const clientWidth = container.clientWidth;
      
      setCanScrollLeft(scrollLeft > 10);
      setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 10);
      
      // Infinite scroll for shorts carousel - load more when near end
      if (scrollLeft > scrollWidth - clientWidth - 300 && shortsNextToken && !loadingShortsMore) {
        fetchMoreShorts();
      }
    }
  }, [shortsNextToken, loadingShortsMore, fetchMoreShorts]);

  useEffect(() => {
    const container = shortsContainerRef.current;
    if (container) {
      container.addEventListener('scroll', checkScrollPosition);
      checkScrollPosition();
      return () => container.removeEventListener('scroll', checkScrollPosition);
    }
  }, [shortsVideos, checkScrollPosition]);

  const scrollShorts = (direction: 'left' | 'right') => {
    const container = shortsContainerRef.current;
    if (container) {
      const scrollAmount = direction === 'left' ? -400 : 400;
      container.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  const extractVideoId = (input: string): string | null => {
    const trimmed = input.trim();
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
      /youtube\.com\/.*[?&]v=([a-zA-Z0-9_-]{11})/,
    ];
    for (const pattern of patterns) {
      const match = trimmed.match(pattern);
      if (match && match[1]) return match[1];
    }
    return null;
  };

  const runSearch = async (term: string) => {
    const q = term.trim();
    if (!q) return;
    setError('');
    setIsSearching(true);
    setLastSearchTerm(q);
    setSearchResults([]);
    setSuggestions([]);
    setSuggestionsOpen(false);
    setActiveSuggestionIndex(-1);

    try {
      const response = await fetch(`/api/youtube?type=search&q=${encodeURIComponent(q)}&maxResults=20`);
      const data = await response.json();
      if (data?.error) {
        throw new Error(data.error?.message || 'Search failed');
      }
      setSearchResults(data.items || []);
      setSearchNextToken(data.nextPageToken || null);
    } catch {
      setError('Search failed. Please try again.');
      setSearchResults([]);
      setSearchNextToken(null);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!searchInput.trim()) {
      setError('Please enter a YouTube URL or search term');
      return;
    }
    const videoId = extractVideoId(searchInput);
    if (videoId) {
      setSuggestions([]);
      setSuggestionsOpen(false);
      onVideoSelect(videoId);
      return;
    }
    await runSearch(searchInput);
  };

  const clearSearch = () => {
    setSearchResults([]);
    setLastSearchTerm(null);
    setSearchInput('');
    setError('');
    setSuggestions([]);
    setSuggestionsOpen(false);
    setActiveSuggestionIndex(-1);
    setSearchNextToken(null);
  };

  // Suggestions while typing (debounced)
  useEffect(() => {
    const q = searchInput.trim();

    if (suggestionDebounceRef.current) {
      clearTimeout(suggestionDebounceRef.current);
      suggestionDebounceRef.current = null;
    }
    if (suggestionAbortRef.current) {
      suggestionAbortRef.current.abort();
      suggestionAbortRef.current = null;
    }

    if (!q || q.length < 2) {
      setSuggestions([]);
      setActiveSuggestionIndex(-1);
      return;
    }
    // If it's a URL/id, don't show suggestions (Enter should open directly)
    if (extractVideoId(q)) {
      setSuggestions([]);
      setActiveSuggestionIndex(-1);
      return;
    }

    suggestionDebounceRef.current = setTimeout(async () => {
      const controller = new AbortController();
      suggestionAbortRef.current = controller;
      setSuggestionsLoading(true);

      try {
        const res = await fetch(`/api/youtube?type=search&q=${encodeURIComponent(q)}&maxResults=8`, {
          signal: controller.signal,
        });
        const data = await res.json();
        const items: Video[] = Array.isArray(data?.items) ? data.items : [];
        // unique by id (avoid duplicates)
        const seen = new Set<string>();
        const unique = items.filter((v) => {
          if (!v?.id || seen.has(v.id)) return false;
          seen.add(v.id);
          return true;
        });
        setSuggestions(unique);
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          setSuggestions([]);
        }
      } finally {
        setSuggestionsLoading(false);
      }
    }, 250);

    return () => {
      if (suggestionDebounceRef.current) {
        clearTimeout(suggestionDebounceRef.current);
        suggestionDebounceRef.current = null;
      }
      if (suggestionAbortRef.current) {
        suggestionAbortRef.current.abort();
        suggestionAbortRef.current = null;
      }
    };
  }, [searchInput]);

  useEffect(() => {
    // keep active index in range when suggestions change
    if (activeSuggestionIndex >= suggestions.length) {
      setActiveSuggestionIndex(suggestions.length ? suggestions.length - 1 : -1);
    }
  }, [activeSuggestionIndex, suggestions.length]);

  const applySuggestion = async (video: Video) => {
    const term = (video?.title || '').trim();
    if (!term) return;
    setSearchInput(term);
    setSuggestionsOpen(false);
    setSuggestions([]);
    setActiveSuggestionIndex(-1);
    await runSearch(term);
  };

  const isShowingSearchResults = lastSearchTerm !== null;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center pb-20">
        <div className="text-center">
          <div className="relative w-16 h-16 mx-auto mb-4">
            <div className="absolute inset-0 rounded-full border-4 border-blue-200 dark:border-blue-900"></div>
            <div className="absolute inset-0 rounded-full border-4 border-blue-500 border-t-transparent animate-spin"></div>
          </div>
          <p className="text-gray-500 dark:text-gray-400 font-medium">Loading videos...</p>
        </div>
      </div>
    );
  }

  // Show ReelsViewer for shorts view
  if (initialView === 'shorts') {
    return (
      <ReelsViewer
        videos={shortsVideos}
        onVideoSelect={onVideoSelect}
        onLoadMore={fetchMoreShorts}
        hasMore={!!shortsNextToken}
        loading={loadingShortsMore}
        initialVideoId={selectedShortId}
      />
    );
  }

  return (
    <div className="min-h-screen pb-24">
      {/* Search Bar (main) */}
      <div className="px-4 md:px-6 pt-4">
        <form onSubmit={handleSubmit} className="max-w-3xl mx-auto">
          <div className="relative">
            <div className="flex gap-2 bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-gray-800 rounded-2xl p-2 shadow-sm">
              <input
                type="text"
                value={searchInput}
                autoComplete="off"
                onFocus={() => {
                  if (suggestionBlurTimeoutRef.current) {
                    clearTimeout(suggestionBlurTimeoutRef.current);
                    suggestionBlurTimeoutRef.current = null;
                  }
                  setSuggestionsOpen(true);
                }}
                onBlur={() => {
                  // allow clicking a suggestion without it disappearing first
                  suggestionBlurTimeoutRef.current = setTimeout(() => setSuggestionsOpen(false), 120);
                }}
                onKeyDown={async (e) => {
                  if (!suggestionsOpen) return;
                  if (e.key === 'Escape') {
                    setSuggestionsOpen(false);
                    setActiveSuggestionIndex(-1);
                    return;
                  }
                  if (!suggestions.length) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveSuggestionIndex((idx) => Math.min(idx + 1, suggestions.length - 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveSuggestionIndex((idx) => Math.max(idx - 1, 0));
                  } else if (e.key === 'Enter' && activeSuggestionIndex >= 0) {
                    e.preventDefault();
                    await applySuggestion(suggestions[activeSuggestionIndex]);
                  }
                }}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setError('');
                  setSuggestionsOpen(true);
                  setActiveSuggestionIndex(-1);
                }}
                placeholder="Paste YouTube URL or search..."
                className="flex-1 px-4 py-3 rounded-xl bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/60"
              />
              <button
              type="submit"
              disabled={isSearching}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 text-white font-semibold disabled:opacity-60 active:scale-[0.99]"
              >
                {isSearching ? '...' : 'Search'}
              </button>
            </div>

            {/* Suggestions dropdown */}
            {suggestionsOpen && searchInput.trim().length >= 2 && !extractVideoId(searchInput) && (suggestionsLoading || suggestions.length > 0) && (
              <div className="absolute left-0 right-0 mt-2 bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-gray-800 rounded-2xl shadow-xl overflow-hidden z-40">
                {suggestionsLoading && (
                  <div className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400 flex items-center gap-2">
                    <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                    Suggestions…
                  </div>
                )}
                {suggestions.map((v, idx) => (
                  <button
                    key={`s-${v.id}-${idx}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applySuggestion(v)}
                    className={`w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-900/60 transition ${
                      idx === activeSuggestionIndex ? 'bg-blue-50 dark:bg-blue-900/20' : ''
                    }`}
                  >
                    <img
                      src={v.thumbnail || `https://img.youtube.com/vi/${v.id}/hqdefault.jpg`}
                      alt=""
                      className="w-14 h-10 rounded-lg object-cover flex-shrink-0 bg-gray-200 dark:bg-gray-800"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{v.title}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{v.channel}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
          {error && <p className="mt-2 text-red-600 dark:text-red-300 text-sm">{error}</p>}
        </form>
      </div>

      {/* Hero Section - Only on Home */}
      {initialView === 'home' && (
        <div className="relative overflow-hidden bg-gradient-to-br from-blue-900 via-blue-800 to-cyan-800 py-8 px-4 mb-6">
          <div className="absolute inset-0 opacity-10 bg-[radial-gradient(circle_at_50%_50%,white_1px,transparent_1px)] bg-[length:24px_24px]"></div>
          <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/20 rounded-full blur-3xl"></div>
          <div className="absolute bottom-0 left-0 w-96 h-96 bg-blue-500/20 rounded-full blur-3xl"></div>
          <div className="relative max-w-3xl mx-auto text-center">
            <div className="flex justify-center mb-3">
              <img src="/mutify-logo.png" alt="Mutify" className="w-48 h-auto" />
            </div>
            <p className="text-sm md:text-base text-white/80 mb-4">
              Extract vocals from any YouTube video
            </p>
          </div>
        </div>
      )}

      {/* Trending Page Header */}
      {initialView === 'trending' && (
        <div className="px-4 md:px-6 pt-4 pb-2">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gradient-to-br from-orange-500 to-red-500 rounded-xl shadow-lg shadow-orange-500/30">
              <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M12.395 2.553a1 1 0 00-1.45-.385c-.345.23-.614.558-.822.88-.214.33-.403.713-.57 1.116-.334.804-.614 1.768-.84 2.734a31.365 31.365 0 00-.613 3.58 2.64 2.64 0 01-.945-1.067c-.328-.68-.398-1.534-.398-2.654A1 1 0 005.05 6.05 6.981 6.981 0 003 11a7 7 0 1011.95-4.95c-.592-.591-.98-.985-1.348-1.467-.363-.476-.724-1.063-1.207-2.03zM12.12 15.12A3 3 0 017 13s.879.5 2.5.5c0-1 .5-4 1.25-4.5.5 1 .786 1.293 1.371 1.879A2.99 2.99 0 0113 13a2.99 2.99 0 01-.879 2.121z" clipRule="evenodd" />
              </svg>
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Trending</h1>
              <p className="text-gray-500 dark:text-gray-400 text-sm">Popular videos right now</p>
            </div>
          </div>
        </div>
      )}

      <div className="px-4 md:px-6 max-w-screen-2xl mx-auto">
        {/* Search Results */}
        {isShowingSearchResults ? (
          <div className="mb-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">🔍 Results for "{lastSearchTerm}"</h2>
              <button onClick={clearSearch} className="text-blue-600 hover:text-blue-700 font-medium text-sm transition-colors">✕ Clear</button>
            </div>
            {searchResults.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {searchResults.map((video, idx) => (
                  <VideoCard key={`${video.id}-${idx}`} video={video} onClick={() => onVideoSelect(video.id)} />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white/60 dark:bg-[#0f0f0f]/60 p-6 text-gray-600 dark:text-gray-300">
                <p className="font-semibold">No videos found.</p>
                <p className="text-sm mt-1 text-gray-500 dark:text-gray-400">Try a different keyword, or paste a YouTube link/video ID.</p>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Shorts Section - Home Only */}
            {shortsVideos.length > 0 && initialView === 'home' && (
              <div className="mb-8 relative">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 bg-gradient-to-br from-red-500 to-pink-600 rounded-lg shadow-lg shadow-red-500/30">
                      <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M17.77 10.32l-1.2-.5L18 9.06c1.84-.96 2.53-3.23 1.56-5.06s-3.24-2.53-5.07-1.56L12 3.66l-2.49-1.22C7.68 1.48 5.41 2.17 4.44 4s-.28 4.1 1.56 5.06l1.43.76-1.2.5a4 4 0 00-2.23 5.2l.62 1.5a4 4 0 005.21 2.23L12 18l2.17 1.25a4 4 0 005.21-2.23l.62-1.5a4 4 0 00-2.23-5.2z" />
                      </svg>
                    </div>
                    <h2 className="text-xl font-bold text-gray-900 dark:text-white">Shorts</h2>
                    {loadingShortsMore && (
                      <div className="ml-2 flex items-center gap-2 text-gray-500 text-xs">
                        <div className="w-3 h-3 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                        Loading...
                      </div>
                    )}
                  </div>
                  {/* Top-side controls (Previous / Next) */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => scrollShorts('left')}
                      disabled={!canScrollLeft}
                      aria-label="Previous shorts"
                      className="w-10 h-10 rounded-full bg-white dark:bg-[#212121] shadow-lg flex items-center justify-center transition-all hover:shadow-blue-500/20 hover:scale-105 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
                    >
                      <svg className="w-5 h-5 text-gray-800 dark:text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollShorts('right')}
                      disabled={!canScrollRight}
                      aria-label="Next shorts"
                      className="w-10 h-10 rounded-full bg-white dark:bg-[#212121] shadow-lg flex items-center justify-center transition-all hover:shadow-blue-500/20 hover:scale-105 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
                    >
                      <svg className="w-5 h-5 text-gray-800 dark:text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* Shorts Carousel */}
                <div
                  ref={shortsContainerRef}
                  className="flex gap-3 overflow-x-auto scroll-smooth pb-2 px-1"
                  style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                >
                  {shortsVideos.map((video, idx) => (
                    <div key={`short-${video.id}-${idx}`} className="flex-none w-[150px] sm:w-[170px]">
                      <ShortCard video={video} onClick={() => (onShortSelect || onVideoSelect)(video.id)} />
                    </div>
                  ))}
                  {/* Loading indicator at end */}
                  {loadingShortsMore && (
                    <div className="flex-none w-[150px] sm:w-[170px] flex items-center justify-center">
                      <div className="text-center">
                        <div className="w-8 h-8 border-3 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* For You (interest based) - Home Only (long videos) */}
            {initialView === 'home' && interestsKey.length > 0 && (
              <div className="mb-8">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">✨</span>
                    <h2 className="text-xl font-bold text-gray-900 dark:text-white">For you</h2>
                    {forYouLoading && (
                      <div className="ml-2 flex items-center gap-2 text-gray-500 text-xs">
                        <div className="w-3 h-3 border-2 border-purple-500 border-t-transparent rounded-full animate-spin"></div>
                        Loading...
                      </div>
                    )}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    Based on: {normalizedInterests.slice(0, 3).join(', ')}
                  </div>
                </div>

                {forYouVideos.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-6">
                    {forYouVideos.map((video, idx) => (
                      <VideoCard key={`foryou-${video.id}-${idx}`} video={video} onClick={() => onVideoSelect(video.id)} />
                    ))}
                  </div>
                ) : (
                  <div className="text-sm text-gray-500 dark:text-gray-400">No videos found for your interests yet.</div>
                )}
              </div>
            )}

            {/* Trending Videos Section */}
            {trendingVideos.length > 0 && (
              <div>
                {initialView === 'home' && (
                  <div className="flex items-center gap-2 mb-4">
                    <span className="text-xl">🔥</span>
                    <h2 className="text-xl font-bold text-gray-900 dark:text-white">Trending</h2>
                  </div>
                )}
                
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-6">
                  {trendingVideos.map((video, idx) => (
                    <VideoCard key={`trending-${video.id}-${idx}`} video={video} onClick={() => onVideoSelect(video.id)} />
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* Load More Trigger */}
        <div ref={loadMoreRef} className="h-20 flex items-center justify-center mt-6">
          {(loadingMore || loadingMoreForYou || loadingShortsMore || loadingMoreSearch) && (
            <div className="flex items-center gap-3 bg-gradient-to-r from-blue-50 to-cyan-50 dark:from-gray-800 dark:to-gray-800 px-6 py-3 rounded-full shadow-lg">
              <div className="relative w-5 h-5">
                <div className="absolute inset-0 rounded-full border-2 border-blue-200 dark:border-blue-900"></div>
                <div className="absolute inset-0 rounded-full border-2 border-blue-600 border-t-transparent animate-spin"></div>
              </div>
              <span className="text-gray-700 dark:text-gray-300 text-sm font-medium">Loading more videos...</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Short Card Component - Premium VIP Style
function ShortCard({ video, onClick }: { video: Video; onClick: () => void }) {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div 
      onClick={onClick} 
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="cursor-pointer group"
    >
      <div className="relative aspect-[9/16] bg-gradient-to-br from-gray-800 to-gray-900 rounded-2xl overflow-hidden shadow-lg transition-all duration-300 group-hover:shadow-2xl group-hover:shadow-blue-500/20 group-hover:scale-[1.02]">
        {/* Thumbnail */}
        <img
          src={video.thumbnail || `https://img.youtube.com/vi/${video.id}/hqdefault.jpg`}
          alt={video.title}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
          referrerPolicy="no-referrer"
          loading="lazy"
        />
        
        {/* Gradient Overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent opacity-80 group-hover:opacity-90 transition-opacity"></div>

        {/* Animated Play Button */}
        <div className={`absolute inset-0 flex items-center justify-center transition-all duration-300 ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
          {/* Ripple Effect */}
          <div className="absolute w-20 h-20 bg-white/20 rounded-full animate-ping"></div>
          <div className="absolute w-16 h-16 bg-white/30 rounded-full animate-pulse"></div>
          
          {/* Play Button */}
          <div className={`relative w-16 h-16 bg-white rounded-full flex items-center justify-center shadow-2xl transition-all duration-300 ${isHovered ? 'scale-100' : 'scale-75'}`}>
            <div className="absolute inset-0 bg-gradient-to-br from-red-500 to-pink-600 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"></div>
            <svg className={`relative w-7 h-7 ml-1 transition-all duration-300 ${isHovered ? 'text-white scale-110' : 'text-red-600'}`} fill="currentColor" viewBox="0 0 20 20">
              <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
            </svg>
          </div>
        </div>

        {/* Shorts Badge */}
        <div className="absolute top-2.5 left-2.5">
          <div className="bg-gradient-to-r from-red-500 to-pink-600 text-white text-[9px] font-bold px-2 py-1 rounded-full shadow-lg flex items-center gap-1">
            <svg className="w-2.5 h-2.5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M17.77 10.32l-1.2-.5L18 9.06c1.84-.96 2.53-3.23 1.56-5.06s-3.24-2.53-5.07-1.56L12 3.66l-2.49-1.22C7.68 1.48 5.41 2.17 4.44 4s-.28 4.1 1.56 5.06l1.43.76-1.2.5a4 4 0 00-2.23 5.2l.62 1.5a4 4 0 005.21 2.23L12 18l2.17 1.25a4 4 0 005.21-2.23l.62-1.5a4 4 0 00-2.23-5.2z" />
            </svg>
            SHORTS
          </div>
        </div>

        {/* Video Info */}
        <div className="absolute bottom-0 left-0 right-0 p-3">
          <p className="text-white text-xs font-semibold line-clamp-2 leading-tight drop-shadow-lg">{video.title}</p>
          <div className="flex items-center gap-2 mt-2">
            {/* Channel Avatar */}
            <div className="w-6 h-6 rounded-full overflow-hidden flex-shrink-0 bg-gray-700">
              {video.channelThumbnail ? (
                <img 
                  src={video.channelThumbnail} 
                  alt={video.channel} 
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                  loading="lazy"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-red-500 to-red-600 flex items-center justify-center">
                  <span className="text-white text-[9px] font-bold">{video.channel?.charAt(0)?.toUpperCase() || 'Y'}</span>
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white text-[10px] font-medium truncate">{video.channel}</p>
              <p className="text-white/60 text-[9px]">{video.views} views</p>
            </div>
          </div>
        </div>

        {/* Shine Effect */}
        <div className={`absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent transition-transform duration-700 ${isHovered ? 'translate-x-full' : '-translate-x-full'}`}></div>
      </div>
    </div>
  );
}

// Video Card Component - Premium VIP Style
function VideoCard({ video, onClick }: { video: Video; onClick: () => void }) {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div 
      onClick={onClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="cursor-pointer group"
    >
      {/* Thumbnail */}
      <div className="relative rounded-xl overflow-hidden bg-gradient-to-br from-gray-200 to-gray-300 dark:from-gray-800 dark:to-gray-900 aspect-video mb-3 shadow-md group-hover:shadow-xl group-hover:shadow-blue-500/10 transition-all duration-300">
        <img
          src={video.thumbnail || `https://img.youtube.com/vi/${video.id}/hqdefault.jpg`}
          alt={video.title}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          referrerPolicy="no-referrer"
          loading="lazy"
        />
        
        {/* Duration Badge */}
        {video.duration && (
          <span className="absolute bottom-2 right-2 bg-black/90 text-white text-[11px] px-2 py-0.5 rounded font-semibold backdrop-blur-sm">
            {video.duration}
          </span>
        )}

        {/* Hover Overlay */}
        <div className={`absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent transition-opacity duration-300 ${isHovered ? 'opacity-100' : 'opacity-0'}`}></div>

        {/* Animated Play Button */}
        <div className={`absolute inset-0 flex items-center justify-center transition-all duration-300 ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
          {/* Ripple */}
          <div className="absolute w-16 h-16 bg-blue-500/30 rounded-full animate-ping"></div>
          
          {/* Play Button */}
          <div className={`relative w-14 h-14 bg-gradient-to-br from-blue-600 to-cyan-600 rounded-full flex items-center justify-center shadow-2xl shadow-blue-500/50 transition-all duration-300 ${isHovered ? 'scale-100' : 'scale-50'}`}>
            <svg className="w-6 h-6 text-white ml-1" fill="currentColor" viewBox="0 0 20 20">
              <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
            </svg>
          </div>
        </div>

        {/* Extract Vocals Badge */}
        <div className={`absolute top-2 left-2 transition-all duration-300 ${isHovered ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2'}`}>
          <div className="bg-gradient-to-r from-blue-600 to-cyan-600 text-white text-[10px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1.5 shadow-lg">
            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
              <path d="M18 3a1 1 0 00-1.196-.98l-10 2A1 1 0 006 5v9.114A4.369 4.369 0 005 14c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V7.82l8-1.6v5.894A4.37 4.37 0 0015 12c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V3z" />
            </svg>
            Extract Vocals
          </div>
        </div>

        {/* Watch Now Badge */}
        <div className={`absolute bottom-2 left-2 transition-all duration-300 ${isHovered ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'}`}>
          <div className="bg-white/90 dark:bg-black/80 text-gray-900 dark:text-white text-[10px] font-bold px-2.5 py-1 rounded-full shadow-lg backdrop-blur-sm">
            ▶ Watch Now
          </div>
        </div>

        {/* Shine Effect */}
        <div className={`absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 ${isHovered ? 'translate-x-full' : '-translate-x-full'}`}></div>
      </div>

      {/* Video Info */}
      <div className="flex gap-3">
        {/* Channel Avatar */}
        <div className="w-9 h-9 rounded-full overflow-hidden flex-shrink-0 transition-transform duration-300 group-hover:scale-105 bg-gray-200 dark:bg-gray-700">
          {video.channelThumbnail ? (
            <img 
              src={video.channelThumbnail} 
              alt={video.channel} 
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-red-500 to-red-600 flex items-center justify-center">
              <span className="text-white font-bold text-sm">{video.channel?.charAt(0)?.toUpperCase() || 'Y'}</span>
            </div>
          )}
        </div>
        
        <div className="flex-1 min-w-0">
          <h3 className="text-gray-900 dark:text-white text-sm font-semibold line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors leading-tight">
            {video.title}
          </h3>
          <p className="text-gray-600 dark:text-gray-400 text-xs mt-1 truncate font-medium">
            {video.channel}
          </p>
          <p className="text-gray-400 dark:text-gray-500 text-xs flex items-center gap-1.5 mt-0.5">
            <span>{video.views} views</span>
            <span className="w-1 h-1 rounded-full bg-gray-400"></span>
            <span>Trending</span>
          </p>
        </div>
      </div>
    </div>
  );
}

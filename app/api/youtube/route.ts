import { NextResponse } from 'next/server';

// Backend API URL (Python server with yt-dlp)
const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

// YouTube Data API key
const YT_API_KEY = process.env.YOUTUBE_API_KEY || '';

// Track if quota is exceeded — skip API calls until reset
let quotaExceeded = false;
let quotaExceededAt = 0;
const QUOTA_RESET_MS = 60 * 60 * 1000; // Retry API after 1 hour

// Different search terms for variety - SHORTS
const SHORTS_SEARCH_TERMS = [
    '#shorts music', '#shorts viral', '#shorts trending', '#shorts dance',
    '#shorts funny', '#shorts comedy', '#shorts satisfying', '#shorts amazing',
    '#shorts wow', '#shorts fyp', '#shorts gaming', '#shorts food',
    '#shorts travel', '#shorts fitness', '#shorts beauty', '#shorts fashion',
    '#shorts art', '#shorts diy', '#shorts pets', '#shorts animals',
    '#shorts sports', '#shorts cars', '#shorts tech', '#shorts asmr',
    '#shorts life', 'shorts viral 2024', 'trending shorts', 'music shorts',
    'dance shorts viral', 'funny shorts compilation', 'amazing shorts today',
    'best shorts this week', 'new shorts trending',
];

// Different search terms for variety - TRENDING
const TRENDING_SEARCH_TERMS = [
    'trending music video', 'new music 2024', 'viral video today',
    'popular songs', 'top music videos', 'hit songs', 'trending songs',
    'new releases music', 'best music videos', 'latest hits', 'trending now',
    'viral videos this week', 'most viewed today', 'popular videos',
    'entertainment videos', 'comedy videos trending', 'gaming highlights',
    'sports highlights today', 'news today', 'tech reviews new',
    'movie trailers new', 'music video premiere', 'live performance',
    'concert highlights', 'interview celebrity', 'behind the scenes',
    'documentary trending', 'educational videos', 'how to trending',
    'tutorial popular',
];

// Different regions for variety
const REGIONS = ['US', 'GB', 'CA', 'AU', 'IN', 'DE', 'FR', 'JP', 'KR', 'BR', 'MX', 'IT', 'ES', 'NL', 'PL', 'SE', 'NO', 'DK', 'FI'];

// Track used search terms to avoid repetition
let usedShortsTerms: string[] = [];
let usedTrendingTerms: string[] = [];

function getUniqueRandom<T>(array: T[], usedArray: T[]): T {
    const available = array.filter(item => !usedArray.includes(item));
    if (available.length === 0) {
        usedArray.length = 0;
        return array[Math.floor(Math.random() * array.length)];
    }
    const selected = available[Math.floor(Math.random() * available.length)];
    usedArray.push(selected);
    if (usedArray.length > 5) usedArray.shift();
    return selected;
}

function shuffleArray<T>(array: T[]): T[] {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

function ensureThumbnail(video: any): any {
    if (!video.thumbnail || video.thumbnail === '') {
        video.thumbnail = `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`;
    }
    return video;
}

// ============================================
// YouTube Data API v3 helpers
// ============================================

function isApiAvailable(): boolean {
    if (!YT_API_KEY) return false;
    if (quotaExceeded && Date.now() - quotaExceededAt < QUOTA_RESET_MS) return false;
    // Reset quota flag after timeout
    if (quotaExceeded && Date.now() - quotaExceededAt >= QUOTA_RESET_MS) {
        quotaExceeded = false;
    }
    return true;
}

function markQuotaExceeded() {
    quotaExceeded = true;
    quotaExceededAt = Date.now();
    console.log('[YT-API] Quota exceeded — falling back to yt-dlp scraping for 1 hour');
}

function formatDuration(isoDuration: string): string {
    if (!isoDuration) return '';
    const match = isoDuration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    if (!match) return '';
    const h = parseInt(match[1] || '0');
    const m = parseInt(match[2] || '0');
    const s = parseInt(match[3] || '0');
    if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatViews(count: string | number | undefined): string {
    if (!count) return '';
    const n = typeof count === 'string' ? parseInt(count) : count;
    if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B views`;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M views`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K views`;
    return `${n} views`;
}

interface YTApiVideo {
    id: string;
    title: string;
    description: string;
    thumbnail: string;
    channel: string;
    channelId: string;
    channelThumbnail: string | null;
    publishedAt: string;
    views: string;
    duration: string;
    liveBroadcastContent: string;
    categoryId: string | null;
    category: string;
}

async function ytApiSearch(query: string, maxResults: number): Promise<YTApiVideo[] | null> {
    if (!isApiAvailable()) return null;

    try {
        // Step 1: Search
        const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(query)}&type=video&maxResults=${maxResults}&key=${YT_API_KEY}`;
        const searchRes = await fetch(searchUrl, { cache: 'no-store' });

        if (searchRes.status === 403) {
            markQuotaExceeded();
            return null;
        }
        if (!searchRes.ok) return null;

        const searchData = await searchRes.json();
        if (searchData.error?.errors?.[0]?.reason === 'quotaExceeded') {
            markQuotaExceeded();
            return null;
        }

        const ids = (searchData.items || []).map((item: any) => item.id?.videoId).filter(Boolean);
        if (ids.length === 0) return [];

        // Step 2: Get video details (duration, views)
        const detailsUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&id=${ids.join(',')}&key=${YT_API_KEY}`;
        const detailsRes = await fetch(detailsUrl, { cache: 'no-store' });

        if (detailsRes.status === 403) {
            markQuotaExceeded();
            return null;
        }
        if (!detailsRes.ok) return null;

        const detailsData = await detailsRes.json();

        const videos: YTApiVideo[] = (detailsData.items || []).map((item: any) => ({
            id: item.id,
            title: item.snippet?.title || '',
            description: item.snippet?.description || '',
            thumbnail: item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
            channel: item.snippet?.channelTitle || '',
            channelId: item.snippet?.channelId || '',
            channelThumbnail: null,
            publishedAt: item.snippet?.publishedAt || '',
            views: formatViews(item.statistics?.viewCount),
            duration: formatDuration(item.contentDetails?.duration || ''),
            liveBroadcastContent: item.snippet?.liveBroadcastContent || 'none',
            categoryId: item.snippet?.categoryId || null,
            category: 'Video',
        }));

        console.log(`[YT-API] Search "${query}" returned ${videos.length} videos`);
        return videos;
    } catch (e) {
        console.error('[YT-API] Search error:', e);
        return null;
    }
}

async function ytApiTrending(regionCode: string, maxResults: number): Promise<YTApiVideo[] | null> {
    if (!isApiAvailable()) return null;

    try {
        const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&chart=mostPopular&regionCode=${regionCode}&maxResults=${maxResults}&key=${YT_API_KEY}`;
        const res = await fetch(url, { cache: 'no-store' });

        if (res.status === 403) {
            markQuotaExceeded();
            return null;
        }
        if (!res.ok) return null;

        const data = await res.json();
        if (data.error?.errors?.[0]?.reason === 'quotaExceeded') {
            markQuotaExceeded();
            return null;
        }

        const videos: YTApiVideo[] = (data.items || []).map((item: any) => ({
            id: item.id,
            title: item.snippet?.title || '',
            description: item.snippet?.description || '',
            thumbnail: item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
            channel: item.snippet?.channelTitle || '',
            channelId: item.snippet?.channelId || '',
            channelThumbnail: null,
            publishedAt: item.snippet?.publishedAt || '',
            views: formatViews(item.statistics?.viewCount),
            duration: formatDuration(item.contentDetails?.duration || ''),
            liveBroadcastContent: item.snippet?.liveBroadcastContent || 'none',
            categoryId: item.snippet?.categoryId || null,
            category: 'Video',
        }));

        console.log(`[YT-API] Trending ${regionCode} returned ${videos.length} videos`);
        return videos;
    } catch (e) {
        console.error('[YT-API] Trending error:', e);
        return null;
    }
}

// ============================================
// yt-dlp scraping fallback helpers
// ============================================

async function ytdlpSearch(query: string, maxResults: number): Promise<any[]> {
    const res = await fetch(
        `${API_BASE}/youtube/search?q=${encodeURIComponent(query)}&max_results=${maxResults}`,
        { cache: 'no-store' }
    );
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    return (data.items || []).map(ensureThumbnail);
}

async function ytdlpTrending(region: string, maxResults: number): Promise<any[]> {
    const res = await fetch(
        `${API_BASE}/youtube/trending?region=${region}&max_results=${maxResults}`,
        { cache: 'no-store' }
    );
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    return (data.items || []).map(ensureThumbnail);
}

// ============================================
// Main route handler
// ============================================

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get('q');
    const type = searchParams.get('type') || 'trending';
    const maxResults = parseInt(searchParams.get('maxResults') || '24');
    const useApi = isApiAvailable();

    try {
        let videos: any[] = [];
        let nextPageToken: string | null = `next_${Date.now()}`;

        if (type === 'search' && query) {
            // Try YouTube API first, fall back to yt-dlp
            if (useApi) {
                const apiResult = await ytApiSearch(query, maxResults);
                if (apiResult !== null) {
                    videos = apiResult.map(ensureThumbnail);
                }
            }
            if (videos.length === 0) {
                console.log(`[FALLBACK] Using yt-dlp for search: "${query}"`);
                videos = await ytdlpSearch(query, maxResults);
            }

        } else if (type === 'shorts') {
            const randomShortsQuery = getUniqueRandom(SHORTS_SEARCH_TERMS, usedShortsTerms);
            const fetchCount = maxResults * 3;

            if (useApi) {
                const apiResult = await ytApiSearch(randomShortsQuery, fetchCount);
                if (apiResult !== null) {
                    videos = apiResult
                        .map(ensureThumbnail)
                        .filter((v: any) => {
                            if (!v.duration) return true;
                            const parts = v.duration.split(':').map(Number);
                            const totalSeconds = parts.length === 2
                                ? parts[0] * 60 + parts[1]
                                : parts.length === 3
                                    ? parts[0] * 3600 + parts[1] * 60 + parts[2]
                                    : 0;
                            return totalSeconds > 0 && totalSeconds <= 60;
                        })
                        .slice(0, maxResults);
                }
            }
            if (videos.length === 0) {
                console.log(`[FALLBACK] Using yt-dlp for shorts: "${randomShortsQuery}"`);
                const allItems = await ytdlpSearch(randomShortsQuery, fetchCount);
                videos = allItems
                    .filter((v: any) => {
                        if (!v.duration) return true;
                        const parts = v.duration.split(':').map(Number);
                        const totalSeconds = parts.length === 2
                            ? parts[0] * 60 + parts[1]
                            : parts.length === 3
                                ? parts[0] * 3600 + parts[1] * 60 + parts[2]
                                : 0;
                        return totalSeconds > 0 && totalSeconds <= 60;
                    })
                    .slice(0, maxResults);
            }

        } else {
            // Trending
            const randomRegion = REGIONS[Math.floor(Math.random() * REGIONS.length)];

            if (useApi) {
                const apiResult = await ytApiTrending(randomRegion, maxResults);
                if (apiResult !== null) {
                    videos = apiResult.map(ensureThumbnail);
                }
            }
            if (videos.length === 0) {
                console.log(`[FALLBACK] Using yt-dlp for trending (${randomRegion})`);
                videos = await ytdlpTrending(randomRegion, maxResults);

                // Supplement if too few results
                if (videos.length < maxResults / 2) {
                    const randomTrendingQuery = getUniqueRandom(TRENDING_SEARCH_TERMS, usedTrendingTerms);
                    let extra: any[];
                    if (useApi) {
                        const apiExtra = await ytApiSearch(randomTrendingQuery, maxResults);
                        extra = apiExtra !== null ? apiExtra.map(ensureThumbnail) : await ytdlpSearch(randomTrendingQuery, maxResults);
                    } else {
                        extra = await ytdlpSearch(randomTrendingQuery, maxResults);
                    }
                    const existingIds = new Set(videos.map((v: any) => v.id));
                    for (const v of extra) {
                        if (!existingIds.has(v.id)) {
                            videos.push(v);
                            existingIds.add(v.id);
                        }
                    }
                }
            }

            nextPageToken = `next_${Date.now()}`;
        }

        videos = shuffleArray(videos);

        return NextResponse.json({
            items: videos,
            nextPageToken: videos.length > 0 ? nextPageToken : null,
            totalResults: videos.length,
        });

    } catch (error) {
        console.error('YouTube API error:', error);
        return NextResponse.json({
            items: [],
            nextPageToken: null,
            error: error instanceof Error ? error.message : 'Failed to fetch videos'
        }, { status: 500 });
    }
}

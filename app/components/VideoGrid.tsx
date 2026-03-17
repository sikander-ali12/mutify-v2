'use client';

import VideoCard from './VideoCard';

interface Video {
  id: string;
  title: string;
  channel: string;
  views: string;
  time: string;
  thumbnail?: string;
  channelThumbnail?: string | null;
}

interface VideoGridProps {
  videos: Video[];
  onVideoClick: (videoId: string) => void;
}

export default function VideoGrid({ videos, onVideoClick }: VideoGridProps) {
  // Separate quick test videos from others
  const quickVideos = videos.filter(v => v.title.includes('⚡'));
  const regularVideos = videos.filter(v => !v.title.includes('⚡'));

  return (
    <div className="p-4 md:p-6">
      {quickVideos.length > 0 && (
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-4">
            <div className="bg-gradient-to-r from-purple-600 to-blue-600 text-white px-4 py-2 rounded-full font-semibold text-sm flex items-center gap-2">
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.38z" clipRule="evenodd" />
              </svg>
              Quick Test - Fast Processing (10-15 sec)
            </div>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
            ⚡ Videos start playing in ~10 seconds! Processing continues in the background while you watch.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {quickVideos.map((video) => (
              <VideoCard
                key={video.id}
                videoId={video.id}
                title={video.title}
                channel={video.channel}
                views={video.views}
                time={video.time}
                thumbnail={video.thumbnail}
                channelThumbnail={video.channelThumbnail}
                onClick={() => onVideoClick(video.id)}
              />
            ))}
          </div>
        </div>
      )}

      {regularVideos.length > 0 && (
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">
            Popular Videos
          </h2>
          <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
            ⏱️ Full songs take 1-3 minutes to process depending on length.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {regularVideos.map((video) => (
              <VideoCard
                key={video.id}
                videoId={video.id}
                title={video.title}
                channel={video.channel}
                views={video.views}
                time={video.time}
                thumbnail={video.thumbnail}
                channelThumbnail={video.channelThumbnail}
                onClick={() => onVideoClick(video.id)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

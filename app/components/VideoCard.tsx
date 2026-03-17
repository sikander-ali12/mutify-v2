'use client';

interface VideoCardProps {
  videoId: string;
  title: string;
  channel: string;
  views: string;
  time: string;
  thumbnail?: string;
  channelThumbnail?: string | null;
  onClick: () => void;
}

export default function VideoCard({
  videoId,
  title,
  channel,
  views,
  time,
  thumbnail,
  channelThumbnail,
  onClick,
}: VideoCardProps) {
  return (
    <div
      className="cursor-pointer group"
      onClick={onClick}
    >
      <div className="relative w-full pb-[56.25%] bg-gray-200 dark:bg-gray-800 rounded-lg overflow-hidden mb-2">
        <img
          src={thumbnail || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`}
          alt={title}
          className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            if (!target.src.includes('mqdefault')) {
              target.src = `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`;
            } else if (!target.src.includes('sddefault')) {
              target.src = `https://img.youtube.com/vi/${videoId}/sddefault.jpg`;
            } else {
              target.src = `https://img.youtube.com/vi/${videoId}/default.jpg`;
            }
          }}
        />
        <div className="absolute bottom-2 right-2 bg-black bg-opacity-80 text-white text-xs px-1.5 py-0.5 rounded">
          {time}
        </div>
      </div>
      <div className="flex gap-3">
        <div className="w-9 h-9 rounded-full overflow-hidden flex-shrink-0 bg-gray-300 dark:bg-gray-700">
          {channelThumbnail ? (
            <img src={channelThumbnail} alt={channel} className="w-full h-full object-cover" referrerPolicy="no-referrer" loading="lazy" />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-red-500 to-red-600 flex items-center justify-center">
              <span className="text-white font-bold text-sm">{channel?.charAt(0)?.toUpperCase() || 'Y'}</span>
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-medium text-gray-900 dark:text-white line-clamp-2 mb-1 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
            {title}
          </h3>
          <p className="text-xs text-gray-600 dark:text-gray-400">{channel}</p>
          <p className="text-xs text-gray-600 dark:text-gray-400">{views} views</p>
        </div>
      </div>
    </div>
  );
}


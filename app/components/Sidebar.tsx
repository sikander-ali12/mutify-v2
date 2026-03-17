'use client';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  onHomeClick?: () => void;
  onNavigate?: (view: 'home' | 'trending' | 'shorts') => void;
  currentView?: 'home' | 'trending' | 'shorts';
  minimal?: boolean;
}

export default function Sidebar({ isOpen, onClose, onHomeClick, onNavigate, currentView = 'home', minimal = false }: SidebarProps) {
  const mainMenuItems = minimal
    ? [{ icon: 'home', label: 'Home', view: 'home' as const, gradient: 'from-purple-500 to-pink-500' }]
    : [
        { icon: 'home', label: 'Home', view: 'home' as const, gradient: 'from-purple-500 to-pink-500' },
        { icon: 'shorts', label: 'Shorts', view: 'shorts' as const, gradient: 'from-red-500 to-pink-500' },
        { icon: 'trending', label: 'Trending', view: 'trending' as const, gradient: 'from-orange-500 to-red-500' },
      ];

  const libraryItems = [
    { icon: 'history', label: 'History' },
    { icon: 'clock', label: 'Watch Later' },
    { icon: 'like', label: 'Liked Videos' },
    { icon: 'download', label: 'Downloads' },
  ];

  const handleMenuClick = (view: 'home' | 'trending' | 'shorts') => {
    if (view === 'home' && onHomeClick) {
      onHomeClick();
    } else if (onNavigate) {
      onNavigate(view);
    }
    onClose();
  };

  const Icon = ({ name }: { name: string }) => {
    const icons: { [key: string]: React.ReactNode } = {
      home: (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
          <path d="M10.707 2.293a1 1 0 00-1.414 0l-7 7a1 1 0 001.414 1.414L4 10.414V17a1 1 0 001 1h2a1 1 0 001-1v-2a1 1 0 011-1h2a1 1 0 011 1v2a1 1 0 001 1h2a1 1 0 001-1v-6.586l.293.293a1 1 0 001.414-1.414l-7-7z" />
        </svg>
      ),
      trending: (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M12.395 2.553a1 1 0 00-1.45-.385c-.345.23-.614.558-.822.88-.214.33-.403.713-.57 1.116-.334.804-.614 1.768-.84 2.734a31.365 31.365 0 00-.613 3.58 2.64 2.64 0 01-.945-1.067c-.328-.68-.398-1.534-.398-2.654A1 1 0 005.05 6.05 6.981 6.981 0 003 11a7 7 0 1011.95-4.95c-.592-.591-.98-.985-1.348-1.467-.363-.476-.724-1.063-1.207-2.03zM12.12 15.12A3 3 0 017 13s.879.5 2.5.5c0-1 .5-4 1.25-4.5.5 1 .786 1.293 1.371 1.879A2.99 2.99 0 0113 13a2.99 2.99 0 01-.879 2.121z" clipRule="evenodd" />
        </svg>
      ),
      shorts: (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
          <path d="M17.77 10.32l-1.2-.5L18 9.06c1.84-.96 2.53-3.23 1.56-5.06s-3.24-2.53-5.07-1.56L12 3.66l-2.49-1.22C7.68 1.48 5.41 2.17 4.44 4s-.28 4.1 1.56 5.06l1.43.76-1.2.5a4 4 0 00-2.23 5.2l.62 1.5a4 4 0 005.21 2.23L12 18l2.17 1.25a4 4 0 005.21-2.23l.62-1.5a4 4 0 00-2.23-5.2z" />
        </svg>
      ),
      history: (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clipRule="evenodd" />
        </svg>
      ),
      clock: (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
          <path d="M10 2a8 8 0 100 16 8 8 0 000-16zm0 14a6 6 0 110-12 6 6 0 010 12zm1-6.586V6a1 1 0 10-2 0v4a1 1 0 00.293.707l2 2a1 1 0 001.414-1.414L11 9.414z" />
        </svg>
      ),
      like: (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M3.172 5.172a4 4 0 015.656 0L10 6.343l1.172-1.171a4 4 0 115.656 5.656L10 17.657l-6.828-6.829a4 4 0 010-5.656z" clipRule="evenodd" />
        </svg>
      ),
      download: (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clipRule="evenodd" />
        </svg>
      ),
    };
    return icons[name] || icons.home;
  };

  return (
    <>
      {/* Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed left-0 top-0 h-full bg-white dark:bg-[#0f0f0f] w-72 z-50 transform transition-all duration-300 ease-out ${isOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
          } md:translate-x-0 md:top-16 md:h-[calc(100vh-4rem)] border-r border-gray-200 dark:border-gray-800 overflow-y-auto`}
      >
        {/* Mobile Header */}
        <div className="md:hidden flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-br from-purple-600 to-pink-600 rounded-xl flex items-center justify-center">
              <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 20 20">
                <path d="M18 3a1 1 0 00-1.196-.98l-10 2A1 1 0 006 5v9.114A4.369 4.369 0 005 14c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V7.82l8-1.6v5.894A4.37 4.37 0 0015 12c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V3z" />
              </svg>
            </div>
            <span className="text-xl font-bold bg-gradient-to-r from-purple-600 to-pink-600 bg-clip-text text-transparent">Mutify</span>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-colors">
            <svg className="w-6 h-6 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Main Menu */}
        <nav className="p-3">
          <p className="px-3 mb-2 text-xs font-semibold text-gray-400 uppercase tracking-wider">Menu</p>
          <div className="space-y-1">
            {mainMenuItems.map((item, index) => {
              const isActive = currentView === item.view;
              return (
                <button
                  key={index}
                  onClick={() => handleMenuClick(item.view)}
                  className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl transition-all duration-200 group active:scale-95 ${isActive
                    ? 'bg-gradient-to-r from-purple-500/10 to-pink-500/10 text-purple-600 dark:text-purple-400'
                    : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'
                    }`}
                >
                  <div className={`p-2 rounded-lg bg-gradient-to-r ${item.gradient} ${isActive ? 'shadow-lg' : 'opacity-70 group-hover:opacity-100'} transition-all`}>
                    <div className="text-white">
                      <Icon name={item.icon} />
                    </div>
                  </div>
                  <span className="font-medium">{item.label}</span>
                  {isActive && (
                    <div className="ml-auto w-2 h-2 bg-purple-500 rounded-full animate-pulse"></div>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Divider */}
        <div className="mx-4 border-t border-gray-200 dark:border-gray-800"></div>

        {/* Library */}
        {/* <nav className="p-3">
          <p className="px-3 mb-2 text-xs font-semibold text-gray-400 uppercase tracking-wider">Library</p>
          <div className="space-y-1">
            {libraryItems.map((item, index) => (
              <button
                key={index}
                className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-all duration-200 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white active:scale-95"
              >
                <Icon name={item.icon} />
                <span className="text-sm">{item.label}</span>
              </button>
            ))}
          </div>
        </nav> */}

        {/* Pro Card (hidden in minimal mode) */}
        {!minimal && (
          <div className="m-4 p-4 bg-gradient-to-br from-purple-600 to-pink-600 rounded-2xl text-white">
            <div className="flex items-center gap-2 mb-2">
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
              </svg>
              <span className="font-bold">Mutify Pro</span>
            </div>
            <p className="text-sm text-white/80 mb-3">Unlimited vocal extraction</p>
            <button className="w-full py-2 bg-white text-purple-600 font-semibold rounded-xl hover:bg-gray-100 transition-colors active:scale-95">
              Upgrade Now
            </button>
          </div>
        )}
      </aside>
    </>
  );
}

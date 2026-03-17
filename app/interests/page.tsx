'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../auth/AuthProvider';

const INTERESTS = [
  'Music',
  'Gaming',
  'Sports',
  'Comedy',
  'Education',
  'Science & Tech',
  'News',
  'Movies',
  'Anime',
  'Fitness',
  'Cooking',
  'Travel',
  'Cars',
  'Fashion',
  'Beauty',
  'Art',
  'DIY',
  'Pets',
  'Business',
  'Podcasts',
];

export default function InterestsPage() {
  const router = useRouter();
  const { user, isGuest, isLoading, interests, saveInterests, logout } = useAuth();
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selectedSet = useMemo(() => new Set(selected.map((s) => s.toLowerCase())), [selected]);

  useEffect(() => {
    if (isLoading) return;
    if (!user && !isGuest) {
      router.push('/login');
      return;
    }
    // Pre-fill if user already has interests
    if (Array.isArray(interests) && interests.length > 0) {
      setSelected(interests.slice(0, 20));
    }
  }, [interests, isGuest, isLoading, router, user]);

  useEffect(() => {
    if (isLoading) return;
    if ((user || isGuest) && Array.isArray(interests) && interests.length > 0) {
      // already completed
      router.push('/');
    }
  }, [interests, isGuest, isLoading, router, user]);

  const toggle = (name: string) => {
    setError('');
    setSelected((prev) => {
      const key = name.toLowerCase();
      const has = prev.some((p) => p.toLowerCase() === key);
      if (has) return prev.filter((p) => p.toLowerCase() !== key);
      if (prev.length >= 20) return prev; // max 20
      return [...prev, name];
    });
  };

  const onContinue = async () => {
    console.log('🚀 [InterestsPage] Continue button clicked');
    console.log('📝 [InterestsPage] Selected interests:', selected);
    
    setError('');
    if (selected.length === 0) {
      console.warn('⚠️ [InterestsPage] No interests selected');
      setError('Select at least 1 interest.');
      return;
    }
    
    console.log('⏳ [InterestsPage] Starting save process...');
    setSaving(true);
    
    const startTime = Date.now();
    
    try {
      console.log('📤 [InterestsPage] Calling saveInterests to Firestore...');
      await saveInterests(selected);
      
      const saveTime = Date.now() - startTime;
      console.log(`✅ [InterestsPage] Interests saved to Firestore in ${saveTime}ms`);
      console.log(`💾 [InterestsPage] Interests stored under user ID: ${user?.uid || 'guest'}`);
      
      console.log('🔄 [InterestsPage] Redirecting to home (web app)...');
      router.push('/');
      
      const totalTime = Date.now() - startTime;
      console.log(`✅ [InterestsPage] Complete flow: signup → interests → web app (${totalTime}ms)`);
    } catch (e) {
      const errorTime = Date.now() - startTime;
      console.error(`❌ [InterestsPage] Error after ${errorTime}ms:`, e);
      setError(e instanceof Error ? e.message : 'Failed to save interests');
    } finally {
      setSaving(false);
      console.log('🏁 [InterestsPage] Saving state reset');
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#1e293b] via-[#0f172a] to-[#020617] text-white">
        <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1e293b] via-[#0f172a] to-[#020617] text-white px-4 py-10">
      <div className="max-w-3xl mx-auto">
        <div className="flex flex-col items-center gap-4 mb-8">
          <img src="/mutify-logo.png" alt="Mutify" className="w-48 h-auto" />
          <div className="text-center">
            <h1 className="text-2xl font-black">Pick your interests</h1>
            <p className="text-sm text-white/60">Required (select 1–20). We'll show videos based on this.</p>
          </div>
          <button
            onClick={logout}
            className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-sm font-semibold"
          >
            Logout
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {INTERESTS.map((it) => {
            const active = selectedSet.has(it.toLowerCase());
            return (
              <button
                key={it}
                onClick={() => toggle(it)}
                className={`text-left px-4 py-3 rounded-2xl border transition ${
                  active
                    ? 'bg-gradient-to-r from-blue-600/30 to-cyan-600/30 border-blue-500/50'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm">{it}</span>
                  {active && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-500/30">
                      Selected
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-sm text-white/60">
            Selected: <span className="text-white font-semibold">{selected.length}</span>/20
          </div>

          <button
            onClick={onContinue}
            disabled={saving}
            className="px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-cyan-600 font-semibold shadow-lg shadow-blue-500/25 disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Continue'}
          </button>
        </div>

        {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
      </div>
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';

export default function LoginPage() {
  const router = useRouter();
  const { login, user, continueAsGuest } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    console.log('🔐 [Login] Attempting login for:', email);
    try {
      await login(email, password);
      console.log('✅ [Login] Login successful, session saved to localStorage');
      console.log('🔄 [Login] Redirecting to home...');
      router.push('/');
    } catch (err) {
      console.error('❌ [Login] Login failed:', err);
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      console.log('✅ [Login] User already logged in, redirecting to home...');
      router.push('/');
    }
  }, [router, user]);

  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-gradient-to-br from-[#1e293b] via-[#0f172a] to-[#020617]">
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-blue-500/20 rounded-full blur-3xl" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-cyan-500/15 rounded-full blur-3xl" />
      </div>

      <div className="relative w-full max-w-md">
        <div className="bg-white/5 border border-white/10 backdrop-blur-xl rounded-3xl shadow-2xl p-6">
          <div className="flex items-center justify-center mb-6">
            <img src="/mutify-logo.png" alt="Mutify" className="w-40 h-auto" />
          </div>

          <div className="text-center mb-6">
            <h1 className="text-xl font-bold text-white">Welcome back</h1>
            <p className="text-xs text-white/60">Continue with login to use Mutify</p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-white/80 mb-1">Email</label>
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                autoComplete="email"
                required
                className="w-full px-4 py-3 rounded-2xl bg-white/10 border border-white/10 text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-blue-500/60"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-white/80 mb-1">Password</label>
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                autoComplete="current-password"
                required
                className="w-full px-4 py-3 rounded-2xl bg-white/10 border border-white/10 text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-blue-500/60"
                placeholder="••••••••"
              />
            </div>

            {error && <p className="text-sm text-red-300">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-cyan-600 text-white font-semibold shadow-lg shadow-blue-500/25 hover:opacity-95 active:scale-[0.99] disabled:opacity-60 transition"
            >
              {loading ? 'Signing in…' : 'Continue with Login'}
            </button>
          </form>

          <div className="mt-4 text-center">
            <button
              onClick={() => {
                continueAsGuest();
                router.push('/');
              }}
              className="text-sm text-white/70 hover:text-white underline underline-offset-4"
              type="button"
            >
              Skip for now (continue as guest)
            </button>
          </div>

          <div className="mt-5 text-center text-sm text-white/60">
            Don't have an account?{' '}
            <Link href="/signup" className="text-cyan-300 hover:text-cyan-200 font-semibold">
              Create one
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';

export function LoginButton({ nextPath }: { nextPath: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleGoogleLogin() {
    setLoading(true);
    setError('');
    try {
      const supabase = createClient();
      const safeNext = nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/';
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: { prompt: 'select_account' }
        }
      });
      if (oauthErr) {
        setError(oauthErr.message);
        setLoading(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memulai login Google.');
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={handleGoogleLogin}
        disabled={loading}
        className="btn-primary w-full text-base min-h-[48px]"
      >
        <svg width={20} height={20} viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#ffffff"
            d="M21.35 11.1H12v2.9h5.35c-.23 1.48-1.74 4.35-5.35 4.35-3.22 0-5.85-2.66-5.85-5.95s2.63-5.95 5.85-5.95c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.69 3.9 14.55 3 12 3 7.03 3 3 7.03 3 12s4.03 9 9 9c5.2 0 8.65-3.65 8.65-8.8 0-.59-.07-1.04-.15-1.1z"
          />
        </svg>
        <span>{loading ? 'Mengarahkan ke Google...' : 'Masuk dengan Akun Google'}</span>
      </button>

      {error ? (
        <div
          role="alert"
          className="p-3 rounded-[6px] text-sm font-medium bg-[var(--danger-bg)] text-[var(--danger-text)] border border-[var(--danger-text)]"
        >
          {error}
        </div>
      ) : null}
    </div>
  );
}

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { CopyIcon, LogoutIcon } from '@/components/Icons';

export function PendingApproval({ email }: { email: string }) {
  const router = useRouter();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const [signingOut, setSigningOut] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(email);
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 2000);
    } catch {
      setCopyState('error');
      window.setTimeout(() => setCopyState('idle'), 3000);
    }
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push('/login');
      router.refresh();
    } catch {
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center p-4 bg-[var(--canvas)]">
      <main
        className="w-full max-w-md card-ledger p-6 sm:p-8"
        style={{ borderTop: '4px solid var(--green)' }}
      >
        <img
          src="/assets/logo_ponpes.png"
          alt="Logo Ponpes Bina Indonesia Gemilang"
          width={64}
          height={64}
          className="w-16 h-16 object-contain mb-4"
        />
        <h1 className="page-title">Akses Akun Belum Tersedia</h1>
        <p className="mt-3 text-sm text-[var(--ink-muted)] leading-relaxed">
          Akun Google Anda mungkin sedang dinonaktifkan oleh Admin Ponpes BIG, atau koneksi ke
          server sedang mengalami gangguan sementara. Silakan muat ulang atau hubungi Admin pondok
          jika akun ini perlu diaktifkan kembali.
        </p>

        <div className="mt-4 p-3 rounded-[6px] bg-[var(--surface-subtle)] border border-[var(--border-soft)] flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-[var(--ink)] break-all">{email}</span>
          <button
            type="button"
            onClick={handleCopy}
            className="btn-secondary px-3 text-xs shrink-0"
          >
            <CopyIcon size={16} />
            <span>{copyState === 'copied' ? 'Disalin' : copyState === 'error' ? 'Gagal' : 'Salin'}</span>
          </button>
        </div>

        {copyState === 'error' ? (
          <p className="mt-2 text-xs text-[var(--danger-text)]">
            Tidak dapat menyalin otomatis. Silakan salin alamat email di atas secara manual.
          </p>
        ) : null}

        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          Jika Anda menggunakan akun Google lain, silakan keluar lalu masuk dengan akun yang aktif.
        </p>

        <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
          <button type="button" onClick={() => router.refresh()} className="btn-primary flex-1">
            Muat Ulang
          </button>
          <button
            type="button"
            disabled={signingOut}
            onClick={handleSignOut}
            className="btn-secondary flex-1"
          >
            <LogoutIcon size={18} />
            <span>{signingOut ? 'Keluar...' : 'Keluar & Ganti Akun'}</span>
          </button>
        </div>
      </main>
    </div>
  );
}

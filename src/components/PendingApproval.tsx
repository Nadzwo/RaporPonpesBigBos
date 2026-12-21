'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { CopyIcon, LogoutIcon } from '@/components/Icons';

export function PendingApproval({ email }: { email: string }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(email);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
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
        <h1 className="page-title">Akun Belum Terdaftar</h1>
        <p className="mt-3 text-sm text-[var(--ink-muted)] leading-relaxed">
          Anda berhasil login dengan Google, tetapi alamat email berikut belum didaftarkan oleh
          Admin pada daftar Guru atau Wali Pamong Ponpes BIG.
        </p>

        <div className="mt-4 p-3 rounded-[6px] bg-[var(--surface-subtle)] border border-[var(--border-soft)] flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-[var(--ink)] break-all">{email}</span>
          <button
            type="button"
            onClick={handleCopy}
            className="btn-secondary min-h-[38px] px-3 text-xs shrink-0"
          >
            <CopyIcon size={16} />
            <span>{copied ? 'Disalin' : 'Salin'}</span>
          </button>
        </div>

        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          Kirimkan email di atas kepada Admin pondok agar dapat diaktifkan melalui menu Pengaturan
          Tim.
        </p>

        <div className="mt-6 flex gap-3">
          <button type="button" onClick={handleSignOut} className="btn-secondary flex-1">
            <LogoutIcon size={18} />
            <span>Keluar &amp; Ganti Akun</span>
          </button>
        </div>
      </main>
    </div>
  );
}

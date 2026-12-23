'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CopyIcon } from '@/components/Icons';

export function CopyWaButton({ text, label = 'Salin Laporan WA' }: { text: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'error'>('idle');

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
      window.setTimeout(() => setState('idle'), 2000);
    } catch {
      setState('error');
      window.setTimeout(() => setState('idle'), 3000);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" onClick={handleCopy} className="btn-secondary px-3 text-sm shrink-0">
        <CopyIcon size={16} />
        <span>{state === 'copied' ? 'Tersalin' : state === 'error' ? 'Gagal Salin' : label}</span>
      </button>
      {state === 'error' ? (
        <span className="text-xs text-[var(--danger-text)]">Salin lewat halaman Absensi</span>
      ) : null}
    </div>
  );
}

export function QuickResolveNambalButton({ nambalId }: { nambalId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleResolve() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/nambal/${nambalId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'selesai' })
      });
      if (!res.ok) {
        const json = await res.json();
        setError(json.error || 'Gagal memperbarui status.');
        setBusy(false);
        return;
      }
      router.refresh();
    } catch {
      setError('Koneksi terputus.');
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1 shrink-0">
      <button
        type="button"
        onClick={handleResolve}
        disabled={busy}
        className="btn-secondary px-3 text-sm"
      >
        {busy ? 'Menyimpan...' : 'Tandai Selesai'}
      </button>
      {error ? <span className="text-xs text-[var(--danger-text)]">{error}</span> : null}
    </div>
  );
}

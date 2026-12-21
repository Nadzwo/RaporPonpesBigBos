'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CopyIcon } from '@/components/Icons';

export function CopyWaButton({ text, label = 'Salin Laporan WA' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button type="button" onClick={handleCopy} className="btn-secondary min-h-[40px] px-3 text-sm">
      <CopyIcon size={16} />
      <span>{copied ? 'Tersalin' : label}</span>
    </button>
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
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleResolve}
        disabled={busy}
        className="btn-primary min-h-[40px] px-3 text-sm"
      >
        {busy ? 'Menyimpan...' : 'Sudah Nambal'}
      </button>
      {error ? <span className="text-xs text-[var(--danger-text)]">{error}</span> : null}
    </div>
  );
}

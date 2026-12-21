/**
 * Pembentuk nama file PDF rapot sesuai format:
 *   {WALI}_{NAMA_SANTRI}_{KELAS}.pdf
 */

const KELAS_LABELS: Record<string, string> = {
  bacaan: 'Bacaan',
  pegon: 'Pegon',
  lambatan: 'Lambatan',
  cepatan: 'Cepatan'
};

export function sanitizeSegment(value: string | null | undefined, fallback = 'Kosong'): string {
  const text = String(value || '')
    .normalize('NFKD')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/[.,'`’]+/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');

  return text || fallback;
}

export function buildPdfFilename(params: {
  waliName?: string | null;
  namaSantri?: string | null;
  kelasLabel?: string | null;
  nis?: string | null;
  pattern?: string | null;
  fallbackWali?: string | null;
}): string {
  const pattern = params.pattern || '{WALI}_{NAMA_SANTRI}_{KELAS}';
  const fallbackWali = params.fallbackWali || 'TanpaWali';
  const rawKelas = String(params.kelasLabel || 'Bacaan');
  const resolvedKelas = KELAS_LABELS[rawKelas.toLowerCase()] || rawKelas;

  const wali = sanitizeSegment(params.waliName || fallbackWali, fallbackWali);
  const namaSantri = sanitizeSegment(params.namaSantri, 'TanpaNama');
  const kelas = sanitizeSegment(resolvedKelas, 'TanpaKelas');
  const nis = sanitizeSegment(params.nis, 'TanpaNIS');

  const rawName = pattern
    .replace(/\{WALI\}/gi, wali)
    .replace(/\{NAMA_SANTRI\}/gi, namaSantri)
    .replace(/\{KELAS\}/gi, kelas)
    .replace(/\{NIS\}/gi, nis);

  const safeBase = sanitizeSegment(rawName, 'Rapot_Santri');
  return safeBase.toLowerCase().endsWith('.pdf') ? safeBase : `${safeBase}.pdf`;
}

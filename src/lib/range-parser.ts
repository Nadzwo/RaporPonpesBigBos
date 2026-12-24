/**
 * Parser rentang halaman untuk Lembar Pantau Makna Al-Qur'an & Kitab Hadits.
 * Mendukung sintaks:
 *   - "ALL" / "KHATAM" / "FULL"  -> seluruh halaman 1..maxPages
 *   - "1-14, 17, 21-34, 38-45"   -> rentang inklusif dan nomor satuan
 *   - "1-124 !60,61,62,83,105"   -> semua di rentang kecuali yang setelah tanda "!"
 *   - "ALL !60-62,83"            -> seluruh halaman kecuali 60..62 dan 83
 */

function parseTokensIntoSet(text: string, maxPages: number, targetSet: Set<number>): void {
  if (!text) return;
  const cleaned = text.trim().toUpperCase();
  if (!cleaned) return;

  if (cleaned === 'ALL' || cleaned === 'KHATAM' || cleaned === 'FULL' || cleaned === 'SEMUA') {
    for (let i = 1; i <= maxPages; i += 1) {
      targetSet.add(i);
    }
    return;
  }

  // Also tolerate shorthand like "606" (legacy single total written before "! 1-81")
  const tokens = cleaned
    .replace(/_/g, '-')
    .replace(/\([^)]*\)/g, ' ')
    .split(/[,;\s]+/)
    .filter(Boolean);

  for (const token of tokens) {
    if (token === 'ALL' || token === 'KHATAM' || token === 'FULL' || token === 'SEMUA') {
      for (let i = 1; i <= maxPages; i += 1) {
        targetSet.add(i);
      }
      continue;
    }

    const rangeMatch = token.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (rangeMatch) {
      let start = Number.parseInt(rangeMatch[1], 10);
      let end = Number.parseInt(rangeMatch[2], 10);
      if (start > end) [start, end] = [end, start];
      const clampedStart = Math.max(1, start);
      const clampedEnd = Math.min(maxPages, end);
      for (let i = clampedStart; i <= clampedEnd; i += 1) {
        targetSet.add(i);
      }
      continue;
    }

    const singleMatch = token.match(/^(\d+)$/);
    if (singleMatch) {
      const page = Number.parseInt(singleMatch[1], 10);
      if (page >= 1 && page <= maxPages) {
        targetSet.add(page);
      }
    }
  }
}

export function parsePageRange(input: string | number[] | null | undefined, maxPages: number): Set<number> {
  const result = new Set<number>();
  if (!input || maxPages <= 0) return result;

  if (Array.isArray(input)) {
    for (const item of input) {
      const n = Number.parseInt(String(item), 10);
      if (n >= 1 && n <= maxPages) result.add(n);
    }
    return result;
  }

  const raw = String(input).trim();
  if (!raw || raw.toLowerCase() === 'kosong') return result;

  const parts = raw.split(/\s*(?:!|\bkecuali\b)\s*/i);
  let includePart = (parts[0] || '').trim().replace(/[,;\s]+$/g, '');
  const excludePart = parts.slice(1).join(',');

  // Legacy pattern: "606,! 1-81" means 1..606 except 1-81
  if (excludePart && /^\d+$/.test(includePart) && Number.parseInt(includePart, 10) === maxPages) {
    includePart = `1-${maxPages}`;
  }

  parseTokensIntoSet(includePart, maxPages, result);

  if (excludePart) {
    const excludeSet = new Set<number>();
    parseTokensIntoSet(excludePart, maxPages, excludeSet);
    for (const page of excludeSet) {
      result.delete(page);
    }
  }

  return result;
}

export function formatPageSet(pageSet: Set<number> | null | undefined, maxPages: number): string {
  if (!pageSet || pageSet.size === 0) return '';
  if (maxPages > 0 && pageSet.size >= maxPages) {
    let allPresent = true;
    for (let i = 1; i <= maxPages; i += 1) {
      if (!pageSet.has(i)) {
        allPresent = false;
        break;
      }
    }
    if (allPresent) return 'ALL';
  }

  const sorted = Array.from(pageSet)
    .filter((n) => n >= 1 && n <= maxPages)
    .sort((a, b) => a - b);

  if (sorted.length === 0) return '';

  const segments: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i += 1) {
    const curr = sorted[i];
    if (curr === prev + 1) {
      prev = curr;
    } else {
      segments.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = curr;
      prev = curr;
    }
  }
  segments.push(start === prev ? `${start}` : `${start}-${prev}`);

  return segments.join(', ');
}

export function isRangeComplete(pageSet: Set<number> | null | undefined, start: number, end: number): boolean {
  if (!pageSet || start > end) return false;
  for (let i = start; i <= end; i += 1) {
    if (!pageSet.has(i)) return false;
  }
  return true;
}

export type KhatamStatus = '' | 'BELUM KHATAM' | 'KHATAM';

export function evaluateKhatamStatus(
  pageSet: Set<number> | null | undefined,
  start: number,
  end: number
): { status: KhatamStatus; filled: number; total: number } {
  if (start <= 0 || end < start) {
    return { status: '', filled: 0, total: 0 };
  }
  const total = end - start + 1;
  if (!pageSet || pageSet.size === 0) {
    return { status: '', filled: 0, total };
  }
  let filled = 0;
  for (let i = start; i <= end; i += 1) {
    if (pageSet.has(i)) filled += 1;
  }
  if (filled === 0) {
    return { status: '', filled: 0, total };
  }
  if (filled >= total) {
    return { status: 'KHATAM', filled, total };
  }
  return { status: 'BELUM KHATAM', filled, total };
}

const MANUAL_ONLY_KELAS_IDS = new Set(['bacaan', 'pegon']);

export function isAutoPantauMaknaMateri(
  kelasId: string | null | undefined,
  kitabId: string | null | undefined
): boolean {
  if (!kitabId) return false;
  const normalizedKelas = String(kelasId || '').trim().toLowerCase();
  if (MANUAL_ONLY_KELAS_IDS.has(normalizedKelas)) return false;
  return true;
}

export function isKelasIncludedInRapot(
  kelasOrder: string[],
  activeKelasId: string,
  targetKelasId: string
): boolean {
  const activeIdx = kelasOrder.indexOf(activeKelasId);
  const targetIdx = kelasOrder.indexOf(targetKelasId);
  if (activeIdx < 0 || targetIdx < 0) return true;
  return targetIdx <= activeIdx;
}

export function getDefaultPreviousClassNilai(params: {
  kelasOrder: string[];
  activeKelasId: string;
  targetKelasId: string;
  sectionTipe: 'khatam' | 'huruf';
  kitabId: string | null | undefined;
}): string {
  const activeIdx = params.kelasOrder.indexOf(params.activeKelasId);
  const targetIdx = params.kelasOrder.indexOf(params.targetKelasId);
  if (activeIdx <= 0 || targetIdx < 0 || targetIdx >= activeIdx) {
    return '';
  }
  if (isAutoPantauMaknaMateri(params.targetKelasId, params.kitabId)) {
    return '';
  }
  return params.sectionTipe === 'huruf' ? 'B' : 'KHATAM';
}

export function getProgressStats(input: string | number[] | Set<number> | null | undefined, maxPages: number) {
  const set = input instanceof Set ? input : parsePageRange(input, maxPages);
  const filled = set.size;
  const percent = maxPages > 0 ? Math.round((filled / maxPages) * 100) : 0;
  return {
    filled,
    total: maxPages,
    percent,
    khatam: maxPages > 0 && filled >= maxPages,
    pages: set
  };
}

export interface EffectivePagesInput {
  maxPages: number;
  manualExpr?: string | null;
  excludeExpr?: string | null;
  attendedRanges?: string[];
  completedNambalRanges?: string[];
}

export function computeEffectivePages({
  maxPages,
  manualExpr = '',
  excludeExpr = '',
  attendedRanges = [],
  completedNambalRanges = []
}: EffectivePagesInput): {
  pages: Set<number>;
  manualPages: Set<number>;
  sessionPages: Set<number>;
  nambalPages: Set<number>;
  excludedPages: Set<number>;
  formatted: string;
  percent: number;
  khatam: boolean;
} {
  const manualPages = parsePageRange(manualExpr, maxPages);
  const sessionPages = new Set<number>();
  for (const expr of attendedRanges) {
    const s = parsePageRange(expr, maxPages);
    s.forEach((p) => sessionPages.add(p));
  }
  const nambalPages = new Set<number>();
  for (const expr of completedNambalRanges) {
    const s = parsePageRange(expr, maxPages);
    s.forEach((p) => nambalPages.add(p));
  }
  const excludedPages = parsePageRange(excludeExpr, maxPages);

  const combined = new Set<number>();
  manualPages.forEach((p) => combined.add(p));
  sessionPages.forEach((p) => combined.add(p));
  nambalPages.forEach((p) => combined.add(p));
  excludedPages.forEach((p) => combined.delete(p));

  const percent = maxPages > 0 ? Math.round((combined.size / maxPages) * 100) : 0;
  return {
    pages: combined,
    manualPages,
    sessionPages,
    nambalPages,
    excludedPages,
    formatted: formatPageSet(combined, maxPages),
    percent,
    khatam: maxPages > 0 && combined.size >= maxPages
  };
}

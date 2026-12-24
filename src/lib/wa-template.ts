import type { AbsenStatus } from '@/types/db';

const HARI_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember'
];

const MONTH_ALIASES: Record<string, number> = {
  jan: 0,
  januari: 0,
  january: 0,
  feb: 1,
  peb: 1,
  februari: 1,
  february: 1,
  mar: 2,
  maret: 2,
  march: 2,
  apr: 3,
  april: 3,
  mei: 4,
  may: 4,
  jun: 5,
  juni: 5,
  june: 5,
  jul: 6,
  juli: 6,
  july: 6,
  agu: 7,
  agt: 7,
  agustus: 7,
  august: 7,
  aug: 7,
  sep: 8,
  sept: 8,
  september: 8,
  okt: 9,
  oktober: 9,
  oct: 9,
  october: 9,
  nov: 10,
  nop: 10,
  november: 10,
  des: 11,
  desember: 11,
  dec: 11,
  december: 11
};

function isValidCalendarDate(year: number, monthIdx: number, day: number): boolean {
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return false;
  const d = new Date(year, monthIdx, day);
  return d.getFullYear() === year && d.getMonth() === monthIdx && d.getDate() === day;
}

export function parseDateToIso(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';

  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const y = Number.parseInt(isoMatch[1], 10);
    const mIdx = Number.parseInt(isoMatch[2], 10) - 1;
    const d = Number.parseInt(isoMatch[3], 10);
    if (isValidCalendarDate(y, mIdx, d)) {
      return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }
    return '';
  }

  const slashMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slashMatch) {
    const d = Number.parseInt(slashMatch[1], 10);
    const mIdx = Number.parseInt(slashMatch[2], 10) - 1;
    const y = Number.parseInt(slashMatch[3], 10);
    if (isValidCalendarDate(y, mIdx, d)) {
      return `${String(y).padStart(4, '0')}-${String(mIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return '';
  }

  const cleaned = s.replace(/^[A-Za-z]+,\s*/, '');
  const textMatch = cleaned.match(/^(\d{1,2})\s+([A-Za-z.]+)\s+(\d{4})$/);
  if (textMatch) {
    const d = Number.parseInt(textMatch[1], 10);
    const token = textMatch[2].replace(/\./g, '').toLowerCase();
    const y = Number.parseInt(textMatch[3], 10);
    const mIdx = MONTH_ALIASES[token];
    if (mIdx !== undefined && isValidCalendarDate(y, mIdx, d)) {
      return `${String(y).padStart(4, '0')}-${String(mIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return '';
}

export function formatTanggalRapot(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const iso = parseDateToIso(s);
  if (!iso) return s;
  const [yStr, mStr, dStr] = iso.split('-');
  const year = Number.parseInt(yStr, 10);
  const monthIdx = Number.parseInt(mStr, 10) - 1;
  const day = Number.parseInt(dStr, 10);
  return `${day} ${BULAN_ID[monthIdx]} ${year}`;
}

export function formatTanggalIndo(dateStr: string): string {
  const match = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return dateStr;
  const year = Number.parseInt(match[1], 10);
  const monthIdx = Number.parseInt(match[2], 10) - 1;
  const day = Number.parseInt(match[3], 10);
  const d = new Date(year, monthIdx, day);
  const namaHari = HARI_ID[d.getDay()] || '';
  const namaBulan = BULAN_ID[monthIdx] || '';
  return `${namaHari}, ${day} ${namaBulan} ${year}`;
}

export function getNamaHariIndo(dateStr: string): string {
  const match = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return HARI_ID[d.getDay()] || '';
}

export function getBulanUpperFromDate(dateStr: string): string {
  const match = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  const monthIdx = Number.parseInt(match[2], 10) - 1;
  return (BULAN_ID[monthIdx] || '').toUpperCase();
}

export interface WaParticipant {
  id: string;
  nama_panggilan: string;
  nama_lengkap: string;
  jenis_kelamin: 'L' | 'P';
  status: AbsenStatus;
}

export interface WaTemplateParams {
  tanggal: string;
  sesiWaktu: string;
  jenisNama: string;
  labelWaPrefix: string;
  cakupan: 'per_kelas' | 'gabungan';
  kelasLabel?: string | null;
  kitabNama?: string | null;
  materiTeks?: string | null;
  halamanExpr?: string | null;
  participants: WaParticipant[];
  waClosing?: string | null;
}

export function buildWaReport(params: WaTemplateParams): string {
  const match = String(params.tanggal || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  let dateHeader = params.tanggal;
  if (match) {
    const year = Number.parseInt(match[1], 10);
    const monthIdx = Number.parseInt(match[2], 10) - 1;
    const day = Number.parseInt(match[3], 10);
    const d = new Date(year, monthIdx, day);
    const namaHari = HARI_ID[d.getDay()] || '';
    const namaBulan = BULAN_ID[monthIdx] || '';
    const sesiPart = params.sesiWaktu ? ` ${params.sesiWaktu.trim()}` : '';
    dateHeader = `${namaHari}${sesiPart}, ${day} ${namaBulan} ${year}`;
  }

  const prefix = (params.labelWaPrefix || 'Update Materi').trim();
  const scopeTitle =
    params.cakupan === 'per_kelas' && params.kelasLabel
      ? `${prefix} Kelas ${params.kelasLabel}`
      : prefix;

  const total = params.participants.length;
  const laki = params.participants.filter((p) => p.jenis_kelamin === 'L').length;
  const perempuan = params.participants.filter((p) => p.jenis_kelamin === 'P').length;
  const hadir = params.participants.filter((p) => p.status === 'hadir').length;
  const kurang = total - hadir;

  const alfaList = params.participants.filter((p) => p.status === 'alfa');
  const pulangList = params.participants.filter((p) => p.status === 'pulang');
  const sakitList = params.participants.filter((p) => p.status === 'sakit');
  const izinList = params.participants.filter((p) => p.status === 'izin');

  const lines: string[] = [];
  lines.push(dateHeader);
  lines.push('');
  lines.push(scopeTitle);

  const materiParts: string[] = [];
  const baseMateri = (params.kitabNama || params.materiTeks || '').trim();
  const hal = (params.halamanExpr || '').trim();
  if (baseMateri) {
    materiParts.push(baseMateri);
    if (params.kitabNama && params.materiTeks && params.materiTeks.trim() !== params.kitabNama.trim()) {
      materiParts.push(`(${params.materiTeks.trim()})`);
    }
  }
  if (materiParts.length > 0 || hal) {
    let materiLine = `Materi : ${materiParts.join(' ')}`.trimEnd();
    if (hal) {
      materiLine += `${materiParts.length > 0 ? ' ' : ''}Hal : ${hal}`;
    }
    lines.push(materiLine);
  }

  lines.push('');
  lines.push(`Jumlah : ${total}`);
  lines.push(`Laki-laki : ${laki}`);
  lines.push(`Perempuan : ${perempuan}`);
  lines.push(`Kurang : ${kurang}`);
  lines.push(`Hadir : ${hadir}`);

  const sections: Array<{ label: string; items: WaParticipant[] }> = [
    { label: 'Alfa', items: alfaList },
    { label: 'Pulang', items: pulangList },
    { label: 'Sakit', items: sakitList },
    { label: 'Izin', items: izinList }
  ];

  lines.push('');
  if (kurang === 0) {
    lines.push('Keterangan : Nihil (Hadir semua)');
  } else {
    lines.push('Keterangan :');
    for (const sec of sections) {
      if (sec.items.length === 0) continue;
      lines.push(`${sec.label} : ${sec.items.length}`);
      for (const p of sec.items) {
        lines.push(`- ${p.nama_panggilan || p.nama_lengkap}`);
      }
    }
  }

  lines.push('');
  lines.push((params.waClosing || 'الحمدلله جزاكم الله خيرا 🙏').trim());

  return lines.join('\n');
}

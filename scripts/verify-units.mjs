import assert from 'node:assert/strict';
import {
  computeEffectivePages,
  evaluateKhatamStatus,
  formatPageSet,
  getDefaultPreviousClassNilai,
  isAutoPantauMaknaMateri,
  isKelasIncludedInRapot,
  isRangeComplete,
  parsePageRange
} from '../src/lib/range-parser.ts';
import { buildWaReport, formatTanggalRapot, parseDateToIso } from '../src/lib/wa-template.ts';
import { buildPdfFilename } from '../src/lib/filename.ts';

// 1. range-parser tests
const s1 = parsePageRange('1-10 !4,6', 20);
assert.equal(s1.size, 8);
assert.equal(s1.has(4), false);
assert.equal(s1.has(6), false);
assert.equal(formatPageSet(s1, 20), '1-3, 5, 7-10');

const s2 = parsePageRange('ALL', 50);
assert.equal(s2.size, 50);
assert.equal(formatPageSet(s2, 50), 'ALL');

const s3 = parsePageRange('606,! 1-81', 606);
assert.equal(s3.size, 606 - 81);
assert.equal(s3.has(81), false);
assert.equal(s3.has(82), true);
assert.equal(isRangeComplete(s3, 361, 606), true);

const eff = computeEffectivePages({
  maxPages: 100,
  manualExpr: '1-10',
  attendedRanges: ['11-15', '18-20'],
  completedNambalRanges: ['16-17'],
  excludeExpr: '5'
});
assert.equal(eff.pages.size, 19);
assert.equal(eff.pages.has(5), false);
assert.equal(eff.pages.has(16), true);
assert.equal(eff.formatted, '1-4, 6-20');

// 1b. evaluateKhatamStatus tests (3-state Pantau Makna integration)
assert.deepEqual(evaluateKhatamStatus(new Set(), 1, 120), {
  status: '',
  filled: 0,
  total: 120
});
assert.deepEqual(evaluateKhatamStatus(parsePageRange('1-120 !50', 120), 1, 120), {
  status: 'BELUM KHATAM',
  filled: 119,
  total: 120
});
assert.deepEqual(evaluateKhatamStatus(parsePageRange('ALL', 120), 1, 120), {
  status: 'KHATAM',
  filled: 120,
  total: 120
});
const quranLambatanFull = parsePageRange('361-606', 606);
assert.deepEqual(evaluateKhatamStatus(quranLambatanFull, 361, 606), {
  status: 'KHATAM',
  filled: 246,
  total: 246
});
assert.deepEqual(evaluateKhatamStatus(quranLambatanFull, 1, 360), {
  status: '',
  filled: 0,
  total: 360
});
const quranLambatanGap = parsePageRange('361-606 !400', 606);
assert.deepEqual(evaluateKhatamStatus(quranLambatanGap, 361, 606), {
  status: 'BELUM KHATAM',
  filled: 245,
  total: 246
});
assert.deepEqual(evaluateKhatamStatus(quranLambatanGap, 1, 360), {
  status: '',
  filled: 0,
  total: 360
});

// 1c. isAutoPantauMaknaMateri tests (khusus kelas Lambatan ke atas)
assert.equal(isAutoPantauMaknaMateri('bacaan', 'alquran'), false);
assert.equal(isAutoPantauMaknaMateri('pegon', 'kitab_al_sholah'), false);
assert.equal(isAutoPantauMaknaMateri('lambatan', 'alquran'), true);
assert.equal(isAutoPantauMaknaMateri('cepatan', 'kitab_khotbah'), true);
assert.equal(isAutoPantauMaknaMateri('hadits_besar', 'kitab_khotbah'), true);
assert.equal(isAutoPantauMaknaMateri('lambatan', null), false);

// 1d. getDefaultPreviousClassNilai tests
const kOrder = ['bacaan', 'pegon', 'lambatan', 'cepatan', 'hadits_besar', 'saringan'];
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'bacaan', targetKelasId: 'bacaan', sectionTipe: 'khatam', kitabId: null }), '');
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'bacaan', targetKelasId: 'pegon', sectionTipe: 'huruf', kitabId: null }), '');
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'lambatan', targetKelasId: 'bacaan', sectionTipe: 'khatam', kitabId: null }), 'KHATAM');
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'lambatan', targetKelasId: 'bacaan', sectionTipe: 'huruf', kitabId: null }), 'B');
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'lambatan', targetKelasId: 'pegon', sectionTipe: 'khatam', kitabId: null }), 'KHATAM');
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'lambatan', targetKelasId: 'pegon', sectionTipe: 'huruf', kitabId: null }), 'B');
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'lambatan', targetKelasId: 'lambatan', sectionTipe: 'khatam', kitabId: null }), '');
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'lambatan', targetKelasId: 'lambatan', sectionTipe: 'huruf', kitabId: null }), '');
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'cepatan', targetKelasId: 'lambatan', sectionTipe: 'khatam', kitabId: 'kitab_al_sholah' }), '');
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'cepatan', targetKelasId: 'lambatan', sectionTipe: 'khatam', kitabId: null }), 'KHATAM');
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'cepatan', targetKelasId: 'lambatan', sectionTipe: 'huruf', kitabId: null }), 'B');
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'cepatan', targetKelasId: 'cepatan', sectionTipe: 'huruf', kitabId: null }), '');
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'saringan', targetKelasId: 'cepatan', sectionTipe: 'khatam', kitabId: 'kitab_khotbah' }), '');
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'saringan', targetKelasId: 'cepatan', sectionTipe: 'khatam', kitabId: null }), 'KHATAM');
assert.equal(getDefaultPreviousClassNilai({ kelasOrder: kOrder, activeKelasId: 'saringan', targetKelasId: 'cepatan', sectionTipe: 'huruf', kitabId: null }), 'B');

// 1e. isKelasIncludedInRapot tests (print only active class and prior classes)
assert.equal(isKelasIncludedInRapot(kOrder, 'bacaan', 'bacaan'), true);
assert.equal(isKelasIncludedInRapot(kOrder, 'bacaan', 'pegon'), false);
assert.equal(isKelasIncludedInRapot(kOrder, 'bacaan', 'lambatan'), false);
assert.equal(isKelasIncludedInRapot(kOrder, 'pegon', 'bacaan'), true);
assert.equal(isKelasIncludedInRapot(kOrder, 'pegon', 'pegon'), true);
assert.equal(isKelasIncludedInRapot(kOrder, 'pegon', 'lambatan'), false);
assert.equal(isKelasIncludedInRapot(kOrder, 'pegon', 'cepatan'), false);
assert.equal(isKelasIncludedInRapot(kOrder, 'lambatan', 'lambatan'), true);
assert.equal(isKelasIncludedInRapot(kOrder, 'lambatan', 'cepatan'), false);
assert.equal(isKelasIncludedInRapot(kOrder, 'cepatan', 'cepatan'), true);
assert.equal(isKelasIncludedInRapot(kOrder, 'cepatan', 'hadits_besar'), false);
assert.equal(isKelasIncludedInRapot(kOrder, 'saringan', 'saringan'), true);

// 2. wa-template test matching Ponpes BIG sample format
const wa = buildWaReport({
  tanggal: '2026-12-21',
  sesiWaktu: 'Subuh',
  jenisNama: 'Pengajian Makna',
  labelWaPrefix: 'Update Materi',
  cakupan: 'per_kelas',
  kelasLabel: 'Cepatan',
  kitabNama: 'K. Khutbah',
  halamanExpr: '45-47',
  participants: [
    { id: '1', nama_panggilan: 'Khaila', nama_lengkap: 'Khaila A', jenis_kelamin: 'P', status: 'alfa' },
    { id: '2', nama_panggilan: 'Dita', nama_lengkap: 'Dita B', jenis_kelamin: 'P', status: 'pulang' },
    { id: '3', nama_panggilan: 'Fanny', nama_lengkap: 'Fanny C', jenis_kelamin: 'P', status: 'sakit' },
    { id: '4', nama_panggilan: 'Dhio', nama_lengkap: 'Dhio D', jenis_kelamin: 'L', status: 'izin' },
    { id: '5', nama_panggilan: 'Ali', nama_lengkap: 'Ali E', jenis_kelamin: 'L', status: 'hadir' }
  ]
});
assert.match(wa, /Senin Subuh, 21 Desember 2026/);
assert.match(wa, /Update Materi Kelas Cepatan/);
assert.match(wa, /Materi : K\. Khutbah Hal : 45-47/);
assert.match(wa, /Jumlah : 5/);
assert.match(wa, /Laki-laki : 2/);
assert.match(wa, /Perempuan : 3/);
assert.match(wa, /Kurang : 4/);
assert.match(wa, /Hadir : 1/);
assert.match(wa, /Alfa : 1\n- Khaila/);
assert.match(wa, /Pulang : 1\n- Dita/);
assert.match(wa, /Sakit : 1\n- Fanny/);
assert.match(wa, /Izin : 1\n- Dhio/);
assert.match(wa, /الحمدلله جزاكم الله خيرا 🙏/);

// 3. filename test
const fn = buildPdfFilename({
  waliName: 'Ust. Ahmad',
  namaSantri: 'AISYAH SYARIFAH HIDAYATI',
  kelasLabel: 'cepatan'
});
assert.equal(fn, 'Ust_Ahmad_AISYAH_SYARIFAH_HIDAYATI_Cepatan.pdf');

// 4. date parser & rapot formatter tests
assert.equal(parseDateToIso('2026-07-13'), '2026-07-13');
assert.equal(parseDateToIso('13 Juli 2026'), '2026-07-13');
assert.equal(parseDateToIso('Senin, 21 Desember 2026'), '2026-12-21');
assert.equal(parseDateToIso('5 Agt 2025'), '2025-08-05');
assert.equal(parseDateToIso('13/07/2026'), '2026-07-13');
assert.equal(parseDateToIso('31 Februari 2026'), '');
assert.equal(parseDateToIso('pertengahan 2024'), '');
assert.equal(formatTanggalRapot('2026-07-13'), '13 Juli 2026');
assert.equal(formatTanggalRapot('2026-12-26'), '26 Desember 2026');
assert.equal(formatTanggalRapot('13 Juli 2026'), '13 Juli 2026');
assert.equal(formatTanggalRapot('pertengahan 2024'), 'pertengahan 2024');
assert.equal(formatTanggalRapot(''), '');

console.log('ALL UNIT TESTS PASSED!');

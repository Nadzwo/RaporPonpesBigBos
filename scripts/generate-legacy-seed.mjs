import fs from 'node:fs';
import path from 'node:path';

const LEGACY_DIR = 'C:/Users/M S I/.gemini/antigravity/scratch/rapot-ponpes-big/data';
const OUT_DIR = 'C:/Users/M S I/.gemini/antigravity/scratch/RaporPonpesBigBos/supabase';

const config = JSON.parse(fs.readFileSync(path.join(LEGACY_DIR, 'config.json'), 'utf8'));
const kurikulum = JSON.parse(fs.readFileSync(path.join(LEGACY_DIR, 'kurikulum.json'), 'utf8'));
const santriList = JSON.parse(fs.readFileSync(path.join(LEGACY_DIR, 'santri.json'), 'utf8'));

function sqlStr(val) {
  if (val === null || val === undefined) return 'null';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function sqlJson(val) {
  return `${sqlStr(JSON.stringify(val))}::jsonb`;
}

function sqlTextArr(arr) {
  if (!arr || arr.length === 0) return 'array[]::text[]';
  return `array[${arr.map(sqlStr).join(',')}]::text[]`;
}

function normalizeWaliSingkat(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (s.includes('yuftah')) return 'Yuftah';
  if (s.includes('ginan')) return 'Ginan';
  if (s.includes('ridho')) return 'Ridho';
  if (s.includes('hafidz')) return 'Hafidz';
  if (s.includes('jerry')) return 'Jerry';
  if (s.includes('cerris') || s.includes('cerisse') || s.includes('ceris')) return 'Cerris';
  if (s.includes('faqih')) return 'Faqih';
  if (s.includes('ahmad')) return 'Ust. Ahmad';
  return String(raw).trim();
}

function derivePanggilan(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Santri';
  let pick = parts[0];
  const lower = pick.toLowerCase();
  if (['muhammad', 'mohammad', 'moh', 'muh', 'm.', 'm', 'abdul', 'achmad', 'ahmad'].includes(lower) && parts.length > 1) {
    pick = parts[1];
  }
  return pick.charAt(0).toUpperCase() + pick.slice(1).toLowerCase();
}

function normalizeGender(rawJk, fullName) {
  const s = String(rawJk || '').trim().toLowerCase();
  if (s.startsWith('p') || s.includes('perempuan') || s.includes('wanita')) return 'P';
  if (s.startsWith('l') || s.includes('laki') || s.includes('pria')) return 'L';
  const n = String(fullName || '').toLowerCase();
  if (n.includes('aisyah') || n.includes('keyra') || n.includes('khoirunnisa') || n.includes('putri') || n.includes('fatimah')) return 'P';
  return 'L';
}

const waliTtdMap = new Map();
for (const s of santriList) {
  const w = normalizeWaliSingkat(s.waliPamong);
  const ttd = String(s.waliTtdDataUrl || '').trim();
  if (w && ttd && !waliTtdMap.has(w)) waliTtdMap.set(w, ttd);
}

const CANONICAL_STAFF = [
  { nama_singkat: 'Hafidz', nama_lengkap: 'Maulana Hafidz Wibowo', email: 'maulanahafidzwibowo@gmail.com', role: 'admin' },
  { nama_singkat: 'Yuftah', nama_lengkap: 'Yuftahurrizqi', email: null, role: 'wali_pamong' },
  { nama_singkat: 'Ginan', nama_lengkap: 'Ginan', email: null, role: 'wali_pamong' },
  { nama_singkat: 'Ridho', nama_lengkap: 'Ridho', email: null, role: 'wali_pamong' },
  { nama_singkat: 'Jerry', nama_lengkap: 'Jerry', email: null, role: 'wali_pamong' },
  { nama_singkat: 'Cerris', nama_lengkap: 'Cerisse Ardy', email: null, role: 'wali_pamong' },
  { nama_singkat: 'Faqih', nama_lengkap: 'Faqihudin Adi Purnomo', email: null, role: 'wali_pamong' },
  { nama_singkat: 'Ust. Ahmad', nama_lengkap: 'Ust. Ahmad', email: null, role: 'wali_pamong' }
];

const PRESET_SESI = [
  { label: "Ba'da Shubuh", liburOnly: false },
  { label: 'Pagi Sesi 1 (08.00-09.30)', liburOnly: true },
  { label: 'Pagi Sesi 2 (10.00-11.00)', liburOnly: true },
  { label: 'Siang (13.00-Ashar)', liburOnly: false },
  { label: "Ba'da Maghrib", liburOnly: false },
  { label: "Ba'da Isya (s.d. 21.00)", liburOnly: false }
];

const JENIS_KEGIATAN = [
  { kode: 'pengajian_makna', nama: 'Pengajian Makna', cakupan: 'per_kelas', update_pantau_makna: true, hitung_absensi_rapot: true, label_wa_prefix: 'Update Materi', urutan: 1 },
  { kode: 'pengajian_bacaan', nama: 'Pengajian Bacaan', cakupan: 'gabungan', update_pantau_makna: false, hitung_absensi_rapot: true, label_wa_prefix: 'Laporan Pengajian Bacaan', urutan: 2 },
  { kode: 'nasehat', nama: 'Nasehat', cakupan: 'gabungan', update_pantau_makna: false, hitung_absensi_rapot: true, label_wa_prefix: 'Laporan Nasehat', urutan: 3 },
  { kode: 'silat', nama: 'Silat', cakupan: 'gabungan', update_pantau_makna: false, hitung_absensi_rapot: false, label_wa_prefix: 'Laporan Kegiatan Silat', urutan: 4 }
];

const ponpes = config.ponpes || {};
const pdf = config.pdf || {};

const masterSql = [
  'begin;',
  `insert into public.ponpes_settings (id,nama,nama_singkat,nsp,alamat_baris_1,alamat_baris_2,alamat_baris_3,kota,ketua_pondok,logo_url,ttd_ketua_url,filename_pattern,fallback_wali,sertakan_halaman_pindah,sertakan_catatan_khusus,preset_sesi_waktu,wa_closing) values ('default',${sqlStr(ponpes.nama||'PONDOK PESANTREN BINA INDONESIA GEMILANG')},${sqlStr(ponpes.namaSingkat||'Ponpes Bina Indonesia Gemilang')},${sqlStr(ponpes.nsp||'510032760132')},${sqlStr(ponpes.alamatBaris1||'')},${sqlStr(ponpes.alamatBaris2||'')},${sqlStr(ponpes.alamatBaris3||'')},${sqlStr(ponpes.kota||'Depok')},${sqlStr(ponpes.ketuaPondok||'Jihad Asadullah, S.M')},'/assets/logo_ponpes.png','/assets/ttd_ketua.png',${sqlStr(pdf.filenamePattern||'{WALI}_{NAMA_SANTRI}_{KELAS}')},${sqlStr(pdf.fallbackWali||'TanpaWali')},${pdf.sertakanHalamanPindah!==false},${pdf.sertakanCatatanKhusus!==false},${sqlJson(PRESET_SESI)},${sqlStr('الحمدلله جزاكم الله خيرا 🙏')}) on conflict (id) do nothing;`,
  `insert into public.kurikulum_kelas (id,nama,label_file,judul_laporan,urutan,bulan_absensi,ada_catatan_wali) values ${(kurikulum.kelas||[]).map((k,i)=>`(${sqlStr(k.id)},${sqlStr(k.nama)},${sqlStr(k.labelFile||k.nama)},${sqlStr(k.judulLaporan||'LAPORAN HASIL BELAJAR')},${i+1},${sqlTextArr(k.bulanAbsensi)},${Boolean(k.adaCatatanWali)})`).join(',')} on conflict (id) do update set nama=excluded.nama,label_file=excluded.label_file,judul_laporan=excluded.judul_laporan,urutan=excluded.urutan,bulan_absensi=excluded.bulan_absensi,ada_catatan_wali=excluded.ada_catatan_wali;`,
  `insert into public.kurikulum_kitab (id,kelas_id,nama,judul_lembar,total_halaman,is_alquran,urutan) values ('alquran',null,${sqlStr(kurikulum.alquran?.nama||"Al-Qur'an")},${sqlStr(kurikulum.alquran?.judulLembar||"LEMBAR PANTAU MAKNA AL-QUR'AN")},${kurikulum.alquran?.totalHalaman||606},true,0),${(kurikulum.kitab||[]).map((kb,i)=>`(${sqlStr(kb.id)},${sqlStr(kb.kelasId||null)},${sqlStr(kb.nama)},${sqlStr(kb.judulLembar||kb.nama)},${kb.totalHalaman},false,${i+1})`).join(',')} on conflict (id) do update set kelas_id=excluded.kelas_id,nama=excluded.nama,judul_lembar=excluded.judul_lembar,total_halaman=excluded.total_halaman,is_alquran=excluded.is_alquran,urutan=excluded.urutan;`,
  `insert into public.kurikulum_materi (id,kelas_id,section_id,section_judul,section_tipe,kolom_nilai,posisi_kanan,split_at,nama,kitab_id,page_start,page_end,urutan) values ${(kurikulum.kelas||[]).flatMap((k)=>{let u=0;return (k.sections||[]).flatMap((sec)=>(sec.items||[]).map((it)=>{u++;return `(${sqlStr(it.id)},${sqlStr(k.id)},${sqlStr(sec.id)},${sqlStr(sec.judul)},${sqlStr(sec.tipe)},${sqlStr(sec.kolomNilai||'KETERANGAN')},${Boolean(sec.posisiKanan)},${sec.splitAt??'null'},${sqlStr(it.nama)},${sqlStr(it.kitabId||null)},${it.pageStart??'null'},${it.pageEnd??'null'},${u})`; }));}).join(',')} on conflict (id) do update set nama=excluded.nama,kitab_id=excluded.kitab_id,page_start=excluded.page_start,page_end=excluded.page_end,urutan=excluded.urutan;`,
  `insert into public.jenis_kegiatan (kode,nama,cakupan,update_pantau_makna,hitung_absensi_rapot,label_wa_prefix,urutan,aktif) values ${JENIS_KEGIATAN.map((j)=>`(${sqlStr(j.kode)},${sqlStr(j.nama)},${sqlStr(j.cakupan)},${j.update_pantau_makna},${j.hitung_absensi_rapot},${sqlStr(j.label_wa_prefix)},${j.urutan},true)`).join(',')} on conflict (kode) do nothing;`,
  `insert into public.staff (email,nama_singkat,nama_lengkap,role,ttd_data_url,aktif) values ${CANONICAL_STAFF.map((st)=>`(${sqlStr(st.email)},${sqlStr(st.nama_singkat)},${sqlStr(st.nama_lengkap)},${sqlStr(st.role)},${sqlStr(waliTtdMap.get(st.nama_singkat)||'')},true)`).join(',')} on conflict (nama_singkat) do update set ttd_data_url=case when public.staff.ttd_data_url='' then excluded.ttd_data_url else public.staff.ttd_data_url end;`,
  'commit;'
].join('\n');

// Compact legacy santri migration using JSONB array payload
const validKitabIds = new Set(['alquran', ...(kurikulum.kitab || []).map((k) => k.id)]);
const validMateriKelas = new Map();
for (const k of kurikulum.kelas || []) {
  for (const sec of k.sections || []) {
    for (const item of sec.items || []) validMateriKelas.set(item.id, k.id);
  }
}

const santriPayload = santriList.map((s) => {
  const legacyId = String(s.id || '').trim() || `santri_${String(s.namaSantri || '').toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  const namaLengkap = String(s.namaSantri || '').trim();
  const jk = normalizeGender(s.biodata?.jenisKelamin, namaLengkap);
  const biodataClean = {};
  for (const [k, v] of Object.entries(s.biodata || {})) {
    const str = String(v ?? '').trim();
    if (str) biodataClean[k] = str;
  }
  biodataClean.jenisKelamin = jk === 'P' ? 'Perempuan' : 'Laki-laki';
  const riwayat = [];
  const nilai = [];
  const absManual = [];
  for (const [kelasId, kData] of Object.entries(s.kelasData || {})) {
    if (!['bacaan', 'pegon', 'lambatan', 'cepatan'].includes(kelasId) || !kData) continue;
    riwayat.push({
      k: kelasId,
      a: kData.aktif !== false,
      t: String(kData.tglMasuk || '').trim(),
      w: normalizeWaliSingkat(kData.waliPamong || s.waliPamong),
      c: String(kData.catatanWali || '').trim()
    });
    for (const [materiId, val] of Object.entries(kData.nilai || {})) {
      const cleaned = String(val ?? '').trim();
      if (cleaned && validMateriKelas.has(materiId)) nilai.push([validMateriKelas.get(materiId), materiId, cleaned]);
    }
    for (const [bulan, row] of Object.entries(kData.absensi || {})) {
      if (!row) continue;
      const toInt = (v) => { const n = Number.parseInt(String(v ?? '').trim(), 10); return Number.isFinite(n) && n > 0 ? n : 0; };
      const a = toInt(row.alfa), i = toInt(row.izin), sk = toInt(row.sakit), sm = toInt(row.sambang);
      if (a + i + sk + sm > 0) absManual.push([kelasId, String(bulan).toUpperCase(), a, i, sk, sm]);
    }
  }
  const makna = [];
  for (const [kitabId, expr] of Object.entries(s.pantauMakna || {})) {
    const cleaned = String(expr ?? '').trim();
    if (cleaned && validKitabIds.has(kitabId)) makna.push([kitabId, cleaned]);
  }
  return {
    l: legacyId,
    nis: String(s.nis || '').trim(),
    nl: namaLengkap,
    np: derivePanggilan(namaLengkap),
    jk,
    ka: ['bacaan', 'pegon', 'lambatan', 'cepatan'].includes(String(s.kelasAktif || '').toLowerCase()) ? String(s.kelasAktif).toLowerCase() : 'bacaan',
    w: normalizeWaliSingkat(s.waliPamong),
    tm: String(s.biodata?.tanggalMasuk || '').trim(),
    b: biodataClean,
    ck: String(s.catatanKhusus || '').trim(),
    r: riwayat,
    n: nilai,
    m: makna,
    ab: absManual
  };
});

// Each chunk stays small (~20-35KB) and contains zero duplication
const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

const santriChunks = chunk(santriPayload, 15);
santriChunks.forEach((part, idx) => {
  const sql = `begin;
insert into public.santri (legacy_id,nis,nama_lengkap,nama_panggilan,jenis_kelamin,kelas_aktif_id,wali_pamong_id,tanggal_masuk,status,biodata,catatan_khusus)
select e->>'l',coalesce(e->>'nis',''),e->>'nl',e->>'np',e->>'jk',e->>'ka',
  (select id from public.staff where nama_singkat=e->>'w' limit 1),
  coalesce(e->>'tm',''),'aktif',coalesce(e->'b','{}'::jsonb),coalesce(e->>'ck','')
from jsonb_array_elements(${sqlJson(part.map(({r,n,m,ab,...rest})=>rest))}) as e
on conflict (legacy_id) do nothing;

insert into public.santri_kelas_riwayat (santri_id,kelas_id,aktif,tgl_masuk,wali_pamong_id,catatan_wali)
select st.id,r->>'k',coalesce((r->>'a')::boolean,true),coalesce(r->>'t',''),
  (select id from public.staff where nama_singkat=r->>'w' limit 1),coalesce(r->>'c','')
from jsonb_array_elements(${sqlJson(part.map(x=>({l:x.l,r:x.r})))}) as p, jsonb_array_elements(p->'r') as r
join public.santri st on st.legacy_id=p->>'l'
on conflict (santri_id,kelas_id) do nothing;

insert into public.santri_nilai (santri_id,kelas_id,materi_id,nilai)
select st.id,n->>0,n->>1,n->>2
from jsonb_array_elements(${sqlJson(part.map(x=>({l:x.l,n:x.n})))}) as p, jsonb_array_elements(p->'n') as n
join public.santri st on st.legacy_id=p->>'l'
on conflict (santri_id,materi_id) do nothing;

insert into public.santri_pantau_makna (santri_id,kitab_id,manual_expr,exclude_expr)
select st.id,m->>0,m->>1,''
from jsonb_array_elements(${sqlJson(part.map(x=>({l:x.l,m:x.m})))}) as p, jsonb_array_elements(p->'m') as m
join public.santri st on st.legacy_id=p->>'l'
on conflict (santri_id,kitab_id) do nothing;

insert into public.absensi_bulanan_manual (santri_id,kelas_id,bulan,alfa,izin,sakit,sambang)
select st.id,a->>0,a->>1,(a->>2)::int,(a->>3)::int,(a->>4)::int,(a->>5)::int
from jsonb_array_elements(${sqlJson(part.map(x=>({l:x.l,ab:x.ab})))}) as p, jsonb_array_elements(p->'ab') as a
join public.santri st on st.legacy_id=p->>'l'
on conflict (santri_id,kelas_id,bulan) do nothing;
commit;`;
  fs.writeFileSync(path.join(OUT_DIR, `seed_02_part_${idx + 1}.sql`), sql, 'utf8');
  console.log(`seed_02_part_${idx + 1}.sql:`, sql.length, 'bytes');
});

const santriSql = '';

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'seed_01_master.sql'), masterSql, 'utf8');
fs.writeFileSync(path.join(OUT_DIR, 'seed_02_legacy_santri.sql'), santriSql, 'utf8');
console.log('Compact seed_01_master.sql:', masterSql.length, 'bytes');
console.log('Compact seed_02_legacy_santri.sql:', santriSql.length, 'bytes');

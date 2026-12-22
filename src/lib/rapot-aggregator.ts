import { createClient } from '@/lib/supabase/server';
import { computeEffectivePages, formatPageSet, getDefaultPreviousClassNilai } from '@/lib/range-parser';
import { getBulanUpperFromDate } from '@/lib/wa-template';
import type {
  KurikulumKelas,
  KurikulumKitab,
  KurikulumMateri,
  PonpesSettings,
  Santri,
  StaffMember
} from '@/types/db';

export interface AggregatedKelasSection {
  id: string;
  judul: string;
  tipe: 'khatam' | 'huruf';
  kolomNilai: string;
  posisiKanan: boolean;
  splitAt: number | null;
  items: Array<{
    id: string;
    nama: string;
    kitabId: string | null;
    pageStart: number | null;
    pageEnd: number | null;
  }>;
}

export interface AggregatedKelasDef {
  id: string;
  nama: string;
  labelFile: string;
  judulLaporan: string;
  bulanAbsensi: string[];
  adaCatatanWali: boolean;
  sections: AggregatedKelasSection[];
}

export interface AggregatedKurikulum {
  alquran: {
    id: string;
    nama: string;
    judulLembar: string;
    totalHalaman: number;
    keterangan: string;
  };
  kelas: AggregatedKelasDef[];
  kitab: Array<{
    id: string;
    kelasId: string | null;
    nama: string;
    judulLembar: string;
    totalHalaman: number;
  }>;
}

export interface EffectiveKitabSummary {
  kitabId: string;
  totalHalaman: number;
  manualExpr: string;
  excludeExpr: string;
  attendedRanges: string[];
  completedNambalRanges: string[];
  pendingNambalCount: number;
  effectiveExpr: string;
  filledCount: number;
  percent: number;
  khatam: boolean;
}

export interface AggregatedRapotData {
  settings: PonpesSettings;
  kurikulum: AggregatedKurikulum;
  santri: {
    id: string;
    namaSantri: string;
    namaPanggilan: string;
    nis: string;
    kelasAktif: string;
    waliPamong: string;
    waliTtdDataUrl: string;
    catatanKhusus: string;
    biodata: Record<string, string | undefined>;
    kelasData: Record<
      string,
      {
        aktif: boolean;
        tglMasuk: string;
        waliPamong: string;
        waliTtdDataUrl: string;
        catatanWali: string;
        nilai: Record<string, string>;
        absensi: Record<string, { alfa: string; izin: string; sakit: string; sambang: string }>;
      }
    >;
    pantauMakna: Record<string, string>;
  };
  kitabBreakdown: Record<string, EffectiveKitabSummary>;
}

export function buildKurikulumStructure(
  kelasRows: KurikulumKelas[],
  kitabRows: KurikulumKitab[],
  materiRows: KurikulumMateri[]
): AggregatedKurikulum {
  const alquranRow = kitabRows.find((k) => k.is_alquran || k.id === 'alquran');
  const sortedKelas = [...kelasRows].sort((a, b) => a.urutan - b.urutan);
  const sortedKitab = [...kitabRows]
    .filter((k) => !k.is_alquran && k.id !== 'alquran')
    .sort((a, b) => a.urutan - b.urutan);

  const kelas: AggregatedKelasDef[] = sortedKelas.map((k) => {
    const km = materiRows
      .filter((m) => m.kelas_id === k.id)
      .sort((a, b) => a.urutan - b.urutan);
    const secMap = new Map<string, AggregatedKelasSection>();
    for (const m of km) {
      let sec = secMap.get(m.section_id);
      if (!sec) {
        sec = {
          id: m.section_id,
          judul: m.section_judul,
          tipe: m.section_tipe,
          kolomNilai: m.kolom_nilai || 'KETERANGAN',
          posisiKanan: m.posisi_kanan,
          splitAt: m.split_at,
          items: []
        };
        secMap.set(m.section_id, sec);
      }
      sec.items.push({
        id: m.id,
        nama: m.nama,
        kitabId: m.kitab_id,
        pageStart: m.page_start,
        pageEnd: m.page_end
      });
    }
    return {
      id: k.id,
      nama: k.nama,
      labelFile: k.label_file,
      judulLaporan: k.judul_laporan,
      bulanAbsensi: k.bulan_absensi || [],
      adaCatatanWali: k.ada_catatan_wali,
      sections: Array.from(secMap.values())
    };
  });

  return {
    alquran: {
      id: 'alquran',
      nama: alquranRow?.nama || "Al-Qur'an",
      judulLembar: alquranRow?.judul_lembar || "LEMBAR PANTAU MAKNA AL-QUR'AN",
      totalHalaman: alquranRow?.total_halaman || 606,
      keterangan: 'KET : Arsirlah kolom halaman yang telah diisi'
    },
    kelas,
    kitab: sortedKitab.map((kb) => ({
      id: kb.id,
      kelasId: kb.kelas_id,
      nama: kb.nama,
      judulLembar: kb.judul_lembar,
      totalHalaman: kb.total_halaman
    }))
  };
}

export async function aggregateSantriRapot(santriId: string): Promise<AggregatedRapotData | null> {
  const supabase = await createClient();

  const [
    settingsRes,
    kelasRes,
    kitabRes,
    materiRes,
    staffRes,
    santriRes,
    riwayatRes,
    nilaiRes,
    maknaRes,
    absManualRes,
    absSesiRes,
    nambalRes
  ] = await Promise.all([
    supabase.from('ponpes_settings').select('*').eq('id', 'default').single(),
    supabase.from('kurikulum_kelas').select('*').order('urutan'),
    supabase.from('kurikulum_kitab').select('*').order('urutan'),
    supabase.from('kurikulum_materi').select('*').order('urutan'),
    supabase.from('staff').select('*'),
    supabase.from('santri').select('*').eq('id', santriId).single(),
    supabase.from('santri_kelas_riwayat').select('*').eq('santri_id', santriId),
    supabase.from('santri_nilai').select('*').eq('santri_id', santriId),
    supabase.from('santri_pantau_makna').select('*').eq('santri_id', santriId),
    supabase.from('absensi_bulanan_manual').select('*').eq('santri_id', santriId),
    supabase
      .from('absensi_sesi')
      .select(
        'status, sesi_pengajian!inner(id, tanggal, kelas_id, kitab_id, halaman_expr, hitung_absensi_rapot, jenis_kegiatan!inner(update_pantau_makna))'
      )
      .eq('santri_id', santriId),
    supabase.from('tanggungan_nambal').select('*').eq('santri_id', santriId)
  ]);

  if (santriRes.error || !santriRes.data) {
    return null;
  }

  const settings = settingsRes.data as PonpesSettings;
  const kelasRows = (kelasRes.data || []) as KurikulumKelas[];
  const kitabRows = (kitabRes.data || []) as KurikulumKitab[];
  const materiRows = (materiRes.data || []) as KurikulumMateri[];
  const staffRows = (staffRes.data || []) as StaffMember[];
  const santri = santriRes.data as Santri;

  const staffMap = new Map<string, StaffMember>();
  staffRows.forEach((st) => staffMap.set(st.id, st));

  const kurikulum = buildKurikulumStructure(kelasRows, kitabRows, materiRows);

  const mainWali = santri.wali_pamong_id ? staffMap.get(santri.wali_pamong_id) : undefined;
  const waliDisplayName = mainWali?.nama_singkat || '';
  const waliTtd = mainWali?.ttd_data_url || '';

  // Collect attended ranges & monthly auto-attendance from sesi_pengajian
  const attendedByKitab = new Map<string, string[]>();
  const autoAbsensi = new Map<string, { alfa: number; izin: number; sakit: number; sambang: number }>();

  type AbsSesiJoined = {
    status: string;
    sesi_pengajian: {
      id: string;
      tanggal: string;
      kelas_id: string | null;
      kitab_id: string | null;
      halaman_expr: string;
      hitung_absensi_rapot: boolean;
      jenis_kegiatan: { update_pantau_makna: boolean };
    };
  };

  for (const row of (absSesiRes.data || []) as unknown as AbsSesiJoined[]) {
    const sesi = row.sesi_pengajian;
    if (!sesi) continue;

    // 1. Update Pantau Makna when present & activity updates makna
    if (
      row.status === 'hadir' &&
      sesi.jenis_kegiatan?.update_pantau_makna &&
      sesi.kitab_id &&
      sesi.halaman_expr
    ) {
      const list = attendedByKitab.get(sesi.kitab_id) || [];
      list.push(sesi.halaman_expr);
      attendedByKitab.set(sesi.kitab_id, list);
    }

    // 2. Accumulate monthly report attendance (Pulang -> Sambang) per session
    if (sesi.hitung_absensi_rapot && row.status !== 'hadir') {
      const bulan = getBulanUpperFromDate(sesi.tanggal);
      const targetKelas = sesi.kelas_id || santri.kelas_aktif_id;
      const key = `${targetKelas}::${bulan}`;
      const bucket = autoAbsensi.get(key) || { alfa: 0, izin: 0, sakit: 0, sambang: 0 };
      if (row.status === 'alfa') bucket.alfa += 1;
      else if (row.status === 'izin') bucket.izin += 1;
      else if (row.status === 'sakit') bucket.sakit += 1;
      else if (row.status === 'pulang') bucket.sambang += 1;
      autoAbsensi.set(key, bucket);
    }
  }

  // Collect completed & pending tanggungan nambal
  const completedNambalByKitab = new Map<string, string[]>();
  const pendingNambalCountByKitab = new Map<string, number>();
  for (const n of nambalRes.data || []) {
    if (n.status === 'selesai' && n.kitab_id && n.halaman_expr) {
      const list = completedNambalByKitab.get(n.kitab_id) || [];
      list.push(n.halaman_expr);
      completedNambalByKitab.set(n.kitab_id, list);
    } else if (n.status === 'belum' && n.kitab_id) {
      pendingNambalCountByKitab.set(
        n.kitab_id,
        (pendingNambalCountByKitab.get(n.kitab_id) || 0) + 1
      );
    }
  }

  const manualMaknaMap = new Map<string, { manual_expr: string; exclude_expr: string }>();
  for (const m of maknaRes.data || []) {
    manualMaknaMap.set(m.kitab_id, {
      manual_expr: m.manual_expr || '',
      exclude_expr: m.exclude_expr || ''
    });
  }

  const pantauMakna: Record<string, string> = {};
  const kitabBreakdown: Record<string, EffectiveKitabSummary> = {};
  for (const kb of kitabRows) {
    const manual = manualMaknaMap.get(kb.id);
    const attendedRanges = attendedByKitab.get(kb.id) || [];
    const completedNambalRanges = completedNambalByKitab.get(kb.id) || [];
    const eff = computeEffectivePages({
      maxPages: kb.total_halaman,
      manualExpr: manual?.manual_expr || '',
      excludeExpr: manual?.exclude_expr || '',
      attendedRanges,
      completedNambalRanges
    });
    pantauMakna[kb.id] = eff.formatted || formatPageSet(eff.pages, kb.total_halaman);
    kitabBreakdown[kb.id] = {
      kitabId: kb.id,
      totalHalaman: kb.total_halaman,
      manualExpr: manual?.manual_expr || '',
      excludeExpr: manual?.exclude_expr || '',
      attendedRanges,
      completedNambalRanges,
      pendingNambalCount: pendingNambalCountByKitab.get(kb.id) || 0,
      effectiveExpr: eff.formatted,
      filledCount: eff.pages.size,
      percent: eff.percent,
      khatam: eff.khatam
    };
  }

  // Assemble kelasData
  const riwayatRows = (riwayatRes.data || []) as Array<{
    kelas_id: string;
    aktif: boolean;
    tgl_masuk: string;
    wali_pamong_id: string | null;
    catatan_wali: string;
  }>;
  const riwayatMap = new Map<string, (typeof riwayatRows)[number]>();
  for (const r of riwayatRows) riwayatMap.set(r.kelas_id, r);

  const absManualMap = new Map<string, { alfa: number; izin: number; sakit: number; sambang: number }>();
  for (const a of absManualRes.data || []) {
    absManualMap.set(`${a.kelas_id}::${a.bulan.toUpperCase()}`, {
      alfa: a.alfa || 0,
      izin: a.izin || 0,
      sakit: a.sakit || 0,
      sambang: a.sambang || 0
    });
  }

  const nilaiByKelas = new Map<string, Record<string, string>>();
  for (const n of nilaiRes.data || []) {
    const map = nilaiByKelas.get(n.kelas_id) || {};
    map[n.materi_id] = n.nilai || '';
    nilaiByKelas.set(n.kelas_id, map);
  }

  const kelasOrder = kurikulum.kelas.map((item) => item.id);
  const kelasData: AggregatedRapotData['santri']['kelasData'] = {};
  for (const k of kurikulum.kelas) {
    const riw = riwayatMap.get(k.id);
    const kWali = riw?.wali_pamong_id ? staffMap.get(riw.wali_pamong_id) : mainWali;
    const absensiObj: Record<string, { alfa: string; izin: string; sakit: string; sambang: string }> = {};
    for (const bulan of k.bulanAbsensi) {
      const key = `${k.id}::${bulan.toUpperCase()}`;
      const man = absManualMap.get(key) || { alfa: 0, izin: 0, sakit: 0, sambang: 0 };
      const aut = autoAbsensi.get(key) || { alfa: 0, izin: 0, sakit: 0, sambang: 0 };
      const alfa = man.alfa + aut.alfa;
      const izin = man.izin + aut.izin;
      const sakit = man.sakit + aut.sakit;
      const sambang = man.sambang + aut.sambang;
      absensiObj[bulan] = {
        alfa: alfa > 0 ? String(alfa) : '',
        izin: izin > 0 ? String(izin) : '',
        sakit: sakit > 0 ? String(sakit) : '',
        sambang: sambang > 0 ? String(sambang) : ''
      };
    }

    const resolvedNilai: Record<string, string> = { ...(nilaiByKelas.get(k.id) || {}) };
    for (const sec of k.sections) {
      for (const item of sec.items) {
        if (!resolvedNilai[item.id] || !resolvedNilai[item.id].trim()) {
          const defVal = getDefaultPreviousClassNilai({
            kelasOrder,
            activeKelasId: santri.kelas_aktif_id,
            targetKelasId: k.id,
            sectionTipe: sec.tipe,
            kitabId: item.kitabId
          });
          if (defVal) resolvedNilai[item.id] = defVal;
        }
      }
    }

    kelasData[k.id] = {
      aktif: riw ? riw.aktif !== false : true,
      tglMasuk: riw?.tgl_masuk || '',
      waliPamong: kWali?.nama_singkat || waliDisplayName,
      waliTtdDataUrl: kWali?.ttd_data_url || waliTtd,
      catatanWali: riw?.catatan_wali || '',
      nilai: resolvedNilai,
      absensi: absensiObj
    };
  }

  const biodata: Record<string, string | undefined> = {
    ...(santri.biodata || {}),
    jenisKelamin: santri.jenis_kelamin === 'P' ? 'Perempuan' : 'Laki-laki',
    tanggalMasuk: santri.tanggal_masuk || santri.biodata?.tanggalMasuk || ''
  };

  return {
    settings,
    kurikulum,
    santri: {
      id: santri.id,
      namaSantri: santri.nama_lengkap,
      namaPanggilan: santri.nama_panggilan,
      nis: santri.nis,
      kelasAktif: santri.kelas_aktif_id,
      waliPamong: waliDisplayName,
      waliTtdDataUrl: waliTtd,
      catatanKhusus: santri.catatan_khusus || '',
      biodata,
      kelasData,
      pantauMakna
    },
    kitabBreakdown
  };
}

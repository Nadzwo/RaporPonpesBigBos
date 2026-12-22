'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { computeEffectivePages, evaluateKhatamStatus, formatPageSet, getDefaultPreviousClassNilai, isAutoPantauMaknaMateri, parsePageRange } from '@/lib/range-parser';
import type { AggregatedRapotData } from '@/lib/rapot-aggregator';
import type { StaffRole } from '@/types/db';
import { formatTanggalIndo } from '@/lib/wa-template';
import { DownloadIcon } from '@/components/Icons';

type DetailTab = 'biodata' | 'nilai' | 'makna' | 'nambal';

export interface SantriNambalItem {
  id: string;
  kitab_id: string;
  halaman_expr: string;
  alasan_absen: 'alfa' | 'pulang' | 'sakit' | 'izin';
  status: 'belum' | 'selesai';
  kurikulum_kitab: { nama: string } | null;
  sesi_pengajian: { tanggal: string; sesi_waktu: string } | null;
}

export function SantriDetailClient({
  currentStaffRole,
  currentStaffId: _currentStaffId,
  data,
  waliList,
  rawSantriMeta,
  manualAbsensiMap,
  nambalItems
}: {
  currentStaffRole: StaffRole;
  currentStaffId: string;
  data: AggregatedRapotData;
  waliList: Array<{ id: string; nama_singkat: string }>;
  rawSantriMeta: {
    id: string;
    nis: string;
    nama_lengkap: string;
    nama_panggilan: string;
    jenis_kelamin: 'L' | 'P';
    kelas_aktif_id: string;
    wali_pamong_id: string | null;
    tanggal_masuk: string;
    status: 'aktif' | 'lulus' | 'pindah';
    biodata: Record<string, string | undefined>;
    catatan_khusus: string;
  };
  manualAbsensiMap: Record<string, { alfa: number; izin: number; sakit: number; sambang: number }>;
  nambalItems: SantriNambalItem[];
}) {
  const router = useRouter();
  const canEdit = true;
  void _currentStaffId;

  const [tab, setTab] = useState<DetailTab>('biodata');
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [saving, setSaving] = useState(false);

  function notify(text: string, tone: 'ok' | 'error' = 'ok') {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 4000);
  }

  // ----- Biodata State -----
  const [profile, setProfile] = useState(rawSantriMeta);
  const [bio, setBio] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(rawSantriMeta.biodata || {}).map(([k, v]) => [k, String(v || '')]))
  );

  async function saveBiodata(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/santri/${profile.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          santri: {
            ...profile,
            biodata: {
              ...bio,
              jenisKelamin: profile.jenis_kelamin === 'P' ? 'Perempuan' : 'Laki-laki',
              tanggalMasuk: profile.tanggal_masuk
            }
          }
        })
      });
      const json = await res.json();
      if (!res.ok) return notify(json.error || 'Gagal menyimpan biodata.', 'error');
      notify('Biodata santri berhasil disimpan.');
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const kelasOrder = data.kurikulum.kelas.map((k) => k.id);
  const getKelasLabel = (kelasId: string) =>
    data.kurikulum.kelas.find((k) => k.id === kelasId)?.labelFile || kelasId;

  async function handleNaikKelas() {
    const idx = kelasOrder.indexOf(profile.kelas_aktif_id);
    const next = kelasOrder[idx + 1];
    if (!next) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/santri/${profile.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'naik_kelas', target_kelas_id: next })
      });
      const json = await res.json();
      if (!res.ok) return notify(json.error || 'Gagal menaikkan kelas.', 'error');
      setProfile((p) => ({ ...p, kelas_aktif_id: next }));
      setNilaiDraft((prev) => {
        const updated: Record<string, Record<string, string>> = {};
        for (const k of data.kurikulum.kelas) {
          const cur = { ...(prev[k.id] || {}) };
          for (const sec of k.sections) {
            for (const item of sec.items) {
              if (!cur[item.id] || !cur[item.id].trim()) {
                const defVal = getDefaultPreviousClassNilai({
                  kelasOrder,
                  activeKelasId: next,
                  targetKelasId: k.id,
                  sectionTipe: sec.tipe,
                  kitabId: item.kitabId
                });
                if (defVal) cur[item.id] = defVal;
              }
            }
          }
          updated[k.id] = cur;
        }
        return updated;
      });
      notify(`Santri berhasil naik ke kelas ${getKelasLabel(next)}. Nilai default kelas sebelumnya otomatis disiapkan.`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  // ----- Nilai & Absensi State -----
  const [selectedKelasTab, setSelectedKelasTab] = useState(rawSantriMeta.kelas_aktif_id || 'bacaan');
  const activeKelasDef = data.kurikulum.kelas.find((k) => k.id === selectedKelasTab) || data.kurikulum.kelas[0];
  const [nilaiDraft, setNilaiDraft] = useState<Record<string, Record<string, string>>>(() => {
    const out: Record<string, Record<string, string>> = {};
    for (const k of data.kurikulum.kelas) {
      out[k.id] = { ...(data.santri.kelasData[k.id]?.nilai || {}) };
    }
    return out;
  });
  const [catatanWaliDraft, setCatatanWaliDraft] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const k of data.kurikulum.kelas) {
      out[k.id] = data.santri.kelasData[k.id]?.catatanWali || '';
    }
    return out;
  });
  const [tglMasukKelasDraft, setTglMasukKelasDraft] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const k of data.kurikulum.kelas) {
      out[k.id] = data.santri.kelasData[k.id]?.tglMasuk || '';
    }
    return out;
  });
  const [absManDraft, setAbsManDraft] = useState(manualAbsensiMap);

  async function saveNilaiKelas() {
    if (!activeKelasDef) return;
    setSaving(true);
    try {
      const kId = activeKelasDef.id;
      const kitabLinkedIds = new Set(
        activeKelasDef.sections
          .flatMap((s) => s.items)
          .filter((i) => isAutoPantauMaknaMateri(kId, i.kitabId))
          .map((i) => i.id)
      );
      const nilaiItems = Object.entries(nilaiDraft[kId] || {})
        .filter(([materi_id]) => !kitabLinkedIds.has(materi_id))
        .map(([materi_id, nilai]) => ({
          kelas_id: kId,
          materi_id,
          nilai
        }));
      const absItems = activeKelasDef.bulanAbsensi.map((bln) => {
        const key = `${kId}::${bln.toUpperCase()}`;
        const row = absManDraft[key] || { alfa: 0, izin: 0, sakit: 0, sambang: 0 };
        return { kelas_id: kId, bulan: bln, ...row };
      });
      const res = await fetch(`/api/santri/${profile.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          riwayat: {
            kelas_id: kId,
            aktif: true,
            tgl_masuk: tglMasukKelasDraft[kId] || '',
            wali_pamong_id: profile.wali_pamong_id,
            catatan_wali: catatanWaliDraft[kId] || ''
          },
          nilai: nilaiItems,
          absensi_manual: absItems
        })
      });
      const json = await res.json();
      if (!res.ok) return notify(json.error || 'Gagal menyimpan nilai.', 'error');
      notify(`Nilai & absensi kelas ${activeKelasDef.labelFile} disimpan.`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  // ----- Pantau Makna Interactive Grid -----
  const allKitabOptions = useMemo(() => {
    return [
      {
        id: 'alquran',
        nama: "Al-Qur'an (Juz 1-30)",
        totalHalaman: data.kurikulum.alquran.totalHalaman,
        kelasId: null as string | null,
        isAlquran: true
      },
      ...data.kurikulum.kitab.map((k) => ({
        id: k.id,
        nama: k.nama,
        totalHalaman: k.totalHalaman,
        kelasId: k.kelasId,
        isAlquran: false
      }))
    ];
  }, [data.kurikulum]);

  const kitabClassFilterOptions = useMemo(() => {
    const classIdsWithKitab = Array.from(
      new Set(
        data.kurikulum.kitab
          .map((k) => k.kelasId)
          .filter((id): id is string => Boolean(id))
      )
    );
    classIdsWithKitab.sort((a, b) => kelasOrder.indexOf(a) - kelasOrder.indexOf(b));
    return [
      { key: 'semua', label: 'Semua', count: allKitabOptions.length },
      { key: 'alquran', label: "Al-Qur'an", count: allKitabOptions.filter((kb) => kb.isAlquran).length },
      ...classIdsWithKitab.map((cid) => ({
        key: cid,
        label: getKelasLabel(cid),
        count: allKitabOptions.filter((kb) => kb.isAlquran || kb.kelasId === cid).length
      }))
    ];
  }, [data.kurikulum.kitab, allKitabOptions, kelasOrder]);

  const [kitabKelasFilter, setKitabKelasFilter] = useState<string>(() => {
    const hasActiveClassKitab = data.kurikulum.kitab.some(
      (k) => k.kelasId === rawSantriMeta.kelas_aktif_id
    );
    return hasActiveClassKitab ? rawSantriMeta.kelas_aktif_id : 'semua';
  });
  const [kitabSearch, setKitabSearch] = useState('');

  function filterKitabs(kelasFilter: string, searchQuery: string) {
    const q = searchQuery.trim().toLowerCase();
    return allKitabOptions.filter((kb) => {
      if (kelasFilter === 'alquran') {
        if (!kb.isAlquran) return false;
      } else if (kelasFilter !== 'semua') {
        if (!kb.isAlquran && kb.kelasId !== kelasFilter) return false;
      }
      if (q) {
        return kb.nama.toLowerCase().includes(q) || kb.id.toLowerCase().includes(q);
      }
      return true;
    });
  }

  const filteredKitabOptions = useMemo(
    () => filterKitabs(kitabKelasFilter, kitabSearch),
    [allKitabOptions, kitabKelasFilter, kitabSearch]
  );

  const [selectedKitabId, setSelectedKitabId] = useState('alquran');
  const [breakdownState, setBreakdownState] = useState(data.kitabBreakdown);
  const currentBreakdown = breakdownState[selectedKitabId];
  const currentKitabMeta = allKitabOptions.find((k) => k.id === selectedKitabId) || allKitabOptions[0];

  const [manualExprInput, setManualExprInput] = useState(currentBreakdown?.manualExpr || '');
  const [excludeExprInput, setExcludeExprInput] = useState(currentBreakdown?.excludeExpr || '');
  const draggingRef = useRef<{ active: boolean; mode: 'add' | 'remove' }>({ active: false, mode: 'add' });

  function selectKitab(id: string) {
    setSelectedKitabId(id);
    const bd = breakdownState[id];
    setManualExprInput(bd?.manualExpr || '');
    setExcludeExprInput(bd?.excludeExpr || '');
  }

  function handleFilterKelasChange(nextFilter: string) {
    setKitabKelasFilter(nextFilter);
    const nextList = filterKitabs(nextFilter, kitabSearch);
    if (nextList.length > 0 && !nextList.some((kb) => kb.id === selectedKitabId)) {
      selectKitab(nextList[0].id);
    }
  }

  function handleKitabSearchChange(nextSearch: string) {
    setKitabSearch(nextSearch);
    const nextList = filterKitabs(kitabKelasFilter, nextSearch);
    if (nextList.length > 0 && !nextList.some((kb) => kb.id === selectedKitabId)) {
      selectKitab(nextList[0].id);
    }
  }

  function jumpToKitab(id: string) {
    const meta = allKitabOptions.find((k) => k.id === id);
    setKitabSearch('');
    setKitabKelasFilter(meta?.kelasId || 'semua');
    selectKitab(id);
    setTab('makna');
  }

  const effectivePreview = useMemo(() => {
    return computeEffectivePages({
      maxPages: currentKitabMeta.totalHalaman,
      manualExpr: manualExprInput,
      excludeExpr: excludeExprInput,
      attendedRanges: currentBreakdown?.attendedRanges || [],
      completedNambalRanges: currentBreakdown?.completedNambalRanges || []
    });
  }, [currentKitabMeta.totalHalaman, manualExprInput, excludeExprInput, currentBreakdown]);

  function togglePageInManual(pageNum: number, mode?: 'add' | 'remove') {
    if (!canEdit) return;
    const manualSet = parsePageRange(manualExprInput, currentKitabMeta.totalHalaman);
    const nextMode = mode || (manualSet.has(pageNum) ? 'remove' : 'add');
    if (nextMode === 'add') manualSet.add(pageNum);
    else manualSet.delete(pageNum);
    setManualExprInput(formatPageSet(manualSet, currentKitabMeta.totalHalaman));
    return nextMode;
  }

  async function savePantauMakna() {
    setSaving(true);
    try {
      const res = await fetch(`/api/santri/${profile.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pantau_makna: {
            kitab_id: selectedKitabId,
            manual_expr: manualExprInput,
            exclude_expr: excludeExprInput
          }
        })
      });
      const json = await res.json();
      if (!res.ok) return notify(json.error || 'Gagal menyimpan pantau makna.', 'error');
      setBreakdownState((prev) => ({
        ...prev,
        [selectedKitabId]: {
          ...prev[selectedKitabId],
          manualExpr: manualExprInput,
          excludeExpr: excludeExprInput,
          effectiveExpr: effectivePreview.formatted,
          filledCount: effectivePreview.pages.size,
          percent: effectivePreview.percent,
          khatam: effectivePreview.khatam
        }
      }));
      notify(`Pantau Makna ${currentKitabMeta.nama} disimpan.`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  // ----- Nambal tab -----
  const [nambalRows, setNambalRows] = useState(nambalItems);
  async function toggleNambal(row: SantriNambalItem) {
    const nextStatus = row.status === 'selesai' ? 'belum' : 'selesai';
    const res = await fetch(`/api/nambal/${row.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus })
    });
    if (!res.ok) return notify('Gagal memperbarui status nambal.', 'error');
    setNambalRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: nextStatus } : r)));
    notify(nextStatus === 'selesai' ? 'Nambal selesai, halaman terarsir otomatis.' : 'Dikembalikan ke belum selesai.');
    router.refresh();
  }

  const nextKelasIdx = kelasOrder.indexOf(profile.kelas_aktif_id);
  const nextKelasId = nextKelasIdx >= 0 ? kelasOrder[nextKelasIdx + 1] : undefined;
  const isAdmin = currentStaffRole === 'admin';
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        setShowDeleteModal(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleting]);

  async function handleDeleteSantri() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/santri/${encodeURIComponent(profile.id)}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal menghapus santri.', 'error');
        return;
      }
      router.push('/santri');
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header Summary */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[var(--border-soft)]">
        <div>
          <Link href="/santri" className="text-sm font-semibold text-[var(--green)] no-underline hover:underline">
            &larr; Kembali ke Daftar Santri
          </Link>
          <h1 className="page-title mt-1">{profile.nama_lengkap}</h1>
          <p className="page-subtitle">
            Panggilan: {profile.nama_panggilan} | Kelas Aktif:{' '}
            <strong>{getKelasLabel(profile.kelas_aktif_id)}</strong>
            {bio.kelasSekolah ? ` (Kls ${bio.kelasSekolah})` : ''} | Wali:{' '}
            <strong>{data.santri.waliPamong || '-'}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/santri/${profile.id}/print`} target="_blank" className="btn-secondary">
            Preview Cetak
          </Link>
          <a href={`/api/pdf/${encodeURIComponent(profile.id)}`} className="btn-primary">
            <DownloadIcon size={18} />
            <span>Unduh PDF Rapot</span>
          </a>
        </div>
      </section>

      {!canEdit ? (
        <div role="status" className="p-3 rounded-[6px] bg-[var(--surface-subtle)] border border-[var(--border-soft)] text-sm text-[var(--ink-muted)]">
          Mode Lihat Saja. Hanya Admin atau Wali Pamong santri ini yang dapat mengubah biodata, nilai, dan arsir manual.
        </div>
      ) : null}

      {/* Tabs */}
      <div role="tablist" aria-label="Detail santri" className="flex flex-wrap gap-2 border-b border-[var(--border-soft)] pb-2">
        {[
          { key: 'biodata' as DetailTab, label: 'Biodata & Naik Kelas' },
          { key: 'nilai' as DetailTab, label: 'Nilai & Absensi per Kelas' },
          { key: 'makna' as DetailTab, label: 'Pantau Makna Interaktif' },
          { key: 'nambal' as DetailTab, label: `Tanggungan Nambal (${nambalRows.filter((n) => n.status === 'belum').length})` }
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`min-h-[44px] px-4 rounded-[6px] text-sm font-semibold border ${
              tab === t.key
                ? 'bg-[var(--green)] text-white border-[var(--green)]'
                : 'bg-white text-[var(--ink)] border-[var(--border-soft)] hover:bg-[var(--surface-subtle)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Biodata & Naik Kelas */}
      {tab === 'biodata' ? (
        <form onSubmit={saveBiodata} className="card-ledger p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-soft)]">
            <h2 className="text-lg font-bold m-0">Identitas &amp; Biodata Santri</h2>
            {canEdit && nextKelasId ? (
              <button type="button" disabled={saving} onClick={handleNaikKelas} className="btn-secondary text-sm">
                Naikkan ke Kelas {getKelasLabel(nextKelasId)}
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="bd-nama" className="field-label">Nama Lengkap</label>
              <input id="bd-nama" disabled={!canEdit} value={profile.nama_lengkap} onChange={(e) => setProfile({ ...profile, nama_lengkap: e.target.value })} className="field-input" />
            </div>
            <div>
              <label htmlFor="bd-panggil" className="field-label">Nama Panggilan (WA)</label>
              <input id="bd-panggil" disabled={!canEdit} value={profile.nama_panggilan} onChange={(e) => setProfile({ ...profile, nama_panggilan: e.target.value })} className="field-input" />
            </div>
            <div>
              <label htmlFor="bd-nis" className="field-label">NIS</label>
              <input id="bd-nis" disabled={!canEdit} value={profile.nis} onChange={(e) => setProfile({ ...profile, nis: e.target.value })} className="field-input" />
            </div>
            <div>
              <label htmlFor="bd-jk" className="field-label">Jenis Kelamin</label>
              <select id="bd-jk" disabled={!canEdit} value={profile.jenis_kelamin} onChange={(e) => setProfile({ ...profile, jenis_kelamin: e.target.value as 'L' | 'P' })} className="field-select">
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </div>
            <div>
              <label htmlFor="bd-kelas" className="field-label">Kelas Aktif</label>
              <select id="bd-kelas" disabled={!canEdit} value={profile.kelas_aktif_id} onChange={(e) => setProfile({ ...profile, kelas_aktif_id: e.target.value })} className="field-select">
                {data.kurikulum.kelas.map((k) => <option key={k.id} value={k.id}>{k.labelFile}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="bd-kls-sekolah" className="field-label">Kelas Sekolah</label>
              <input id="bd-kls-sekolah" disabled={!canEdit} value={bio.kelasSekolah || ''} onChange={(e) => setBio({ ...bio, kelasSekolah: e.target.value })} className="field-input" placeholder="Mis. 7, 8, 9, 10, 11, 12" />
            </div>
            <div>
              <label htmlFor="bd-wali" className="field-label">Wali Pamong</label>
              <select id="bd-wali" disabled={!canEdit} value={profile.wali_pamong_id || ''} onChange={(e) => setProfile({ ...profile, wali_pamong_id: e.target.value || null })} className="field-select">
                <option value="">-- Pilih Wali --</option>
                {waliList.map((w) => <option key={w.id} value={w.id}>{w.nama_singkat}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="bd-tgl" className="field-label">Tanggal Masuk Pondok</label>
              <input id="bd-tgl" disabled={!canEdit} value={profile.tanggal_masuk} onChange={(e) => setProfile({ ...profile, tanggal_masuk: e.target.value })} className="field-input" />
            </div>
            <div>
              <label htmlFor="bd-status" className="field-label">Status Santri</label>
              <select id="bd-status" disabled={!canEdit} value={profile.status} onChange={(e) => setProfile({ ...profile, status: e.target.value as 'aktif' | 'lulus' | 'pindah' })} className="field-select">
                <option value="aktif">Aktif</option>
                <option value="lulus">Lulus</option>
                <option value="pindah">Pindah</option>
              </select>
            </div>
            <div>
              <label htmlFor="bd-wa" className="field-label">No. WA Orang Tua / Wali</label>
              <input id="bd-wa" disabled={!canEdit} value={bio.noWaWali || ''} onChange={(e) => setBio({ ...bio, noWaWali: e.target.value })} className="field-input" />
            </div>
            <div>
              <label htmlFor="bd-goldar" className="field-label">Golongan Darah</label>
              <input id="bd-goldar" disabled={!canEdit} value={bio.golonganDarah || ''} onChange={(e) => setBio({ ...bio, golonganDarah: e.target.value })} className="field-input" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bd-ayah" className="field-label">Nama Ayah</label>
              <input id="bd-ayah" disabled={!canEdit} value={bio.namaAyah || ''} onChange={(e) => setBio({ ...bio, namaAyah: e.target.value })} className="field-input" />
            </div>
            <div>
              <label htmlFor="bd-ibu" className="field-label">Nama Ibu</label>
              <input id="bd-ibu" disabled={!canEdit} value={bio.namaIbu || ''} onChange={(e) => setBio({ ...bio, namaIbu: e.target.value })} className="field-input" />
            </div>
            <div>
              <label htmlFor="bd-alamat" className="field-label">Alamat Rumah</label>
              <input id="bd-alamat" disabled={!canEdit} value={bio.alamatRumah || ''} onChange={(e) => setBio({ ...bio, alamatRumah: e.target.value })} className="field-input" />
            </div>
            <div>
              <label htmlFor="bd-sah" className="field-label">Tanggal Pengesahan Rapot</label>
              <input id="bd-sah" disabled={!canEdit} value={bio.tanggalPengesahan || ''} onChange={(e) => setBio({ ...bio, tanggalPengesahan: e.target.value })} className="field-input" placeholder="Mis. 26 Desember 2026" />
            </div>
          </div>

          <div>
            <label htmlFor="bd-catatan" className="field-label">Catatan Khusus Santri (Halaman 04 Rapot)</label>
            <textarea id="bd-catatan" disabled={!canEdit} value={profile.catatan_khusus} onChange={(e) => setProfile({ ...profile, catatan_khusus: e.target.value })} className="field-textarea" />
          </div>

          {canEdit ? (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? 'Menyimpan...' : 'Simpan Biodata'}
              </button>
              {isAdmin ? (
                <button
                  type="button"
                  disabled={saving || deleting}
                  onClick={() => setShowDeleteModal(true)}
                  className="btn-danger"
                >
                  Hapus Santri
                </button>
              ) : null}
            </div>
          ) : null}
        </form>
      ) : null}

      {/* Tab 2: Nilai & Absensi per Kelas */}
      {tab === 'nilai' && activeKelasDef ? (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {data.kurikulum.kelas.map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => setSelectedKelasTab(k.id)}
                className={`min-h-[40px] px-4 rounded-[6px] text-sm font-semibold border ${
                  selectedKelasTab === k.id
                    ? 'bg-[var(--green-tint)] text-[var(--green-hover)] border-[var(--green)]'
                    : 'bg-white text-[var(--ink)] border-[var(--border-soft)]'
                }`}
              >
                {k.labelFile}
              </button>
            ))}
          </div>

          <section className="card-ledger p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold m-0">Kelas {activeKelasDef.nama}</h2>
                <p className="text-xs text-[var(--ink-muted)] mt-1 m-0">
                  {activeKelasDef.sections.some((s) =>
                    s.items.some((i) => isAutoPantauMaknaMateri(activeKelasDef.id, i.kitabId))
                  )
                    ? 'Materi Pokok kelas Lambatan ke atas otomatis mengikuti progres Pantau Makna (0 hal = Belum dikaji, sebagian = Belum Khatam, penuh = Khatam) dan tidak bisa diisi manual.'
                    : 'Status materi pada kelas ini diisi manual sesuai pencapaian santri.'}
                  {kelasOrder.indexOf(profile.kelas_aktif_id) > 0 &&
                  kelasOrder.indexOf(activeKelasDef.id) >= 0 &&
                  kelasOrder.indexOf(activeKelasDef.id) < kelasOrder.indexOf(profile.kelas_aktif_id)
                    ? ' Kelas sebelumnya: status materi non-kitab yang kosong otomatis terisi default KHATAM dan nilai huruf B (tetap bisa diubah lalu disimpan). Materi Pokok berkitab tetap mengikuti Pantau Makna.'
                    : ''}
                </p>
              </div>
              <div className="w-full sm:w-56">
                <label htmlFor="kls-tgl" className="field-label">Tgl Masuk Kelas</label>
                <input
                  id="kls-tgl"
                  disabled={!canEdit}
                  value={tglMasukKelasDraft[activeKelasDef.id] || ''}
                  onChange={(e) => setTglMasukKelasDraft({ ...tglMasukKelasDraft, [activeKelasDef.id]: e.target.value })}
                  className="field-input"
                />
              </div>
            </div>

            {activeKelasDef.sections.map((sec) => (
              <div key={sec.id} className="border border-[var(--border-soft)] rounded-[8px] overflow-hidden">
                <div className="px-4 py-2.5 bg-[var(--surface-subtle)] font-bold text-sm">
                  {sec.judul}
                </div>
                <div className="table-scroll">
                  <table className="ledger-table">
                    <tbody>
                      {sec.items.map((item) => {
                        const currVal = nilaiDraft[activeKelasDef.id]?.[item.id] || '';
                        if (isAutoPantauMaknaMateri(activeKelasDef.id, item.kitabId) && item.kitabId) {
                          const linkedKitabId = item.kitabId;
                          const bd = breakdownState[linkedKitabId];
                          const totalHalaman =
                            bd?.totalHalaman ||
                            (linkedKitabId === 'alquran'
                              ? data.kurikulum.alquran.totalHalaman
                              : data.kurikulum.kitab.find((k) => k.id === linkedKitabId)?.totalHalaman || 0);
                          const start = item.pageStart || 1;
                          const end = item.pageEnd || totalHalaman;
                          const set = parsePageRange(bd?.effectiveExpr, totalHalaman);
                          const evalRes = evaluateKhatamStatus(set, start, end);
                          const badgeClass =
                            evalRes.status === 'KHATAM'
                              ? 'status-hadir'
                              : evalRes.status === 'BELUM KHATAM'
                                ? 'status-pulang'
                                : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)] border border-[var(--border-soft)]';
                          const statusLabel = evalRes.status || 'Belum dikaji';
                          const actionLabel =
                            evalRes.status === 'KHATAM'
                              ? 'Lihat Grid'
                              : evalRes.status === 'BELUM KHATAM'
                                ? 'Lengkapi'
                                : 'Isi Pantau Makna';
                          return (
                            <tr key={item.id}>
                              <td className="font-medium">{item.nama}</td>
                              <td style={{ minWidth: 250 }}>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className={`badge-status ${badgeClass}`}>
                                    {statusLabel}
                                  </span>
                                  {evalRes.total > 0 ? (
                                    <span className="text-xs text-[var(--ink-muted)]">
                                      ({evalRes.filled}/{evalRes.total} hal)
                                    </span>
                                  ) : null}
                                  <button
                                    type="button"
                                    onClick={() => jumpToKitab(linkedKitabId)}
                                    className="text-xs font-semibold text-[var(--green)] hover:text-[var(--green-hover)] underline underline-offset-2"
                                  >
                                    {actionLabel}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }
                        return (
                          <tr key={item.id}>
                            <td className="font-medium">{item.nama}</td>
                            <td style={{ width: 220 }}>
                              {sec.tipe === 'huruf' ? (
                                <select
                                  disabled={!canEdit}
                                  aria-label={`Nilai ${item.nama}`}
                                  value={currVal}
                                  onChange={(e) =>
                                    setNilaiDraft({
                                      ...nilaiDraft,
                                      [activeKelasDef.id]: {
                                        ...(nilaiDraft[activeKelasDef.id] || {}),
                                        [item.id]: e.target.value
                                      }
                                    })
                                  }
                                  className="field-select min-h-[38px] text-sm"
                                >
                                  <option value="">-- Belum dinilai --</option>
                                  <option value="A">A (Baik Sekali)</option>
                                  <option value="B">B (Baik)</option>
                                  <option value="C">C (Cukup)</option>
                                  <option value="D">D (Kurang)</option>
                                  <option value="E">E (Kurang Sekali)</option>
                                </select>
                              ) : (
                                <select
                                  disabled={!canEdit}
                                  aria-label={`Status ${item.nama}`}
                                  value={currVal}
                                  onChange={(e) =>
                                    setNilaiDraft({
                                      ...nilaiDraft,
                                      [activeKelasDef.id]: {
                                        ...(nilaiDraft[activeKelasDef.id] || {}),
                                        [item.id]: e.target.value
                                      }
                                    })
                                  }
                                  className="field-select min-h-[38px] text-sm"
                                >
                                  <option value="">-- Belum diisi --</option>
                                  <option value="KHATAM">KHATAM</option>
                                  <option value="BELUM KHATAM">BELUM KHATAM</option>
                                </select>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}

            {activeKelasDef.adaCatatanWali ? (
              <div>
                <label htmlFor="kls-cat" className="field-label">Catatan dan Saran Wali Kelas</label>
                <textarea
                  id="kls-cat"
                  disabled={!canEdit}
                  value={catatanWaliDraft[activeKelasDef.id] || ''}
                  onChange={(e) => setCatatanWaliDraft({ ...catatanWaliDraft, [activeKelasDef.id]: e.target.value })}
                  className="field-textarea"
                />
              </div>
            ) : null}

            {/* Monthly attendance override (rapelan) */}
            <div className="border border-[var(--border-soft)] rounded-[8px] overflow-hidden">
              <div className="px-4 py-2.5 bg-[var(--surface-subtle)]">
                <div className="font-bold text-sm">Absensi Bulanan Rapelan (Manual)</div>
                <div className="text-xs text-[var(--ink-muted)]">
                  Angka di bawah ini ditambahkan otomatis dengan total absensi dari sesi pengajian harian saat cetak PDF.
                </div>
              </div>
              <div className="table-scroll">
                <table className="ledger-table text-xs">
                  <thead>
                    <tr>
                      <th>Bulan</th>
                      <th>Alfa</th>
                      <th>Izin</th>
                      <th>Sakit</th>
                      <th>Sambang</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeKelasDef.bulanAbsensi.map((bln) => {
                      const key = `${activeKelasDef.id}::${bln.toUpperCase()}`;
                      const row = absManDraft[key] || { alfa: 0, izin: 0, sakit: 0, sambang: 0 };
                      return (
                        <tr key={bln}>
                          <td className="font-semibold">{bln}</td>
                          {(['alfa', 'izin', 'sakit', 'sambang'] as const).map((field) => (
                            <td key={field} style={{ width: 90 }}>
                              <input
                                type="number"
                                min={0}
                                disabled={!canEdit}
                                aria-label={`${field} bulan ${bln}`}
                                value={row[field] || ''}
                                onChange={(e) => {
                                  const v = Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0);
                                  setAbsManDraft({
                                    ...absManDraft,
                                    [key]: { ...row, [field]: v }
                                  });
                                }}
                                className="field-input min-h-[36px] px-2 text-xs"
                              />
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {canEdit ? (
              <div>
                <button type="button" disabled={saving} onClick={saveNilaiKelas} className="btn-primary">
                  {saving ? 'Menyimpan...' : `Simpan Nilai & Absensi ${activeKelasDef.labelFile}`}
                </button>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {/* Tab 3: Pantau Makna Interaktif */}
      {tab === 'makna' ? (
        <section className="card-ledger p-5 space-y-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {kitabClassFilterOptions.map((opt) => {
                const active = kitabKelasFilter === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleFilterKelasChange(opt.key)}
                    className={`min-h-[38px] px-3 rounded-[6px] text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-[var(--green)] text-white border-[var(--green)]'
                        : 'bg-white text-[var(--ink)] border-[var(--border-soft)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    {opt.label} ({opt.count})
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4">
                <label htmlFor="pm-search" className="field-label">Cari Kitab</label>
                <input
                  id="pm-search"
                  type="search"
                  value={kitabSearch}
                  onChange={(e) => handleKitabSearchChange(e.target.value)}
                  placeholder="Ketik nama kitab (mis. Khotbah, Faroidh, Sholah)..."
                  className="field-input"
                />
              </div>
              <div className="md:col-span-5">
                <label htmlFor="pm-kitab" className="field-label">
                  Pilih Al-Qur&apos;an / Kitab ({filteredKitabOptions.length})
                </label>
                <select
                  id="pm-kitab"
                  value={
                    filteredKitabOptions.some((kb) => kb.id === selectedKitabId)
                      ? selectedKitabId
                      : filteredKitabOptions[0]?.id || ''
                  }
                  onChange={(e) => {
                    if (e.target.value) selectKitab(e.target.value);
                  }}
                  disabled={filteredKitabOptions.length === 0}
                  className="field-select"
                >
                  {filteredKitabOptions.length === 0 ? (
                    <option value="">Tidak ada kitab ditemukan</option>
                  ) : (
                    filteredKitabOptions.map((kb) => {
                      const bd = breakdownState[kb.id];
                      return (
                        <option key={kb.id} value={kb.id}>
                          {kb.nama} ({bd?.filledCount || 0}/{kb.totalHalaman} hal - {bd?.percent || 0}%)
                        </option>
                      );
                    })
                  )}
                </select>
              </div>
              <div className="md:col-span-3 p-2.5 rounded-[6px] bg-[var(--yellow-tint)] border border-[#d4b100] text-sm font-bold text-center">
                {effectivePreview.pages.size} / {currentKitabMeta.totalHalaman} hal ({effectivePreview.percent}%)
              </div>
            </div>

            {kitabSearch.trim() && filteredKitabOptions.length > 0 ? (
              <div className="flex flex-wrap gap-1.5" aria-label="Hasil pencarian kitab">
                {filteredKitabOptions.map((kb) => {
                  const active = kb.id === selectedKitabId;
                  return (
                    <button
                      key={kb.id}
                      type="button"
                      onClick={() => selectKitab(kb.id)}
                      className={`min-h-[34px] px-2.5 rounded-[6px] text-xs font-semibold border ${
                        active
                          ? 'bg-[var(--green-tint)] text-[var(--green-hover)] border-[var(--green)]'
                          : 'bg-[var(--canvas)] text-[var(--ink)] border-[var(--border-soft)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      {kb.nama}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {filteredKitabOptions.length === 0 ? (
              <div className="p-3 rounded-[6px] bg-[var(--surface-subtle)] border border-[var(--border-soft)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                <span>Tidak ada kitab yang cocok dengan pencarian.</span>
                <button
                  type="button"
                  onClick={() => {
                    setKitabKelasFilter('semua');
                    setKitabSearch('');
                  }}
                  className="btn-secondary min-h-[34px] px-3 text-xs"
                >
                  Reset Filter
                </button>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pm-manual" className="field-label">Rentang Manual (rapelan / klik grid)</label>
              <input
                id="pm-manual"
                disabled={!canEdit}
                value={manualExprInput}
                onChange={(e) => setManualExprInput(e.target.value)}
                placeholder="Contoh: ALL atau 1-124 !60,61,62"
                className="field-input"
                style={{ fontFamily: 'ui-monospace, Consolas, monospace' }}
              />
            </div>
            <div>
              <label htmlFor="pm-excl" className="field-label">Pengecualian Halaman (opsional)</label>
              <input
                id="pm-excl"
                disabled={!canEdit}
                value={excludeExprInput}
                onChange={(e) => setExcludeExprInput(e.target.value)}
                placeholder="Contoh: 15, 22-24"
                className="field-input"
                style={{ fontFamily: 'ui-monospace, Consolas, monospace' }}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 items-center text-xs">
            <span className="badge-status" style={{ background: 'var(--yellow-grid)', color: 'var(--ink)' }}>
              Manual: {effectivePreview.manualPages.size}
            </span>
            <span className="badge-status status-hadir">
              Dari Sesi Ngaji: {effectivePreview.sessionPages.size}
            </span>
            <span className="badge-status status-izin">
              Dari Nambal Selesai: {effectivePreview.nambalPages.size}
            </span>
            {canEdit ? (
              <div className="flex gap-2 ml-auto">
                <button type="button" onClick={() => setManualExprInput('ALL')} className="btn-secondary min-h-[36px] text-xs px-3">
                  Tandai Semua
                </button>
                <button type="button" onClick={() => setManualExprInput('')} className="btn-secondary min-h-[36px] text-xs px-3">
                  Kosongkan Manual
                </button>
                <button type="button" disabled={saving} onClick={savePantauMakna} className="btn-primary min-h-[36px] text-xs px-4">
                  {saving ? 'Menyimpan...' : 'Simpan Kitab'}
                </button>
              </div>
            ) : null}
          </div>

          <div
            className="grid gap-1"
            style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(38px, 1fr))' }}
            onPointerUp={() => { draggingRef.current.active = false; }}
            onPointerLeave={() => { draggingRef.current.active = false; }}
          >
            {Array.from({ length: currentKitabMeta.totalHalaman }, (_, i) => i + 1).map((pageNum) => {
              let state: 'empty' | 'manual' | 'sesi' | 'nambal' | 'excluded' = 'empty';
              if (effectivePreview.excludedPages.has(pageNum)) state = 'excluded';
              else if (effectivePreview.nambalPages.has(pageNum)) state = 'nambal';
              else if (effectivePreview.sessionPages.has(pageNum)) state = 'sesi';
              else if (effectivePreview.manualPages.has(pageNum)) state = 'manual';

              return (
                <button
                  key={pageNum}
                  type="button"
                  data-state={state}
                  aria-label={`Halaman ${pageNum} (${state})`}
                  disabled={!canEdit}
                  className="makna-grid-cell"
                  onPointerDown={() => {
                    const mode = togglePageInManual(pageNum);
                    if (mode) draggingRef.current = { active: true, mode };
                  }}
                  onPointerEnter={() => {
                    if (draggingRef.current.active) {
                      togglePageInManual(pageNum, draggingRef.current.mode);
                    }
                  }}
                >
                  {pageNum}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Tab 4: Nambal Santri */}
      {tab === 'nambal' ? (
        <section className="card-ledger overflow-hidden">
          {nambalRows.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--ink-muted)]">
              Belum ada catatan tanggungan nambal untuk santri ini.
            </div>
          ) : (
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Kitab &amp; Halaman</th>
                    <th>Sesi Asal</th>
                    <th>Alasan</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {nambalRows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <div className="font-bold">{row.kurikulum_kitab?.nama || row.kitab_id}</div>
                        <div className="text-xs text-[var(--ink-muted)]">Hal. {row.halaman_expr}</div>
                      </td>
                      <td className="text-xs text-[var(--ink-muted)]">
                        {row.sesi_pengajian?.tanggal ? formatTanggalIndo(row.sesi_pengajian.tanggal) : ''} ({row.sesi_pengajian?.sesi_waktu || ''})
                      </td>
                      <td>
                        <span className={`badge-status status-${row.alasan_absen}`}>{row.alasan_absen.toUpperCase()}</span>
                      </td>
                      <td>
                        {row.status === 'selesai' ? (
                          <span className="badge-status status-hadir">Selesai</span>
                        ) : (
                          <span className="badge-status status-pulang">Belum</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => toggleNambal(row)}
                          className={row.status === 'selesai' ? 'btn-secondary min-h-[38px] text-xs px-3' : 'btn-primary min-h-[38px] text-xs px-3'}
                        >
                          {row.status === 'selesai' ? 'Batal Selesai' : 'Tandai Selesai'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {showDeleteModal ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="detail-del-title"
          onClick={() => { if (!deleting) setShowDeleteModal(false); }}
        >
          <div className="modal-panel max-w-md" onClick={(e) => e.stopPropagation()}>
            <h2 id="detail-del-title" className="text-lg font-bold m-0 mb-2">Hapus Santri Permanen?</h2>
            <p className="text-sm text-[var(--ink-muted)] m-0 mb-4 leading-relaxed">
              Anda akan menghapus <strong>{profile.nama_lengkap}</strong>. Seluruh data nilai, progres Pantau Makna, absensi, dan tanggungan nambal santri ini akan ikut terhapus permanen dan tidak bisa dikembalikan.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={deleting} onClick={() => setShowDeleteModal(false)} className="btn-secondary">
                Batal
              </button>
              <button type="button" disabled={deleting} onClick={handleDeleteSantri} className="btn-danger">
                {deleting ? 'Menghapus...' : 'Ya, Hapus Permanen'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div role="status" className="toast-banner" data-tone={toast.tone}>
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="text-white underline text-xs font-semibold shrink-0">
            Tutup
          </button>
        </div>
      ) : null}
    </div>
  );
}

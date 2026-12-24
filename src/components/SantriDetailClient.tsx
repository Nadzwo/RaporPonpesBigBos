'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  computeEffectivePages,
  evaluateKhatamStatus,
  formatPageSet,
  getDefaultPreviousClassNilai,
  isAutoPantauMaknaMateri,
  parsePageRange
} from '@/lib/range-parser';
import type { AggregatedRapotData } from '@/lib/rapot-aggregator';
import type { StaffRole } from '@/types/db';
import { formatTanggalIndo, parseDateToIso } from '@/lib/wa-template';
import { DownloadIcon } from '@/components/Icons';
import { ModalDialog } from '@/components/ModalDialog';
import { ToastRegion, useToast } from '@/components/ToastRegion';

export type DetailTab = 'nilai' | 'makna' | 'nambal' | 'biodata';

export interface SantriNambalItem {
  id: string;
  kitab_id: string;
  halaman_expr: string;
  alasan_absen: 'alfa' | 'pulang' | 'sakit' | 'izin';
  status: 'belum' | 'selesai';
  kurikulum_kitab: { nama: string } | null;
  sesi_pengajian: { tanggal: string; sesi_waktu: string } | null;
}

const STATE_LABELS: Record<'empty' | 'manual' | 'sesi' | 'nambal' | 'excluded', string> = {
  empty: 'belum ditandai',
  manual: 'terarsir manual',
  sesi: 'terarsir dari sesi ngaji',
  nambal: 'terarsir dari nambal selesai',
  excluded: 'dikecualikan'
};

const ALASAN_LABELS: Record<SantriNambalItem['alasan_absen'], string> = {
  alfa: 'Alfa',
  pulang: 'Pulang',
  sakit: 'Sakit',
  izin: 'Izin'
};

export function SantriDetailClient({
  currentStaffRole,
  initialTab = 'nilai',
  data,
  waliList,
  rawSantriMeta,
  manualAbsensiMap,
  nambalItems
}: {
  currentStaffRole: StaffRole;
  initialTab?: DetailTab;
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
  const isAdmin = currentStaffRole === 'admin';
  const { toast, notify, dismiss } = useToast(4500);

  const [tab, setTab] = useState<DetailTab>(initialTab);
  const [saving, setSaving] = useState(false);

  // ----- Biodata State -----
  const [profile, setProfile] = useState(rawSantriMeta);
  const [bio, setBio] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(rawSantriMeta.biodata || {}).map(([k, v]) => [k, String(v || '')]))
  );
  const [showNaikKelasModal, setShowNaikKelasModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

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
      if (!res.ok) {
        notify(json.error || 'Gagal menyimpan biodata.', 'error');
        return;
      }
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

  const nextKelasIdx = kelasOrder.indexOf(profile.kelas_aktif_id);
  const nextKelasId = nextKelasIdx >= 0 ? kelasOrder[nextKelasIdx + 1] : undefined;

  async function handleNaikKelas() {
    if (!nextKelasId) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/santri/${profile.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'naik_kelas', target_kelas_id: nextKelasId })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal menaikkan kelas.', 'error');
        return;
      }
      setProfile((p) => ({ ...p, kelas_aktif_id: nextKelasId }));
      setNilaiDraft((prev) => {
        const updated: Record<string, Record<string, string>> = {};
        for (const k of data.kurikulum.kelas) {
          const cur = { ...(prev[k.id] || {}) };
          for (const sec of k.sections) {
            for (const item of sec.items) {
              if (!cur[item.id] || !cur[item.id].trim()) {
                const defVal = getDefaultPreviousClassNilai({
                  kelasOrder,
                  activeKelasId: nextKelasId,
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
      setShowNaikKelasModal(false);
      notify(
        `Santri berhasil naik ke kelas ${getKelasLabel(nextKelasId)}. Nilai bawaan kelas sebelumnya otomatis disiapkan.`
      );
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setSaving(false);
    }
  }

  // ----- Nilai & Absensi State -----
  const [selectedKelasTab, setSelectedKelasTab] = useState(rawSantriMeta.kelas_aktif_id || 'bacaan');
  const activeKelasDef =
    data.kurikulum.kelas.find((k) => k.id === selectedKelasTab) || data.kurikulum.kelas[0];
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
  const [dirtyKelasIds, setDirtyKelasIds] = useState<string[]>([]);
  const dirtyKelasSet = useMemo(() => new Set(dirtyKelasIds), [dirtyKelasIds]);

  function markKelasDirty(kelasId: string) {
    setDirtyKelasIds((prev) => (prev.includes(kelasId) ? prev : [...prev, kelasId]));
  }

  async function saveNilaiKelas() {
    if (!activeKelasDef) return;
    const targetIds = Array.from(new Set([...dirtyKelasIds, activeKelasDef.id]));
    setSaving(true);
    const savedIds: string[] = [];
    try {
      for (const kId of targetIds) {
        const kDef = data.kurikulum.kelas.find((k) => k.id === kId);
        if (!kDef) continue;
        const kitabLinkedIds = new Set(
          kDef.sections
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
        const absItems = kDef.bulanAbsensi.map((bln) => {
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
        if (!res.ok) {
          setDirtyKelasIds((prev) => prev.filter((id) => !savedIds.includes(id)));
          notify(json.error || `Gagal menyimpan nilai kelas ${kDef.labelFile}.`, 'error');
          return;
        }
        savedIds.push(kId);
      }
      setDirtyKelasIds([]);
      notify(
        savedIds.length > 1
          ? `Nilai & absensi ${savedIds.length} kelas (${savedIds.map(getKelasLabel).join(', ')}) berhasil disimpan.`
          : `Nilai & absensi kelas ${activeKelasDef.labelFile} disimpan.`
      );
      router.refresh();
    } catch {
      setDirtyKelasIds((prev) => prev.filter((id) => !savedIds.includes(id)));
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const activeKelasHasManualAbsensi = useMemo(() => {
    if (!activeKelasDef) return false;
    return activeKelasDef.bulanAbsensi.some((bln) => {
      const key = `${activeKelasDef.id}::${bln.toUpperCase()}`;
      const row = absManDraft[key];
      if (!row) return false;
      return row.alfa > 0 || row.izin > 0 || row.sakit > 0 || row.sambang > 0;
    });
  }, [activeKelasDef, absManDraft]);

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

  // Sync breakdownState when router.refresh() brings fresh server props
  useEffect(() => {
    setBreakdownState(data.kitabBreakdown);
  }, [data.kitabBreakdown]);

  const currentBreakdown = breakdownState[selectedKitabId];
  const currentKitabMeta =
    allKitabOptions.find((k) => k.id === selectedKitabId) || allKitabOptions[0];

  const [manualExprInput, setManualExprInput] = useState(currentBreakdown?.manualExpr || '');
  const [excludeExprInput, setExcludeExprInput] = useState(currentBreakdown?.excludeExpr || '');

  const maknaDirty =
    manualExprInput !== (currentBreakdown?.manualExpr || '') ||
    excludeExprInput !== (currentBreakdown?.excludeExpr || '');

  const [pendingKitabSwitch, setPendingKitabSwitch] = useState<string | null>(null);

  // 2-Tap Range Mode + full unchunked page list
  const [rangeMode, setRangeMode] = useState(false);
  const [rangeAnchor, setRangeAnchor] = useState<number | null>(null);

  const allPageNumbers = useMemo(
    () => Array.from({ length: currentKitabMeta.totalHalaman }, (_, i) => i + 1),
    [currentKitabMeta.totalHalaman]
  );

  // Mouse-only drag painting with global pointerup/pointercancel cleanup
  const draggingRef = useRef<{ active: boolean; mode: 'add' | 'remove'; moved: boolean }>({
    active: false,
    mode: 'add',
    moved: false
  });

  useEffect(() => {
    function endDrag() {
      draggingRef.current.active = false;
    }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, []);

  function applySelectKitab(id: string) {
    setSelectedKitabId(id);
    const bd = breakdownState[id];
    setManualExprInput(bd?.manualExpr || '');
    setExcludeExprInput(bd?.excludeExpr || '');
    setRangeAnchor(null);
  }

  function requestSelectKitab(id: string) {
    if (id === selectedKitabId) return;
    if (maknaDirty) {
      setPendingKitabSwitch(id);
      return;
    }
    applySelectKitab(id);
  }

  function handleFilterKelasChange(nextFilter: string) {
    setKitabKelasFilter(nextFilter);
    const nextList = filterKitabs(nextFilter, kitabSearch);
    if (!maknaDirty && nextList.length > 0 && !nextList.some((kb) => kb.id === selectedKitabId)) {
      applySelectKitab(nextList[0].id);
    }
  }

  function handleKitabSearchChange(nextSearch: string) {
    setKitabSearch(nextSearch);
    const nextList = filterKitabs(kitabKelasFilter, nextSearch);
    if (!maknaDirty && nextList.length > 0 && !nextList.some((kb) => kb.id === selectedKitabId)) {
      applySelectKitab(nextList[0].id);
    }
  }

  function jumpToKitab(id: string) {
    const meta = allKitabOptions.find((k) => k.id === id);
    setKitabSearch('');
    setKitabKelasFilter(meta?.kelasId || 'semua');
    if (id !== selectedKitabId && maknaDirty) {
      setPendingKitabSwitch(id);
      setTab('makna');
      return;
    }
    applySelectKitab(id);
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
    const manualSet = parsePageRange(manualExprInput, currentKitabMeta.totalHalaman);
    const nextMode = mode || (manualSet.has(pageNum) ? 'remove' : 'add');
    if (nextMode === 'add') manualSet.add(pageNum);
    else manualSet.delete(pageNum);
    setManualExprInput(formatPageSet(manualSet, currentKitabMeta.totalHalaman));
    return nextMode;
  }

  function togglePageInExclude(pageNum: number, mode: 'add' | 'remove') {
    const exSet = parsePageRange(excludeExprInput, currentKitabMeta.totalHalaman);
    if (mode === 'add') exSet.add(pageNum);
    else exSet.delete(pageNum);
    setExcludeExprInput(formatPageSet(exSet, currentKitabMeta.totalHalaman));
  }

  function setRangeInManual(start: number, end: number, mode: 'add' | 'remove') {
    const lo = Math.min(start, end);
    const hi = Math.max(start, end);
    const manualSet = parsePageRange(manualExprInput, currentKitabMeta.totalHalaman);
    for (let p = lo; p <= hi; p += 1) {
      if (mode === 'add') manualSet.add(p);
      else manualSet.delete(p);
    }
    setManualExprInput(formatPageSet(manualSet, currentKitabMeta.totalHalaman));
  }

  function handleCellClick(pageNum: number, state: 'empty' | 'manual' | 'sesi' | 'nambal' | 'excluded') {
    // Skip click fired right after a mouse drag-paint gesture
    if (draggingRef.current.moved) {
      draggingRef.current.moved = false;
      return;
    }

    if (rangeMode) {
      if (rangeAnchor === null) {
        setRangeAnchor(pageNum);
        return;
      }
      setRangeInManual(rangeAnchor, pageNum, 'add');
      const lo = Math.min(rangeAnchor, pageNum);
      const hi = Math.max(rangeAnchor, pageNum);
      setRangeAnchor(null);
      notify(`Halaman ${lo}-${hi} ditambahkan ke arsir manual.`, 'ok', { durationMs: 2500 });
      return;
    }

    if (state === 'sesi' || state === 'nambal') {
      togglePageInExclude(pageNum, 'add');
      notify(`Halaman ${pageNum} dikecualikan dari arsir otomatis.`, 'ok', { durationMs: 2500 });
      return;
    }
    if (state === 'excluded') {
      togglePageInExclude(pageNum, 'remove');
      notify(`Pengecualian halaman ${pageNum} dihapus.`, 'ok', { durationMs: 2500 });
      return;
    }
    togglePageInManual(pageNum);
  }

  async function savePantauMakna(): Promise<boolean> {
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
      if (!res.ok) {
        notify(json.error || 'Gagal menyimpan Pantau Makna.', 'error');
        return false;
      }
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
      return true;
    } catch {
      notify('Gagal menghubungi server.', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  }

  // ----- Nambal tab -----
  const [nambalRows, setNambalRows] = useState(nambalItems);
  const [busyNambalId, setBusyNambalId] = useState<string | null>(null);

  useEffect(() => {
    setNambalRows(nambalItems);
  }, [nambalItems]);

  async function toggleNambal(row: SantriNambalItem, skipUndo = false) {
    const nextStatus = row.status === 'selesai' ? 'belum' : 'selesai';
    setBusyNambalId(row.id);
    try {
      const res = await fetch(`/api/nambal/${row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify(json.error || 'Gagal memperbarui status nambal.', 'error');
        return;
      }
      setNambalRows((prev) =>
        prev.map((r) => (r.id === row.id ? { ...r, status: nextStatus } : r))
      );
      const updatedRow: SantriNambalItem = { ...row, status: nextStatus };
      notify(
        nextStatus === 'selesai'
          ? 'Nambal selesai, halaman terarsir otomatis di Pantau Makna.'
          : 'Dikembalikan ke belum selesai. Arsir otomatis dari nambal ini dicabut.',
        'ok',
        skipUndo
          ? undefined
          : {
              actionLabel: 'Urungkan',
              onAction: () => {
                void toggleNambal(updatedRow, true);
              }
            }
      );
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setBusyNambalId(null);
    }
  }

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

  const tabs: Array<{ key: DetailTab; label: string; dirty?: boolean }> = [
    { key: 'nilai', label: 'Nilai & Absensi', dirty: dirtyKelasIds.length > 0 },
    { key: 'makna', label: 'Pantau Makna', dirty: maknaDirty },
    {
      key: 'nambal',
      label: `Tanggungan Nambal (${nambalRows.filter((n) => n.status === 'belum').length})`
    },
    { key: 'biodata', label: 'Biodata & Naik Kelas' }
  ];

  function handleTabKeyDown(e: React.KeyboardEvent, idx: number) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' ? 1 : -1;
    const next = tabs[(idx + delta + tabs.length) % tabs.length];
    if (next) {
      setTab(next.key);
      window.setTimeout(() => {
        document.getElementById(`det-tab-${next.key}`)?.focus();
      }, 0);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header Summary */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[var(--border-soft)]">
        <div>
          <Link href="/santri" className="text-sm font-semibold text-[var(--green)] no-underline hover:underline">
            &larr; Kembali ke Santri &amp; Rapot
          </Link>
          <h1 className="page-title mt-1">{profile.nama_lengkap}</h1>
          <p className="page-subtitle">
            Panggilan: {profile.nama_panggilan} | Kelas Aktif:{' '}
            <strong>{getKelasLabel(profile.kelas_aktif_id)}</strong>
            {bio.kelasSekolah ? ` (Kls ${bio.kelasSekolah})` : ''} | Wali Pamong:{' '}
            <strong>{data.santri.waliPamong || '-'}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/santri/${profile.id}/print`} target="_blank" className="btn-secondary">
            Pratinjau Cetak
          </Link>
          <a href={`/api/pdf/${encodeURIComponent(profile.id)}`} className="btn-primary">
            <DownloadIcon size={18} />
            <span>Unduh PDF Rapot</span>
          </a>
        </div>
      </section>

      {/* Tabs */}
      <div role="tablist" aria-label="Detail santri" className="flex flex-wrap gap-2 border-b border-[var(--border-soft)] pb-2">
        {tabs.map((t, idx) => (
          <button
            key={t.key}
            id={`det-tab-${t.key}`}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            aria-controls={`det-panel-${t.key}`}
            tabIndex={tab === t.key ? 0 : -1}
            onClick={() => setTab(t.key)}
            onKeyDown={(e) => handleTabKeyDown(e, idx)}
            className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-[6px] text-sm font-semibold border ${
              tab === t.key
                ? 'bg-[var(--green)] text-white border-[var(--green)]'
                : 'bg-white text-[var(--ink)] border-[var(--border-soft)] hover:bg-[var(--surface-subtle)]'
            }`}
          >
            <span>{t.label}</span>
            {t.dirty ? (
              <span
                className={`w-2 h-2 rounded-full ${tab === t.key ? 'bg-[var(--yellow-grid)]' : 'bg-[#8a4b00]'}`}
                aria-label="ada perubahan belum disimpan"
                title="Ada perubahan belum disimpan"
              />
            ) : null}
          </button>
        ))}
      </div>

      {/* Tab: Nilai & Absensi per Kelas */}
      {tab === 'nilai' && activeKelasDef ? (
        <div id="det-panel-nilai" role="tabpanel" aria-labelledby="det-tab-nilai" className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {data.kurikulum.kelas.map((k) => {
              const isDirty = dirtyKelasSet.has(k.id);
              return (
                <button
                  key={k.id}
                  type="button"
                  aria-pressed={selectedKelasTab === k.id}
                  onClick={() => setSelectedKelasTab(k.id)}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-[6px] text-sm font-semibold border ${
                    selectedKelasTab === k.id
                      ? 'bg-[var(--green-tint)] text-[var(--green-hover)] border-[var(--green)]'
                      : 'bg-white text-[var(--ink)] border-[var(--border-soft)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <span>{k.labelFile}</span>
                  {isDirty ? (
                    <span
                      className="w-2 h-2 rounded-full bg-[#8a4b00]"
                      aria-label="belum disimpan"
                      title="Ada perubahan belum disimpan"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          {dirtyKelasIds.length > 0 ? (
            <div
              role="status"
              className="p-3 rounded-[6px] bg-[var(--yellow-tint)] border border-[#8f7300] text-xs font-medium text-[var(--ink)]"
            >
              Ada perubahan belum disimpan di kelas: <strong>{dirtyKelasIds.map(getKelasLabel).join(', ')}</strong>. Klik tombol Simpan di bawah untuk menyimpan semuanya sekaligus.
            </div>
          ) : null}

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
                    ? ' Kelas sebelumnya: status materi non-kitab yang kosong otomatis terisi bawaan KHATAM dan nilai huruf B (tetap bisa diubah lalu disimpan). Materi Pokok berkitab tetap mengikuti Pantau Makna.'
                    : ''}
                </p>
              </div>
              <div className="w-full sm:w-56">
                <label htmlFor="kls-tgl" className="field-label">Tgl Masuk Kelas</label>
                <input
                  id="kls-tgl"
                  type="date"
                  value={parseDateToIso(tglMasukKelasDraft[activeKelasDef.id] || '')}
                  onChange={(e) => {
                    setTglMasukKelasDraft({ ...tglMasukKelasDraft, [activeKelasDef.id]: e.target.value });
                    markKelasDirty(activeKelasDef.id);
                  }}
                  className="field-input"
                />
                {tglMasukKelasDraft[activeKelasDef.id]?.trim() &&
                !parseDateToIso(tglMasukKelasDraft[activeKelasDef.id] || '') ? (
                  <p className="text-xs text-[var(--ink-muted)] mt-1 m-0">
                    Format lama: {tglMasukKelasDraft[activeKelasDef.id]}
                  </p>
                ) : null}
              </div>
            </div>

            {activeKelasDef.sections.map((sec) => (
              <div key={sec.id} className="border border-[var(--border-soft)] rounded-[8px] overflow-hidden">
                <h3 className="px-4 py-2.5 bg-[var(--surface-subtle)] font-bold text-sm m-0">
                  {sec.judul}
                </h3>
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
                                : 'badge-meta';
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
                              <td style={{ minWidth: 240 }}>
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
                                    className="min-h-[44px] px-1 text-xs font-semibold text-[var(--green)] hover:text-[var(--green-hover)] underline underline-offset-2"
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
                                  aria-label={`Nilai ${item.nama}`}
                                  value={currVal}
                                  onChange={(e) => {
                                    setNilaiDraft({
                                      ...nilaiDraft,
                                      [activeKelasDef.id]: {
                                        ...(nilaiDraft[activeKelasDef.id] || {}),
                                        [item.id]: e.target.value
                                      }
                                    });
                                    markKelasDirty(activeKelasDef.id);
                                  }}
                                  className="field-select text-sm"
                                >
                                  <option value="">Belum dinilai</option>
                                  <option value="A">A (Baik Sekali)</option>
                                  <option value="B">B (Baik)</option>
                                  <option value="C">C (Cukup)</option>
                                  <option value="D">D (Kurang)</option>
                                  <option value="E">E (Kurang Sekali)</option>
                                </select>
                              ) : (
                                <select
                                  aria-label={`Status ${item.nama}`}
                                  value={currVal}
                                  onChange={(e) => {
                                    setNilaiDraft({
                                      ...nilaiDraft,
                                      [activeKelasDef.id]: {
                                        ...(nilaiDraft[activeKelasDef.id] || {}),
                                        [item.id]: e.target.value
                                      }
                                    });
                                    markKelasDirty(activeKelasDef.id);
                                  }}
                                  className="field-select text-sm"
                                >
                                  <option value="">Belum dikaji</option>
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
                <label htmlFor="kls-cat" className="field-label">Catatan dan Saran Wali Pamong</label>
                <textarea
                  id="kls-cat"
                  value={catatanWaliDraft[activeKelasDef.id] || ''}
                  onChange={(e) => {
                    setCatatanWaliDraft({ ...catatanWaliDraft, [activeKelasDef.id]: e.target.value });
                    markKelasDirty(activeKelasDef.id);
                  }}
                  className="field-textarea"
                />
              </div>
            ) : null}

            {/* Monthly attendance override (rapelan) inside collapsible details */}
            <details
              open={activeKelasHasManualAbsensi}
              className="border border-[var(--border-soft)] rounded-[8px] overflow-hidden"
            >
              <summary className="px-4 py-3 bg-[var(--surface-subtle)] font-bold text-sm min-h-[44px] flex items-center justify-between gap-2">
                <span>Absensi Bulanan Tambahan (Manual / Rapelan)</span>
                <span className="text-xs font-normal text-[var(--ink-muted)]">
                  Klik untuk buka/tutup
                </span>
              </summary>
              <div className="px-4 py-2.5 bg-[var(--canvas)] border-b border-[var(--border-soft)] text-xs text-[var(--ink-muted)]">
                Angka manual di bawah ditambahkan ke total absensi harian otomatis saat cetak PDF. Angka <strong>Harian</strong> ditampilkan di bawah setiap kolom agar tidak terjadi hitung ganda.
              </div>
              <div className="table-scroll">
                <table className="ledger-table text-xs">
                  <thead>
                    <tr>
                      <th>Bulan</th>
                      <th>Alfa</th>
                      <th>Izin</th>
                      <th>Sakit</th>
                      <th>Sambang (Pulang)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeKelasDef.bulanAbsensi.map((bln) => {
                      const blnKey = bln.toUpperCase();
                      const key = `${activeKelasDef.id}::${blnKey}`;
                      const row = absManDraft[key] || { alfa: 0, izin: 0, sakit: 0, sambang: 0 };
                      const baseMan = manualAbsensiMap[key] || { alfa: 0, izin: 0, sakit: 0, sambang: 0 };
                      const aggAbs = data.santri.kelasData[activeKelasDef.id]?.absensi?.[blnKey];
                      return (
                        <tr key={bln}>
                          <td className="font-semibold">{bln}</td>
                          {(['alfa', 'izin', 'sakit', 'sambang'] as const).map((field) => {
                            const totalAgg = Number.parseInt(aggAbs?.[field] || '0', 10) || 0;
                            const dailyAuto = Math.max(0, totalAgg - (baseMan[field] || 0));
                            return (
                              <td key={field} style={{ minWidth: 96 }}>
                                <input
                                  type="number"
                                  min={0}
                                  aria-label={`${field} manual bulan ${bln}`}
                                  value={row[field] || ''}
                                  onChange={(e) => {
                                    const v = Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0);
                                    setAbsManDraft({
                                      ...absManDraft,
                                      [key]: { ...row, [field]: v }
                                    });
                                    markKelasDirty(activeKelasDef.id);
                                  }}
                                  className="field-input px-2 text-xs"
                                />
                                <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                                  Harian: {dailyAuto}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>

            <div>
              <button type="button" disabled={saving} onClick={() => void saveNilaiKelas()} className="btn-primary">
                {saving
                  ? 'Menyimpan...'
                  : dirtyKelasIds.length > 1
                    ? `Simpan Semua Perubahan (${dirtyKelasIds.length} Kelas)`
                    : `Simpan Nilai & Absensi ${activeKelasDef.labelFile}`}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {/* Tab: Pantau Makna Interaktif */}
      {tab === 'makna' ? (
        <section
          id="det-panel-makna"
          role="tabpanel"
          aria-labelledby="det-tab-makna"
          className="card-ledger p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold m-0">Pantau Makna Interaktif</h2>
            {maknaDirty ? (
              <span className="badge-status status-pulang">Ada perubahan belum disimpan</span>
            ) : null}
          </div>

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
                    className={`min-h-[44px] px-3 rounded-[6px] text-xs font-semibold border transition-colors ${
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
                  placeholder="Ketik nama kitab (mis. Khotbah, Faroidh)..."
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
                    if (e.target.value) requestSelectKitab(e.target.value);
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
              <div className="md:col-span-3 p-2.5 rounded-[6px] bg-[var(--yellow-tint)] border border-[#8f7300] text-sm font-bold text-center min-h-[44px] flex items-center justify-center">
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
                      onClick={() => requestSelectKitab(kb.id)}
                      className={`min-h-[44px] px-3 rounded-[6px] text-xs font-semibold border ${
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
                  className="btn-secondary px-3 text-xs"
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
                value={excludeExprInput}
                onChange={(e) => setExcludeExprInput(e.target.value)}
                placeholder="Contoh: 15, 22-24"
                className="field-input"
                style={{ fontFamily: 'ui-monospace, Consolas, monospace' }}
              />
            </div>
          </div>

          {rangeMode ? (
            <div
              role="status"
              className="p-2.5 rounded-[6px] bg-[var(--info-bg)] border border-[var(--info-text)] text-xs font-medium text-[var(--info-text)]"
            >
              {rangeAnchor === null
                ? 'Mode Rentang aktif: ketuk halaman awal yang ingin ditandai.'
                : `Halaman awal dipilih: ${rangeAnchor}. Ketuk halaman akhir untuk menandai seluruh rentang.`}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2 items-center text-xs">
            <span className="badge-status" style={{ background: 'var(--yellow-grid)', color: 'var(--ink)', borderColor: '#8f7300' }}>
              Manual: {effectivePreview.manualPages.size}
            </span>
            <span className="badge-status status-hadir">
              Dari Sesi Ngaji: {effectivePreview.sessionPages.size}
            </span>
            <span className="badge-status status-izin">
              Dari Nambal Selesai: {effectivePreview.nambalPages.size}
            </span>
            <span className="badge-status status-alfa">
              Dikecualikan: {effectivePreview.excludedPages.size}
            </span>
            <div className="flex flex-wrap gap-2 w-full sm:w-auto sm:ml-auto">
              <button
                type="button"
                aria-pressed={rangeMode}
                onClick={() => {
                  setRangeMode((v) => !v);
                  setRangeAnchor(null);
                }}
                className={`min-h-[44px] px-3 rounded-[6px] text-xs font-semibold border ${
                  rangeMode
                    ? 'bg-[var(--info-bg)] text-[var(--info-text)] border-[var(--info-text)]'
                    : 'bg-white text-[var(--ink)] border-[var(--border)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                {rangeMode ? 'Mode Rentang: Aktif' : 'Mode Rentang (2 Ketuk)'}
              </button>
              <button type="button" onClick={() => setManualExprInput('ALL')} className="btn-secondary text-xs px-3">
                Tandai Semua
              </button>
              <button type="button" onClick={() => setManualExprInput('')} className="btn-secondary text-xs px-3">
                Kosongkan Manual
              </button>
              <button type="button" disabled={saving} onClick={() => void savePantauMakna()} className="btn-primary text-xs px-4">
                {saving ? 'Menyimpan...' : 'Simpan Pantau Makna'}
              </button>
            </div>
          </div>

          <p className="text-xs text-[var(--ink-muted)] m-0">
            Ketuk sel hijau (sesi) atau biru (nambal) untuk mengecualikannya. Di komputer, klik-seret mouse hanya aktif pada sel kosong atau manual.
          </p>

          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(44px, 1fr))' }}
          >
            {allPageNumbers.map((pageNum) => {
              let state: 'empty' | 'manual' | 'sesi' | 'nambal' | 'excluded' = 'empty';
              if (effectivePreview.excludedPages.has(pageNum)) state = 'excluded';
              else if (effectivePreview.nambalPages.has(pageNum)) state = 'nambal';
              else if (effectivePreview.sessionPages.has(pageNum)) state = 'sesi';
              else if (effectivePreview.manualPages.has(pageNum)) state = 'manual';

              const isAnchor = rangeMode && rangeAnchor === pageNum;

              return (
                <button
                  key={pageNum}
                  type="button"
                  data-state={state}
                  data-anchor={isAnchor ? 'true' : undefined}
                  aria-label={`Halaman ${pageNum}, ${STATE_LABELS[state]}`}
                  aria-pressed={state !== 'empty' && state !== 'excluded'}
                  className="makna-grid-cell"
                  onClick={() => handleCellClick(pageNum, state)}
                  onPointerDown={(e) => {
                    if (e.pointerType !== 'mouse' || rangeMode) return;
                    if (state !== 'empty' && state !== 'manual') return;
                    draggingRef.current = {
                      active: true,
                      mode: state === 'manual' ? 'remove' : 'add',
                      moved: false
                    };
                  }}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'mouse' || !draggingRef.current.active) return;
                    if (!draggingRef.current.moved) {
                      draggingRef.current.moved = true;
                    }
                    togglePageInManual(pageNum, draggingRef.current.mode);
                  }}
                >
                  {pageNum}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Tab: Nambal Santri */}
      {tab === 'nambal' ? (
        <section
          id="det-panel-nambal"
          role="tabpanel"
          aria-labelledby="det-tab-nambal"
          className="card-ledger overflow-hidden"
        >
          <div className="p-4 border-b border-[var(--border-soft)]">
            <h2 className="text-lg font-bold m-0">Tanggungan Nambal Santri ({nambalRows.length})</h2>
          </div>
          {nambalRows.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--ink-muted)]">
              Belum ada catatan tanggungan nambal untuk santri ini.
            </div>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="md:hidden divide-y divide-[var(--border-soft)]">
                {nambalRows.map((row) => (
                  <article key={row.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm">{row.kurikulum_kitab?.nama || row.kitab_id}</div>
                        <div className="text-xs text-[var(--ink-muted)]">Hal. {row.halaman_expr}</div>
                      </div>
                      <div className="flex flex-wrap justify-end gap-1 shrink-0">
                        <span className={`badge-status status-${row.alasan_absen}`}>
                          {ALASAN_LABELS[row.alasan_absen]}
                        </span>
                        {row.status === 'selesai' ? (
                          <span className="badge-status status-hadir">Selesai</span>
                        ) : (
                          <span className="badge-status status-pulang">Belum</span>
                        )}
                      </div>
                    </div>
                    <div className="text-xs text-[var(--ink-muted)]">
                      {row.sesi_pengajian?.tanggal ? formatTanggalIndo(row.sesi_pengajian.tanggal) : ''}
                      {row.sesi_pengajian?.sesi_waktu ? ` | ${row.sesi_pengajian.sesi_waktu}` : ''}
                    </div>
                    <button
                      type="button"
                      disabled={busyNambalId === row.id}
                      onClick={() => void toggleNambal(row)}
                      className="btn-secondary w-full text-sm"
                    >
                      {busyNambalId === row.id
                        ? 'Menyimpan...'
                        : row.status === 'selesai'
                          ? 'Batal Selesai'
                          : 'Tandai Selesai'}
                    </button>
                  </article>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block table-scroll">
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
                          {row.sesi_pengajian?.tanggal ? formatTanggalIndo(row.sesi_pengajian.tanggal) : ''}
                          {row.sesi_pengajian?.sesi_waktu ? ` (${row.sesi_pengajian.sesi_waktu})` : ''}
                        </td>
                        <td>
                          <span className={`badge-status status-${row.alasan_absen}`}>
                            {ALASAN_LABELS[row.alasan_absen]}
                          </span>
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
                            disabled={busyNambalId === row.id}
                            onClick={() => void toggleNambal(row)}
                            className="btn-secondary text-xs px-3"
                          >
                            {busyNambalId === row.id
                              ? 'Menyimpan...'
                              : row.status === 'selesai'
                                ? 'Batal Selesai'
                                : 'Tandai Selesai'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      ) : null}

      {/* Tab: Biodata & Naik Kelas */}
      {tab === 'biodata' ? (
        <form
          id="det-panel-biodata"
          role="tabpanel"
          aria-labelledby="det-tab-biodata"
          onSubmit={saveBiodata}
          className="card-ledger p-5 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-soft)]">
            <div>
              <h2 className="text-lg font-bold m-0">Identitas &amp; Biodata Santri</h2>
              <p className="text-xs text-[var(--ink-muted)] m-0 mt-0.5">
                Gunakan dropdown Kelas Aktif untuk mengoreksi label kelas saat ini; gunakan tombol Naikkan ke Kelas untuk promosi resmi beserta nilai bawaan kelas sebelumnya.
              </p>
            </div>
            {nextKelasId ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowNaikKelasModal(true)}
                className="btn-secondary text-sm shrink-0"
              >
                Naikkan ke Kelas {getKelasLabel(nextKelasId)}
              </button>
            ) : null}
          </div>

          <fieldset className="border-0 m-0 p-0 space-y-3">
            <legend className="text-sm font-bold text-[var(--ink)] pb-1 border-b border-[var(--border-soft)] w-full">
              Identitas &amp; Penempatan
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label htmlFor="bd-nama" className="field-label">Nama Lengkap</label>
                <input id="bd-nama" value={profile.nama_lengkap} onChange={(e) => setProfile({ ...profile, nama_lengkap: e.target.value })} className="field-input" />
              </div>
              <div>
                <label htmlFor="bd-panggil" className="field-label">Nama Panggilan (WA)</label>
                <input id="bd-panggil" value={profile.nama_panggilan} onChange={(e) => setProfile({ ...profile, nama_panggilan: e.target.value })} className="field-input" />
              </div>
              <div>
                <label htmlFor="bd-nis" className="field-label">NIS</label>
                <input id="bd-nis" value={profile.nis} onChange={(e) => setProfile({ ...profile, nis: e.target.value })} className="field-input" />
              </div>
              <div>
                <label htmlFor="bd-jk" className="field-label">Jenis Kelamin</label>
                <select id="bd-jk" value={profile.jenis_kelamin} onChange={(e) => setProfile({ ...profile, jenis_kelamin: e.target.value as 'L' | 'P' })} className="field-select">
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </div>
              <div>
                <label htmlFor="bd-goldar" className="field-label">Golongan Darah</label>
                <select
                  id="bd-goldar"
                  value={bio.golonganDarah || ''}
                  onChange={(e) => setBio({ ...bio, golonganDarah: e.target.value })}
                  className="field-select"
                >
                  <option value="">Belum diisi</option>
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="AB">AB</option>
                  <option value="O">O</option>
                  {bio.golonganDarah && !['A', 'B', 'AB', 'O'].includes(bio.golonganDarah) ? (
                    <option value={bio.golonganDarah}>{bio.golonganDarah}</option>
                  ) : null}
                </select>
              </div>
              <div>
                <label htmlFor="bd-kelas" className="field-label">Kelas Aktif</label>
                <select id="bd-kelas" value={profile.kelas_aktif_id} onChange={(e) => setProfile({ ...profile, kelas_aktif_id: e.target.value })} className="field-select">
                  {data.kurikulum.kelas.map((k) => <option key={k.id} value={k.id}>{k.labelFile}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="bd-kls-sekolah" className="field-label">Kelas Sekolah</label>
                <input id="bd-kls-sekolah" value={bio.kelasSekolah || ''} onChange={(e) => setBio({ ...bio, kelasSekolah: e.target.value })} className="field-input" placeholder="Mis. 7, 8, 9, 10, 11, 12" />
              </div>
              <div>
                <label htmlFor="bd-wali" className="field-label">Wali Pamong</label>
                <select id="bd-wali" value={profile.wali_pamong_id || ''} onChange={(e) => setProfile({ ...profile, wali_pamong_id: e.target.value || null })} className="field-select">
                  <option value="">Belum ada wali pamong</option>
                  {waliList.map((w) => <option key={w.id} value={w.id}>{w.nama_singkat}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="bd-status" className="field-label">Status Santri</label>
                <select id="bd-status" value={profile.status} onChange={(e) => setProfile({ ...profile, status: e.target.value as 'aktif' | 'lulus' | 'pindah' })} className="field-select">
                  <option value="aktif">Aktif</option>
                  <option value="lulus">Lulus</option>
                  <option value="pindah">Pindah</option>
                </select>
              </div>
            </div>
          </fieldset>

          <fieldset className="border-0 m-0 p-0 space-y-3">
            <legend className="text-sm font-bold text-[var(--ink)] pb-1 border-b border-[var(--border-soft)] w-full">
              Masuk Pondok
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="bd-tgl" className="field-label">Tanggal Masuk Pondok</label>
                <input
                  id="bd-tgl"
                  type="date"
                  value={parseDateToIso(profile.tanggal_masuk)}
                  onChange={(e) => setProfile({ ...profile, tanggal_masuk: e.target.value })}
                  className="field-input"
                />
                {profile.tanggal_masuk?.trim() && !parseDateToIso(profile.tanggal_masuk) ? (
                  <p className="text-xs text-[var(--ink-muted)] mt-1 m-0">
                    Format lama: {profile.tanggal_masuk}
                  </p>
                ) : null}
              </div>
              <div>
                <label htmlFor="bd-di-kelas" className="field-label">Masuk di Kelas</label>
                <select
                  id="bd-di-kelas"
                  value={bio.diKelas || ''}
                  onChange={(e) => setBio({ ...bio, diKelas: e.target.value })}
                  className="field-select"
                >
                  <option value="">Belum diisi</option>
                  {data.kurikulum.kelas.map((k) => (
                    <option key={k.id} value={k.labelFile}>{k.labelFile}</option>
                  ))}
                  {bio.diKelas &&
                  !data.kurikulum.kelas.some((k) => k.labelFile === bio.diKelas) ? (
                    <option value={bio.diKelas}>{bio.diKelas}</option>
                  ) : null}
                </select>
              </div>
            </div>
          </fieldset>

          <fieldset className="border-0 m-0 p-0 space-y-3">
            <legend className="text-sm font-bold text-[var(--ink)] pb-1 border-b border-[var(--border-soft)] w-full">
              Alamat Asal (Sesuai Lembar Biodata Rapot)
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="bd-alamat" className="field-label">Alamat Rumah</label>
                <input
                  id="bd-alamat"
                  value={bio.alamatRumah || ''}
                  onChange={(e) => setBio({ ...bio, alamatRumah: e.target.value })}
                  className="field-input"
                  placeholder="Jalan / Perumahan / Nomor rumah"
                />
              </div>
              <div>
                <label htmlFor="bd-rtrw" className="field-label">RT / RW</label>
                <input
                  id="bd-rtrw"
                  value={bio.rtRw || ''}
                  onChange={(e) => setBio({ ...bio, rtRw: e.target.value })}
                  className="field-input"
                  placeholder="Mis. 003/005"
                />
              </div>
              <div>
                <label htmlFor="bd-desa" className="field-label">Desa / Kelurahan</label>
                <input
                  id="bd-desa"
                  value={bio.desaKelurahan || ''}
                  onChange={(e) => setBio({ ...bio, desaKelurahan: e.target.value })}
                  className="field-input"
                  placeholder="Mis. Meruyung"
                />
              </div>
              <div>
                <label htmlFor="bd-kec" className="field-label">Kecamatan</label>
                <input
                  id="bd-kec"
                  value={bio.kecamatan || ''}
                  onChange={(e) => setBio({ ...bio, kecamatan: e.target.value })}
                  className="field-input"
                  placeholder="Mis. Limo"
                />
              </div>
              <div>
                <label htmlFor="bd-kab" className="field-label">Kabupaten / Kota</label>
                <input
                  id="bd-kab"
                  value={bio.kabupatenKota || ''}
                  onChange={(e) => setBio({ ...bio, kabupatenKota: e.target.value })}
                  className="field-input"
                  placeholder="Mis. Kota Depok"
                />
              </div>
              <div>
                <label htmlFor="bd-prov" className="field-label">Provinsi</label>
                <input
                  id="bd-prov"
                  value={bio.provinsi || ''}
                  onChange={(e) => setBio({ ...bio, provinsi: e.target.value })}
                  className="field-input"
                  placeholder="Mis. Jawa Barat"
                />
              </div>
            </div>
          </fieldset>

          <fieldset className="border-0 m-0 p-0 space-y-3">
            <legend className="text-sm font-bold text-[var(--ink)] pb-1 border-b border-[var(--border-soft)] w-full">
              Orang Tua &amp; Wali
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label htmlFor="bd-ayah" className="field-label">Nama Ayah</label>
                <input id="bd-ayah" value={bio.namaAyah || ''} onChange={(e) => setBio({ ...bio, namaAyah: e.target.value })} className="field-input" />
              </div>
              <div>
                <label htmlFor="bd-ibu" className="field-label">Nama Ibu</label>
                <input id="bd-ibu" value={bio.namaIbu || ''} onChange={(e) => setBio({ ...bio, namaIbu: e.target.value })} className="field-input" />
              </div>
              <div>
                <label htmlFor="bd-wa" className="field-label">No. WA Orang Tua / Wali</label>
                <input id="bd-wa" type="tel" value={bio.noWaWali || ''} onChange={(e) => setBio({ ...bio, noWaWali: e.target.value })} className="field-input" placeholder="08..." />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="bd-alamat-ortu" className="field-label m-0">Alamat Orang Tua</label>
                  <button
                    type="button"
                    onClick={() => {
                      const combined = [
                        bio.alamatRumah,
                        bio.rtRw ? `RT/RW ${bio.rtRw}` : '',
                        bio.desaKelurahan,
                        bio.kecamatan,
                        bio.kabupatenKota,
                        bio.provinsi
                      ]
                        .map((part) => String(part || '').trim())
                        .filter(Boolean)
                        .join(', ');
                      if (!combined) {
                        notify('Isi detail Alamat Asal terlebih dahulu.', 'error');
                        return;
                      }
                      setBio({ ...bio, alamatOrangTua: combined });
                    }}
                    className="btn-secondary min-h-[36px] text-xs px-3"
                  >
                    Salin dari Alamat Asal
                  </button>
                </div>
                <input
                  id="bd-alamat-ortu"
                  value={bio.alamatOrangTua || ''}
                  onChange={(e) => setBio({ ...bio, alamatOrangTua: e.target.value })}
                  className="field-input"
                  placeholder="Kosongkan atau salin dari alamat asal jika sama"
                />
              </div>
              <div>
                <label htmlFor="bd-nama-wali" className="field-label">Nama Wali (opsional)</label>
                <input id="bd-nama-wali" value={bio.namaWali || ''} onChange={(e) => setBio({ ...bio, namaWali: e.target.value })} className="field-input" />
              </div>
              <div className="sm:col-span-1 lg:col-span-2">
                <label htmlFor="bd-alamat-wali" className="field-label">Alamat Wali (opsional)</label>
                <input id="bd-alamat-wali" value={bio.alamatWali || ''} onChange={(e) => setBio({ ...bio, alamatWali: e.target.value })} className="field-input" />
              </div>
            </div>
          </fieldset>

          <fieldset className="border-0 m-0 p-0 space-y-3">
            <legend className="text-sm font-bold text-[var(--ink)] pb-1 border-b border-[var(--border-soft)] w-full">
              Pengesahan &amp; Catatan Khusus
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="bd-sah" className="field-label">Tanggal Pengesahan Rapot</label>
                <input
                  id="bd-sah"
                  type="date"
                  value={parseDateToIso(bio.tanggalPengesahan || '')}
                  onChange={(e) => setBio({ ...bio, tanggalPengesahan: e.target.value })}
                  className="field-input"
                />
                {bio.tanggalPengesahan?.trim() && !parseDateToIso(bio.tanggalPengesahan) ? (
                  <p className="text-xs text-[var(--ink-muted)] mt-1 m-0">
                    Format lama: {bio.tanggalPengesahan}
                  </p>
                ) : null}
              </div>
            </div>
            <div>
              <label htmlFor="bd-catatan" className="field-label">Catatan Khusus Santri (Halaman 04 Rapot)</label>
              <textarea id="bd-catatan" value={profile.catatan_khusus} onChange={(e) => setProfile({ ...profile, catatan_khusus: e.target.value })} className="field-textarea" />
            </div>
          </fieldset>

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
        </form>
      ) : null}

      {/* Confirm Unsaved Pantau Makna Switch Modal */}
      <ModalDialog
        open={Boolean(pendingKitabSwitch)}
        onClose={() => setPendingKitabSwitch(null)}
        titleId="unsaved-makna-title"
        title="Perubahan Pantau Makna Belum Disimpan"
        size="sm"
        busy={saving}
      >
        <p className="text-sm text-[var(--ink-muted)] m-0 mb-4 leading-relaxed">
          Anda memiliki perubahan arsir manual atau pengecualian pada <strong>{currentKitabMeta.nama}</strong> yang belum disimpan.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => setPendingKitabSwitch(null)}
            className="btn-secondary text-sm"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              const target = pendingKitabSwitch;
              setPendingKitabSwitch(null);
              if (target) applySelectKitab(target);
            }}
            className="btn-danger text-sm"
          >
            Buang &amp; Pindah
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              const target = pendingKitabSwitch;
              const ok = await savePantauMakna();
              if (ok && target) {
                setPendingKitabSwitch(null);
                applySelectKitab(target);
              }
            }}
            className="btn-primary text-sm"
          >
            {saving ? 'Menyimpan...' : 'Simpan & Pindah'}
          </button>
        </div>
      </ModalDialog>

      {/* Confirm Naik Kelas Modal */}
      <ModalDialog
        open={showNaikKelasModal && Boolean(nextKelasId)}
        onClose={() => setShowNaikKelasModal(false)}
        titleId="naik-kelas-title"
        title="Naikkan Kelas Santri?"
        size="sm"
        busy={saving}
      >
        {nextKelasId ? (
          <>
            <p className="text-sm text-[var(--ink-muted)] m-0 mb-4 leading-relaxed">
              Promosikan <strong>{profile.nama_lengkap}</strong> dari kelas{' '}
              <strong>{getKelasLabel(profile.kelas_aktif_id)}</strong> ke kelas{' '}
              <strong>{getKelasLabel(nextKelasId)}</strong>? Materi non-kitab di kelas sebelumnya yang
              masih kosong akan diisi nilai bawaan (KHATAM / B). Progres Pantau Makna berkitab tetap
              dijaga apa adanya.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowNaikKelasModal(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleNaikKelas()}
                className="btn-primary"
              >
                {saving ? 'Memproses...' : `Ya, Naikkan ke ${getKelasLabel(nextKelasId)}`}
              </button>
            </div>
          </>
        ) : null}
      </ModalDialog>

      {/* Confirm Delete Santri Modal */}
      <ModalDialog
        open={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        titleId="detail-del-title"
        title="Hapus Santri Permanen?"
        size="sm"
        busy={deleting}
      >
        <p className="text-sm text-[var(--ink-muted)] m-0 mb-4 leading-relaxed">
          Anda akan menghapus <strong>{profile.nama_lengkap}</strong>. Seluruh data nilai, progres Pantau Makna, absensi, dan tanggungan nambal santri ini akan ikut terhapus permanen dan tidak bisa dikembalikan.
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" disabled={deleting} onClick={() => setShowDeleteModal(false)} className="btn-secondary">
            Batal
          </button>
          <button type="button" disabled={deleting} onClick={() => void handleDeleteSantri()} className="btn-danger">
            {deleting ? 'Menghapus...' : 'Ya, Hapus Permanen'}
          </button>
        </div>
      </ModalDialog>

      <ToastRegion toast={toast} onDismiss={dismiss} />
    </div>
  );
}

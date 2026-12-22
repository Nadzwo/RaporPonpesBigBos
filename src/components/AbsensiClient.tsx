'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { buildWaReport, formatTanggalIndo, getBulanUpperFromDate } from '@/lib/wa-template';
import type { AbsenStatus, JenisKegiatan, PresetSesiWaktu, StaffRole } from '@/types/db';
import { CopyIcon } from '@/components/Icons';
import { PaginationBar } from '@/components/PaginationBar';

export interface AbsensiSantriLite {
  id: string;
  nama_lengkap: string;
  nama_panggilan: string;
  jenis_kelamin: 'L' | 'P';
  kelas_aktif_id: string;
  wali_pamong_id: string | null;
}

export interface AbsensiSesiHistoryItem {
  id: string;
  tanggal: string;
  sesi_waktu: string;
  is_hari_libur: boolean;
  jenis_kegiatan_id: string;
  kelas_id: string | null;
  kitab_id: string | null;
  materi_teks: string;
  halaman_expr: string;
  pengajar_id: string | null;
  hitung_absensi_rapot: boolean;
  catatan: string;
  created_by: string | null;
  jenis_kegiatan: {
    id: string;
    nama: string;
    cakupan: 'per_kelas' | 'gabungan';
    update_pantau_makna: boolean;
    label_wa_prefix: string;
  } | null;
  kurikulum_kelas: { id: string; label_file: string } | null;
  kurikulum_kitab: { id: string; nama: string } | null;
  pengajar: { id: string; nama_singkat: string } | null;
  absensi_sesi: Array<{
    santri_id: string;
    status: AbsenStatus;
    catatan: string;
    santri: { id: string; nama_panggilan: string; nama_lengkap: string; jenis_kelamin: 'L' | 'P' } | null;
  }>;
}

const STATUS_OPTS: Array<{ value: AbsenStatus; label: string; activeCls: string }> = [
  { value: 'hadir', label: 'Hadir', activeCls: 'bg-[var(--green)] text-white border-[var(--green)]' },
  { value: 'alfa', label: 'Alfa', activeCls: 'bg-[var(--danger-text)] text-white border-[var(--danger-text)]' },
  { value: 'pulang', label: 'Pulang', activeCls: 'bg-[var(--yellow-grid)] text-[var(--ink)] border-[#a68a00]' },
  { value: 'sakit', label: 'Sakit', activeCls: 'bg-[var(--warning-text)] text-white border-[var(--warning-text)]' },
  { value: 'izin', label: 'Izin', activeCls: 'bg-[var(--info-text)] text-white border-[var(--info-text)]' }
];

export function AbsensiClient({
  currentStaffId,
  currentStaffRole,
  initialTab,
  todayStr,
  presetSesi,
  waClosing,
  jenisList,
  kelasList,
  kitabList,
  staffList,
  santriList,
  initialHistory
}: {
  currentStaffId: string;
  currentStaffRole: StaffRole;
  initialTab: 'input' | 'riwayat';
  todayStr: string;
  presetSesi: PresetSesiWaktu[];
  waClosing: string;
  jenisList: JenisKegiatan[];
  kelasList: Array<{ id: string; nama: string; label_file: string }>;
  kitabList: Array<{ id: string; kelas_id: string | null; nama: string; total_halaman: number; is_alquran: boolean }>;
  staffList: Array<{ id: string; nama_singkat: string; role: StaffRole }>;
  santriList: AbsensiSantriLite[];
  initialHistory: AbsensiSesiHistoryItem[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<'input' | 'riwayat'>(initialTab);
  const [history, setHistory] = useState<AbsensiSesiHistoryItem[]>(initialHistory);

  // Editing existing session ID (null = new session)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tanggal, setTanggal] = useState(todayStr);
  const [isHariLibur, setIsHariLibur] = useState(false);
  const [sesiWaktu, setSesiWaktu] = useState(presetSesi[0]?.label || "Ba'da Shubuh");
  const [customSesi, setCustomSesi] = useState('');

  const defaultJenis = jenisList[0];
  const [jenisId, setJenisId] = useState(defaultJenis?.id || '');
  const [kelasId, setKelasId] = useState(kelasList.find((k) => k.id === 'cepatan')?.id || kelasList[0]?.id || 'bacaan');
  const [kitabId, setKitabId] = useState('');
  const [materiTeks, setMateriTeks] = useState('');
  const [halamanExpr, setHalamanExpr] = useState('');
  const [pengajarId, setPengajarId] = useState(currentStaffId);
  const [hitungRapot, setHitungRapot] = useState(defaultJenis?.hitung_absensi_rapot ?? true);
  const [catatan, setCatatan] = useState('');

  // Santri search + gender filter in input list
  const [searchSantri, setSearchSantri] = useState('');
  const [statusMap, setStatusMap] = useState<Record<string, AbsenStatus>>({});
  const [manualWaText, setManualWaText] = useState<string | null>(null);

  // Feedback
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);

  // History filters
  const [filterMonth, setFilterMonth] = useState(todayStr.slice(0, 7));
  const [filterKelas, setFilterKelas] = useState('');
  const [filterJenis, setFilterJenis] = useState('');
  const [recapPage, setRecapPage] = useState(1);
  const [recapPageSize, setRecapPageSize] = useState(10);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const selectedJenis = useMemo(
    () => jenisList.find((j) => j.id === jenisId) || jenisList[0],
    [jenisList, jenisId]
  );

  // Escape closes delete confirmation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmDeleteId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const visiblePresets = useMemo(() => {
    return isHariLibur ? presetSesi : presetSesi.filter((p) => !p.liburOnly);
  }, [presetSesi, isHariLibur]);

  const participantSantri = useMemo(() => {
    if (!selectedJenis) return [];
    if (selectedJenis.cakupan === 'per_kelas') {
      return santriList.filter((s) => s.kelas_aktif_id === kelasId);
    }
    return santriList;
  }, [santriList, selectedJenis, kelasId]);

  const filteredParticipants = useMemo(() => {
    const q = searchSantri.trim().toLowerCase();
    if (!q) return participantSantri;
    return participantSantri.filter(
      (s) =>
        s.nama_lengkap.toLowerCase().includes(q) ||
        s.nama_panggilan.toLowerCase().includes(q)
    );
  }, [participantSantri, searchSantri]);

  const kitabOptions = useMemo(() => {
    if (!selectedJenis || selectedJenis.cakupan === 'gabungan') return kitabList;
    return kitabList.filter(
      (kb) => kb.is_alquran || kb.kelas_id === kelasId || !kb.kelas_id
    );
  }, [kitabList, selectedJenis, kelasId]);

  const effectiveSesiLabel = customSesi.trim() || sesiWaktu;
  const selectedKelasObj = kelasList.find((k) => k.id === kelasId);
  const selectedKitabObj = kitabList.find((kb) => kb.id === kitabId);

  const generatedWa = useMemo(() => {
    return buildWaReport({
      tanggal,
      sesiWaktu: effectiveSesiLabel,
      jenisNama: selectedJenis?.nama || 'Pengajian',
      labelWaPrefix: selectedJenis?.label_wa_prefix || 'Update Materi',
      cakupan: selectedJenis?.cakupan || 'per_kelas',
      kelasLabel: selectedKelasObj?.label_file || null,
      kitabNama: selectedKitabObj?.nama || null,
      materiTeks,
      halamanExpr,
      participants: participantSantri.map((s) => ({
        id: s.id,
        nama_panggilan: s.nama_panggilan,
        nama_lengkap: s.nama_lengkap,
        jenis_kelamin: s.jenis_kelamin,
        status: statusMap[s.id] || 'hadir'
      })),
      waClosing
    });
  }, [
    tanggal,
    effectiveSesiLabel,
    selectedJenis,
    selectedKelasObj,
    selectedKitabObj,
    materiTeks,
    halamanExpr,
    participantSantri,
    statusMap,
    waClosing
  ]);

  const displayedWa = manualWaText !== null ? manualWaText : generatedWa;

  const counts = useMemo(() => {
    const total = participantSantri.length;
    const laki = participantSantri.filter((s) => s.jenis_kelamin === 'L').length;
    const perempuan = total - laki;
    let alfa = 0;
    let pulang = 0;
    let sakit = 0;
    let izin = 0;
    for (const s of participantSantri) {
      const st = statusMap[s.id] || 'hadir';
      if (st === 'alfa') alfa += 1;
      else if (st === 'pulang') pulang += 1;
      else if (st === 'sakit') sakit += 1;
      else if (st === 'izin') izin += 1;
    }
    const kurang = alfa + pulang + sakit + izin;
    return { total, laki, perempuan, hadir: total - kurang, kurang, alfa, pulang, sakit, izin };
  }, [participantSantri, statusMap]);

  function handleSelectJenis(nextId: string) {
    setJenisId(nextId);
    setManualWaText(null);
    const next = jenisList.find((j) => j.id === nextId);
    if (next) setHitungRapot(next.hitung_absensi_rapot);
  }

  function resetForm() {
    setEditingId(null);
    setTanggal(todayStr);
    setCustomSesi('');
    setKitabId('');
    setMateriTeks('');
    setHalamanExpr('');
    setCatatan('');
    setStatusMap({});
    setManualWaText(null);
  }

  function loadSessionForEdit(item: AbsensiSesiHistoryItem) {
    setEditingId(item.id);
    setTanggal(item.tanggal);
    setIsHariLibur(item.is_hari_libur);
    const isPreset = presetSesi.some((p) => p.label === item.sesi_waktu);
    if (isPreset) {
      setSesiWaktu(item.sesi_waktu);
      setCustomSesi('');
    } else {
      setCustomSesi(item.sesi_waktu);
    }
    setJenisId(item.jenis_kegiatan_id);
    if (item.kelas_id) setKelasId(item.kelas_id);
    setKitabId(item.kitab_id || '');
    setMateriTeks(item.materi_teks || '');
    setHalamanExpr(item.halaman_expr || '');
    setPengajarId(item.pengajar_id || currentStaffId);
    setHitungRapot(item.hitung_absensi_rapot);
    setCatatan(item.catatan || '');
    const map: Record<string, AbsenStatus> = {};
    for (const a of item.absensi_sesi || []) {
      map[a.santri_id] = a.status;
    }
    setStatusMap(map);
    setManualWaText(null);
    setTab('input');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function refreshHistory() {
    const res = await fetch('/api/sesi?limit=150');
    if (res.ok) {
      const json = await res.json();
      setHistory(json.data || []);
    }
  }

  async function handleSave(copyAfter: boolean) {
    if (!effectiveSesiLabel || !jenisId) {
      setToast({ text: 'Pilih sesi waktu dan jenis kegiatan terlebih dahulu.', tone: 'error' });
      return;
    }
    if (participantSantri.length === 0) {
      setToast({ text: 'Belum ada santri aktif pada kelas/cakupan ini.', tone: 'error' });
      return;
    }

    setSaving(true);
    setToast(null);
    try {
      const payload = {
        tanggal,
        sesi_waktu: effectiveSesiLabel,
        is_hari_libur: isHariLibur,
        jenis_kegiatan_id: jenisId,
        kelas_id: selectedJenis?.cakupan === 'per_kelas' ? kelasId : null,
        kitab_id: kitabId || null,
        materi_teks: materiTeks,
        halaman_expr: halamanExpr,
        pengajar_id: pengajarId || currentStaffId,
        hitung_absensi_rapot: hitungRapot,
        catatan,
        absensi: participantSantri.map((s) => ({
          santri_id: s.id,
          status: statusMap[s.id] || 'hadir',
          catatan: ''
        }))
      };

      const url = editingId ? `/api/sesi/${editingId}` : '/api/sesi';
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (!res.ok) {
        setToast({ text: json.error || 'Gagal menyimpan sesi pengajian.', tone: 'error' });
        return;
      }

      if (copyAfter) {
        try {
          await navigator.clipboard.writeText(displayedWa);
        } catch {
          // Clipboard may require HTTPS/user gesture; ignore silently
        }
      }

      await refreshHistory();
      router.refresh();
      setToast({
        text: editingId
          ? copyAfter
            ? 'Sesi diperbarui & laporan WA berhasil disalin.'
            : 'Perubahan sesi berhasil disimpan.'
          : copyAfter
            ? 'Sesi tersimpan, Pantau Makna & Nambal diperbarui, laporan WA disalin.'
            : 'Sesi pengajian berhasil disimpan.',
        tone: 'ok'
      });
      if (editingId) setEditingId(null);
    } catch {
      setToast({ text: 'Gagal terhubung ke server.', tone: 'error' });
    } finally {
      setSaving(false);
      window.setTimeout(() => setToast(null), 4000);
    }
  }

  async function handleCopyOnly(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setToast({ text: 'Teks laporan WA disalin ke clipboard.', tone: 'ok' });
    } catch {
      setToast({ text: 'Tidak dapat menyalin otomatis. Salin manual dari kotak teks.', tone: 'error' });
    }
    window.setTimeout(() => setToast(null), 3000);
  }

  async function handleDeleteSession(id: string) {
    try {
      const res = await fetch(`/api/sesi/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const json = await res.json();
        setToast({ text: json.error || 'Gagal menghapus sesi.', tone: 'error' });
        return;
      }
      setHistory((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteId(null);
      router.refresh();
      setToast({ text: 'Sesi pengajian berhasil dihapus.', tone: 'ok' });
    } catch {
      setToast({ text: 'Gagal menghubungi server.', tone: 'error' });
    }
    window.setTimeout(() => setToast(null), 3000);
  }

  const filteredHistory = useMemo(() => {
    return history.filter((item) => {
      if (filterMonth && !item.tanggal.startsWith(filterMonth)) return false;
      if (filterKelas && item.kelas_id !== filterKelas) return false;
      if (filterJenis && item.jenis_kegiatan_id !== filterJenis) return false;
      return true;
    });
  }, [history, filterMonth, filterKelas, filterJenis]);

  // Monthly recap per santri from filtered history (sessions with hitung_absensi_rapot = true)
  const monthlyRecap = useMemo(() => {
    const map = new Map<
      string,
      { id: string; nama: string; kelas: string; alfa: number; izin: number; sakit: number; sambang: number; totalAbsen: number }
    >();
    for (const s of santriList) {
      if (filterKelas && s.kelas_aktif_id !== filterKelas) continue;
      map.set(s.id, {
        id: s.id,
        nama: s.nama_lengkap,
        kelas: s.kelas_aktif_id,
        alfa: 0,
        izin: 0,
        sakit: 0,
        sambang: 0,
        totalAbsen: 0
      });
    }
    for (const sesi of filteredHistory) {
      if (!sesi.hitung_absensi_rapot) continue;
      for (const a of sesi.absensi_sesi || []) {
        if (a.status === 'hadir') continue;
        const row = map.get(a.santri_id);
        if (!row) continue;
        if (a.status === 'alfa') row.alfa += 1;
        else if (a.status === 'izin') row.izin += 1;
        else if (a.status === 'sakit') row.sakit += 1;
        else if (a.status === 'pulang') row.sambang += 1;
        row.totalAbsen += 1;
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalAbsen - a.totalAbsen || a.nama.localeCompare(b.nama));
  }, [filteredHistory, santriList, filterKelas]);

  useEffect(() => {
    setRecapPage(1);
  }, [filterMonth, filterKelas, filterJenis, recapPageSize]);

  const recapTotalPages = Math.max(1, Math.ceil(monthlyRecap.length / recapPageSize));
  const safeRecapPage = Math.min(Math.max(1, recapPage), recapTotalPages);
  const paginatedRecap = useMemo(
    () => monthlyRecap.slice((safeRecapPage - 1) * recapPageSize, safeRecapPage * recapPageSize),
    [monthlyRecap, safeRecapPage, recapPageSize]
  );

  return (
    <div className="space-y-5">
      {/* Tabs */}
      <div role="tablist" aria-label="Tab absensi pengajian" className="flex gap-2 border-b border-[var(--border-soft)] pb-2">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'input'}
          onClick={() => setTab('input')}
          className={`min-h-[44px] px-4 rounded-[6px] text-sm font-semibold border ${
            tab === 'input'
              ? 'bg-[var(--green)] text-white border-[var(--green)]'
              : 'bg-white text-[var(--ink)] border-[var(--border-soft)] hover:bg-[var(--surface-subtle)]'
          }`}
        >
          {editingId ? 'Edit Sesi Pengajian' : 'Input Sesi Baru'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'riwayat'}
          onClick={() => setTab('riwayat')}
          className={`min-h-[44px] px-4 rounded-[6px] text-sm font-semibold border ${
            tab === 'riwayat'
              ? 'bg-[var(--green)] text-white border-[var(--green)]'
              : 'bg-white text-[var(--ink)] border-[var(--border-soft)] hover:bg-[var(--surface-subtle)]'
          }`}
        >
          Riwayat &amp; Rekap ({history.length})
        </button>
      </div>

      {tab === 'input' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Session Form & Attendance Tap List */}
          <div className="lg:col-span-7 space-y-5">
            <section className="card-ledger p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold m-0">
                  {editingId ? 'Perbarui Data Sesi' : '1. Jadwal & Materi Sesi'}
                </h2>
                {editingId ? (
                  <button type="button" onClick={resetForm} className="btn-secondary min-h-[38px] text-xs px-3">
                    Batal Edit
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="abs-tanggal" className="field-label">Tanggal</label>
                  <input
                    id="abs-tanggal"
                    type="date"
                    value={tanggal}
                    onChange={(e) => { setTanggal(e.target.value); setManualWaText(null); }}
                    className="field-input"
                  />
                </div>
                <div>
                  <label htmlFor="abs-pengajar" className="field-label">Guru / Pengajar</label>
                  <select
                    id="abs-pengajar"
                    value={pengajarId}
                    onChange={(e) => setPengajarId(e.target.value)}
                    className="field-select"
                  >
                    {staffList.map((st) => (
                      <option key={st.id} value={st.id}>{st.nama_singkat}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Holiday toggle + preset sesi waktu */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="field-label m-0">Sesi Waktu Pengajian</span>
                  <label className="inline-flex items-center gap-2 text-sm font-medium text-[var(--ink)]">
                    <input
                      type="checkbox"
                      checked={isHariLibur}
                      onChange={(e) => setIsHariLibur(e.target.checked)}
                      className="w-4 h-4 accent-[var(--green)]"
                    />
                    <span>Hari Libur Sekolah (tampilkan sesi pagi)</span>
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  {visiblePresets.map((p) => {
                    const active = !customSesi.trim() && sesiWaktu === p.label;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => { setSesiWaktu(p.label); setCustomSesi(''); setManualWaText(null); }}
                        className={`min-h-[44px] px-3 rounded-[6px] text-sm font-semibold border transition-colors ${
                          active
                            ? 'bg-[var(--green-tint)] text-[var(--green-hover)] border-[var(--green)]'
                            : 'bg-white text-[var(--ink)] border-[var(--border-soft)] hover:bg-[var(--surface-subtle)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                <div>
                  <label htmlFor="abs-custom-sesi" className="sr-only">Sesi waktu custom</label>
                  <input
                    id="abs-custom-sesi"
                    type="text"
                    value={customSesi}
                    onChange={(e) => { setCustomSesi(e.target.value); setManualWaText(null); }}
                    placeholder="Atau ketik waktu khusus (opsional, mis. Subuh, Ba'da Ashar)"
                    className="field-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="abs-jenis" className="field-label">Jenis Kegiatan</label>
                  <select
                    id="abs-jenis"
                    value={jenisId}
                    onChange={(e) => handleSelectJenis(e.target.value)}
                    className="field-select"
                  >
                    {jenisList.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.nama} ({j.cakupan === 'per_kelas' ? 'Per Kelas' : 'Gabungan'})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedJenis?.cakupan === 'per_kelas' ? (
                  <div>
                    <label htmlFor="abs-kelas" className="field-label">Kelas</label>
                    <select
                      id="abs-kelas"
                      value={kelasId}
                      onChange={(e) => { setKelasId(e.target.value); setKitabId(''); setManualWaText(null); }}
                      className="field-select"
                    >
                      {kelasList.map((k) => (
                        <option key={k.id} value={k.id}>{k.label_file}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="flex items-end">
                    <div className="w-full min-h-[44px] px-3 py-2 rounded-[6px] bg-[var(--surface-subtle)] border border-[var(--border-soft)] text-sm text-[var(--ink)] font-medium">
                      Cakupan: Seluruh Santri Aktif ({santriList.length})
                    </div>
                  </div>
                )}
              </div>

              {/* Materi & Halaman */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="abs-kitab" className="field-label">
                    Kitab / Al-Qur&apos;an {selectedJenis?.update_pantau_makna ? '(otomatis arsir makna)' : '(opsional)'}
                  </label>
                  <select
                    id="abs-kitab"
                    value={kitabId}
                    onChange={(e) => { setKitabId(e.target.value); setManualWaText(null); }}
                    className="field-select"
                  >
                    <option value="">-- Tidak pilih kitab tertentu --</option>
                    {kitabOptions.map((kb) => (
                      <option key={kb.id} value={kb.id}>
                        {kb.nama} ({kb.total_halaman} hal)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="abs-hal" className="field-label">Halaman (mis. 45-47 atau 12, 14)</label>
                  <input
                    id="abs-hal"
                    type="text"
                    value={halamanExpr}
                    onChange={(e) => { setHalamanExpr(e.target.value); setManualWaText(null); }}
                    placeholder="Contoh: 45-47"
                    className="field-input"
                    style={{ fontFamily: 'ui-monospace, Consolas, monospace' }}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="abs-materi" className="field-label">Keterangan Materi Tambahan (opsional)</label>
                <input
                  id="abs-materi"
                  type="text"
                  value={materiTeks}
                  onChange={(e) => { setMateriTeks(e.target.value); setManualWaText(null); }}
                  placeholder="Contoh: Tadarus Juz 5, atau Nasehat tentang Adab"
                  className="field-input"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm font-medium text-[var(--ink)] pt-1">
                <input
                  type="checkbox"
                  checked={hitungRapot}
                  onChange={(e) => setHitungRapot(e.target.checked)}
                  className="w-4 h-4 accent-[var(--green)]"
                />
                <span>Masukkan ketidakhadiran sesi ini ke Rekap Absensi Rapot</span>
              </label>
            </section>

            {/* Step 2: Fast Attendance List */}
            <section className="card-ledger p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold m-0">
                    2. Daftar Kehadiran ({participantSantri.length} Santri)
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)] m-0 mt-0.5">
                    Default semua Hadir. Ketuk status hanya bagi santri yang tidak hadir.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { setStatusMap({}); setManualWaText(null); }}
                  className="btn-secondary min-h-[38px] text-xs px-3 shrink-0"
                >
                  Set Semua Hadir
                </button>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <span className="badge-status status-hadir">Hadir: {counts.hadir}</span>
                <span className="badge-status status-alfa">Alfa: {counts.alfa}</span>
                <span className="badge-status status-pulang">Pulang: {counts.pulang}</span>
                <span className="badge-status status-sakit">Sakit: {counts.sakit}</span>
                <span className="badge-status status-izin">Izin: {counts.izin}</span>
              </div>

              <div>
                <label htmlFor="abs-search-santri" className="sr-only">Cari nama santri</label>
                <input
                  id="abs-search-santri"
                  type="search"
                  value={searchSantri}
                  onChange={(e) => setSearchSantri(e.target.value)}
                  placeholder="Cari nama lengkap atau panggilan..."
                  className="field-input"
                />
              </div>

              {filteredParticipants.length === 0 ? (
                <div className="p-5 rounded-[6px] bg-[var(--canvas)] border border-dashed border-[var(--border)] text-center text-sm text-[var(--ink-muted)]">
                  Tidak ada santri yang cocok dengan pencarian / kelas ini.
                </div>
              ) : (
                <ul className="list-none m-0 p-0 divide-y divide-[var(--border-soft)]">
                  {filteredParticipants.map((s) => {
                    const currStatus = statusMap[s.id] || 'hadir';
                    return (
                      <li key={s.id} className="py-3 flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-bold text-sm text-[var(--ink)]">
                              {s.nama_panggilan}
                            </span>
                            <span className="text-xs text-[var(--ink-muted)] ml-2">
                              {s.nama_lengkap}
                            </span>
                          </div>
                          <span className="text-xs font-semibold text-[var(--ink-muted)] shrink-0">
                            {s.jenis_kelamin === 'P' ? 'Perempuan' : 'Laki-laki'}
                          </span>
                        </div>
                        <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={`Status kehadiran ${s.nama_lengkap}`}>
                          {STATUS_OPTS.map((opt) => {
                            const active = currStatus === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                  setStatusMap((prev) => ({ ...prev, [s.id]: opt.value }));
                                  setManualWaText(null);
                                }}
                                className={`min-h-[44px] px-1 rounded-[6px] border text-xs font-bold transition-colors ${
                                  active
                                    ? opt.activeCls
                                    : 'bg-white text-[var(--ink-muted)] border-[var(--border-soft)] hover:bg-[var(--surface-subtle)]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Right: Live WhatsApp Template Preview & Save */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24 card-ledger p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold m-0">3. Preview Laporan WhatsApp</h2>
              {manualWaText !== null ? (
                <button
                  type="button"
                  onClick={() => setManualWaText(null)}
                  className="text-xs font-semibold text-[var(--green)] underline"
                >
                  Reset ke otomatis
                </button>
              ) : null}
            </div>

            <div>
              <label htmlFor="abs-wa-preview" className="sr-only">Teks laporan WhatsApp</label>
              <textarea
                id="abs-wa-preview"
                rows={16}
                value={displayedWa}
                onChange={(e) => setManualWaText(e.target.value)}
                className="field-textarea leading-relaxed text-sm"
              />
            </div>

            <div className="text-xs text-[var(--ink-muted)] bg-[var(--canvas)] p-3 rounded-[6px] border border-[var(--border-soft)] space-y-1">
              <div>
                <strong>Pantau Makna:</strong>{' '}
                {selectedJenis?.update_pantau_makna && kitabId && halamanExpr
                  ? `${counts.hadir} santri Hadir langsung terarsir Hal. ${halamanExpr}, ${counts.kurang} santri masuk daftar Nambal.`
                  : 'Tidak mengubah lembar Pantau Makna.'}
              </div>
              <div>
                <strong>Absensi Rapot:</strong>{' '}
                {hitungRapot
                  ? `Dihitung otomatis per sesi (Pulang masuk ke kolom Sambang bulan ${getBulanUpperFromDate(tanggal)}).`
                  : 'Tidak dihitung ke rekap absensi rapot.'}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(true)}
                className="btn-primary w-full min-h-[48px]"
              >
                <CopyIcon size={18} />
                <span>{saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan & Salin WA' : 'Simpan & Salin Laporan WA'}</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(false)}
                  className="btn-secondary text-sm"
                >
                  Simpan Saja
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyOnly(displayedWa)}
                  className="btn-secondary text-sm"
                >
                  Salin Teks Saja
                </button>
              </div>
            </div>
          </aside>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Filters */}
          <section className="card-ledger p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="hist-month" className="field-label">Bulan</label>
              <input
                id="hist-month"
                type="month"
                value={filterMonth}
                onChange={(e) => setFilterMonth(e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="hist-kelas" className="field-label">Kelas</label>
              <select
                id="hist-kelas"
                value={filterKelas}
                onChange={(e) => setFilterKelas(e.target.value)}
                className="field-select"
              >
                <option value="">Semua Kelas</option>
                {kelasList.map((k) => (
                  <option key={k.id} value={k.id}>{k.label_file}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="hist-jenis" className="field-label">Jenis Kegiatan</label>
              <select
                id="hist-jenis"
                value={filterJenis}
                onChange={(e) => setFilterJenis(e.target.value)}
                className="field-select"
              >
                <option value="">Semua Kegiatan</option>
                {jenisList.map((j) => (
                  <option key={j.id} value={j.id}>{j.nama}</option>
                ))}
              </select>
            </div>
          </section>

          {/* Session History List */}
          <section className="card-ledger overflow-hidden">
            <div className="p-4 border-b border-[var(--border-soft)]">
              <h2 className="text-base font-bold m-0">Riwayat Sesi Pengajian ({filteredHistory.length})</h2>
            </div>
            {filteredHistory.length === 0 ? (
              <div className="p-6 text-center text-sm text-[var(--ink-muted)]">
                Belum ada sesi pengajian pada bulan dan filter ini.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-soft)]">
                {filteredHistory.map((item) => {
                  const participants = (item.absensi_sesi || [])
                    .filter((a) => a.santri)
                    .map((a) => ({
                      id: a.santri!.id,
                      nama_panggilan: a.santri!.nama_panggilan,
                      nama_lengkap: a.santri!.nama_lengkap,
                      jenis_kelamin: a.santri!.jenis_kelamin,
                      status: a.status
                    }));
                  const hadir = participants.filter((p) => p.status === 'hadir').length;
                  const kurang = participants.length - hadir;
                  const waText = buildWaReport({
                    tanggal: item.tanggal,
                    sesiWaktu: item.sesi_waktu,
                    jenisNama: item.jenis_kegiatan?.nama || 'Pengajian',
                    labelWaPrefix: item.jenis_kegiatan?.label_wa_prefix || 'Update Materi',
                    cakupan: item.jenis_kegiatan?.cakupan || 'per_kelas',
                    kelasLabel: item.kurikulum_kelas?.label_file || null,
                    kitabNama: item.kurikulum_kitab?.nama || null,
                    materiTeks: item.materi_teks,
                    halamanExpr: item.halaman_expr,
                    participants,
                    waClosing
                  });
                  const canDelete =
                    currentStaffRole === 'admin' ||
                    item.created_by === currentStaffId ||
                    item.pengajar_id === currentStaffId;

                  return (
                    <article key={item.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-[var(--ink)]">
                          {formatTanggalIndo(item.tanggal)} | {item.sesi_waktu}
                        </div>
                        <div className="text-xs text-[var(--ink-muted)] mt-1">
                          {item.jenis_kegiatan?.nama}
                          {item.kurikulum_kelas ? ` (${item.kurikulum_kelas.label_file})` : ' (Gabungan)'}
                          {item.kurikulum_kitab ? ` | ${item.kurikulum_kitab.nama}` : ''}
                          {item.materi_teks ? ` | ${item.materi_teks}` : ''}
                          {item.halaman_expr ? ` Hal: ${item.halaman_expr}` : ''}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2 text-xs">
                          <span className="badge-status status-hadir">Hadir: {hadir}</span>
                          {kurang > 0 ? <span className="badge-status status-alfa">Kurang: {kurang}</span> : null}
                          {!item.hitung_absensi_rapot ? (
                            <span className="badge-status bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
                              Tidak masuk rapot
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 shrink-0">
                        <button type="button" onClick={() => handleCopyOnly(waText)} className="btn-secondary min-h-[40px] px-3 text-xs">
                          Salin WA
                        </button>
                        <button type="button" onClick={() => loadSessionForEdit(item)} className="btn-secondary min-h-[40px] px-3 text-xs">
                          Edit
                        </button>
                        {canDelete ? (
                          <button type="button" onClick={() => setConfirmDeleteId(item.id)} className="btn-danger min-h-[40px] px-3 text-xs">
                            Hapus
                          </button>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Monthly per-santri recap table */}
          <section className="card-ledger overflow-hidden">
            <div className="p-4 border-b border-[var(--border-soft)]">
              <h2 className="text-base font-bold m-0">
                Rekap Ketidakhadiran Bulan {filterMonth || 'Semua'} (Otomatis untuk Rapot)
              </h2>
              <p className="text-xs text-[var(--ink-muted)] m-0 mt-0.5">
                Dihitung per sesi pengajian yang dicentang masuk rapot. Status Pulang otomatis masuk kolom Sambang.
              </p>
            </div>
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Santri</th>
                    <th>Kelas</th>
                    <th style={{ textAlign: 'center' }}>Alfa</th>
                    <th style={{ textAlign: 'center' }}>Izin</th>
                    <th style={{ textAlign: 'center' }}>Sakit</th>
                    <th style={{ textAlign: 'center' }}>Sambang (Pulang)</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRecap.map((r) => (
                    <tr key={r.id}>
                      <td className="font-semibold">{r.nama}</td>
                      <td className="text-xs uppercase text-[var(--ink-muted)]">{r.kelas}</td>
                      <td style={{ textAlign: 'center' }}>{r.alfa || '-'}</td>
                      <td style={{ textAlign: 'center' }}>{r.izin || '-'}</td>
                      <td style={{ textAlign: 'center' }}>{r.sakit || '-'}</td>
                      <td style={{ textAlign: 'center' }}>{r.sambang || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar
              totalItems={monthlyRecap.length}
              page={safeRecapPage}
              pageSize={recapPageSize}
              onPageChange={setRecapPage}
              onPageSizeChange={(size) => {
                setRecapPageSize(size);
                setRecapPage(1);
              }}
              itemLabel="santri"
            />
          </section>
        </div>
      )}

      {/* Delete confirmation modal */}
      {confirmDeleteId ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="del-sesi-title"
          onClick={() => setConfirmDeleteId(null)}
        >
          <div className="modal-panel max-w-md" onClick={(e) => e.stopPropagation()}>
            <h2 id="del-sesi-title" className="text-lg font-bold m-0">Hapus Sesi Pengajian?</h2>
            <p className="text-sm text-[var(--ink-muted)] mt-2">
              Seluruh absensi dan tanggungan nambal otomatis dari sesi ini akan ikut terhapus.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDeleteId(null)} className="btn-secondary">
                Batal
              </button>
              <button type="button" onClick={() => handleDeleteSession(confirmDeleteId)} className="btn-danger">
                Ya, Hapus Sesi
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

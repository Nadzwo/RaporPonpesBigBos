'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { StaffMember } from '@/types/db';
import { PaginationBar } from '@/components/PaginationBar';

export interface OnboardingSantriItem {
  id: string;
  nama_lengkap: string;
  nama_panggilan: string;
  jenis_kelamin: 'L' | 'P';
  kelas_aktif_id: string;
  kelas_label: string;
  kelas_sekolah: string;
  wali_pamong_id: string | null;
  wali_nama: string;
}

export interface LegacyWaliOption {
  id: string;
  nama_singkat: string;
  nama_lengkap: string;
  santri_count: number;
}

export function OnboardingClient({
  staff,
  kelasList,
  santriList,
  legacyUnlinkedWali
}: {
  staff: StaffMember;
  kelasList: Array<{ id: string; label_file: string; urutan: number }>;
  santriList: OnboardingSantriItem[];
  legacyUnlinkedWali: LegacyWaliOption[];
}) {
  const router = useRouter();
  const isAdmin = staff.role === 'admin';
  const isFirstTime = !staff.onboarding_done;

  const [namaSingkat, setNamaSingkat] = useState(staff.nama_singkat);
  const [namaLengkap, setNamaLengkap] = useState(staff.nama_lengkap);
  const [legacyStaffId, setLegacyStaffId] = useState('');

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    santriList.filter((s) => s.wali_pamong_id === staff.id).map((s) => s.id)
  );
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const [showTray, setShowTray] = useState(false);

  const [search, setSearch] = useState('');
  const [filterKelas, setFilterKelas] = useState('');
  const [filterGender, setFilterGender] = useState('');
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const errorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (errorMsg && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      errorRef.current.focus();
    }
  }, [errorMsg]);

  const legacySantriIds = useMemo(() => {
    if (!legacyStaffId) return new Set<string>();
    return new Set(santriList.filter((s) => s.wali_pamong_id === legacyStaffId).map((s) => s.id));
  }, [legacyStaffId, santriList]);

  const selectedSantriItems = useMemo(() => {
    return santriList.filter((s) => selectedSet.has(s.id));
  }, [santriList, selectedSet]);

  function handleSelectLegacy(nextLegacyId: string) {
    setLegacyStaffId(nextLegacyId);
    const ownedByMe = santriList.filter((s) => s.wali_pamong_id === staff.id).map((s) => s.id);
    if (!nextLegacyId) {
      setSelectedIds(ownedByMe);
      setNamaSingkat(staff.nama_singkat);
      setNamaLengkap(staff.nama_lengkap);
      return;
    }
    const legacyOwned = santriList.filter((s) => s.wali_pamong_id === nextLegacyId);
    const merged = new Set([...ownedByMe, ...legacyOwned.map((s) => s.id)]);
    setSelectedIds(Array.from(merged));
    const chosen = legacyUnlinkedWali.find((w) => w.id === nextLegacyId);
    if (chosen) {
      setNamaSingkat(chosen.nama_singkat);
      setNamaLengkap(chosen.nama_lengkap);
    }
  }

  function isSelectable(s: OnboardingSantriItem): boolean {
    if (isAdmin) return true;
    if (!s.wali_pamong_id) return true;
    if (s.wali_pamong_id === staff.id) return true;
    if (legacyStaffId && s.wali_pamong_id === legacyStaffId) return true;
    return false;
  }

  const filteredSantri = useMemo(() => {
    const q = search.trim().toLowerCase();
    return santriList.filter((s) => {
      if (filterKelas && s.kelas_aktif_id !== filterKelas) return false;
      if (filterGender && s.jenis_kelamin !== filterGender) return false;
      if (onlyAvailable && !isSelectable(s)) return false;
      if (q) {
        const hay = `${s.nama_lengkap} ${s.nama_panggilan} ${s.kelas_label} ${s.wali_nama}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [santriList, search, filterKelas, filterGender, onlyAvailable, legacyStaffId, staff.id, isAdmin]);

  useEffect(() => {
    setPage(1);
  }, [search, filterKelas, filterGender, onlyAvailable, legacyStaffId, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredSantri.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginatedSantri = useMemo(
    () => filteredSantri.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredSantri, safePage, pageSize]
  );

  function toggleSantri(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function selectAllVisible() {
    const next = new Set(selectedIds);
    for (const s of paginatedSantri) {
      if (isSelectable(s)) next.add(s.id);
    }
    setSelectedIds(Array.from(next));
  }

  function clearVisible() {
    const visibleIds = new Set(paginatedSantri.map((s) => s.id));
    setSelectedIds((prev) => prev.filter((id) => !visibleIds.has(id)));
  }

  async function handleSkip() {
    setSaving(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skip: true })
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'Gagal menyimpan status pengaturan awal.');
        setSaving(false);
        return;
      }
      router.push('/');
      router.refresh();
    } catch {
      setErrorMsg('Gagal menghubungi server. Silakan coba lagi.');
      setSaving(false);
    }
  }

  async function handleSave() {
    if (!namaSingkat.trim()) {
      setErrorMsg('Nama singkat wajib diisi.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skip: false,
          nama_singkat: namaSingkat.trim(),
          nama_lengkap: namaLengkap.trim() || namaSingkat.trim(),
          legacy_staff_id: legacyStaffId || null,
          santri_ids: selectedIds
        })
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'Gagal menyimpan santri binaan.');
        setSaving(false);
        return;
      }
      router.push('/');
      router.refresh();
    } catch {
      setErrorMsg('Gagal menghubungi server. Silakan coba lagi.');
      setSaving(false);
    }
  }

  const unassignedCount = santriList.filter((s) => !s.wali_pamong_id).length;

  return (
    <div id="onboarding-top" className="space-y-6 pb-44 md:pb-28">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--border-soft)]">
        <div>
          <h1 className="page-title">
            {isFirstTime ? `Selamat Datang, ${staff.nama_singkat}` : 'Atur Santri Binaan'}
          </h1>
          <p className="page-subtitle">
            {isFirstTime
              ? 'Pilih santri binaan Anda agar ringkasan dan rapot langsung terfilter otomatis. Langkah ini bisa dilewati dan diatur ulang kapan saja.'
              : 'Tambahkan atau ubah daftar santri binaan yang tampil di ringkasan pribadi Anda.'}
          </p>
        </div>
        {!isFirstTime ? (
          <div className="shrink-0">
            <Link href="/" className="btn-secondary">
              Kembali ke Ringkasan
            </Link>
          </div>
        ) : null}
      </section>

      {errorMsg ? (
        <div
          ref={errorRef}
          tabIndex={-1}
          role="alert"
          className="p-3.5 rounded-[6px] text-sm font-medium bg-[var(--danger-bg)] text-[var(--danger-text)] border border-[var(--danger-text)] outline-none"
        >
          {errorMsg}
        </div>
      ) : null}

      {/* Step 1: Profile */}
      <section className="card-ledger p-5 space-y-4">
        <h2 className="text-lg font-bold m-0">1. Profil Singkat Anda</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ob-singkat" className="field-label">
              Nama Singkat (untuk WA &amp; Rapot)
            </label>
            <input
              id="ob-singkat"
              value={namaSingkat}
              onChange={(e) => setNamaSingkat(e.target.value)}
              className="field-input"
              placeholder="Mis. Hafidz atau Ust. Ahmad"
            />
          </div>
          <div>
            <label htmlFor="ob-lengkap" className="field-label">
              Nama Lengkap
            </label>
            <input
              id="ob-lengkap"
              value={namaLengkap}
              onChange={(e) => setNamaLengkap(e.target.value)}
              className="field-input"
              placeholder="Nama lengkap resmi"
            />
          </div>
        </div>
      </section>

      {/* Step 1B: Optional Legacy Profile Claim */}
      {!isAdmin && legacyUnlinkedWali.length > 0 ? (
        <section
          className="p-5 rounded-[8px] space-y-3"
          style={{ background: 'var(--yellow-tint)', border: '1px solid #8f7300' }}
        >
          <div>
            <h2 className="text-lg font-bold m-0 text-[var(--ink)]">
              Sudah terdaftar sebagai Wali Pamong di data lama?
            </h2>
            <p className="text-xs text-[var(--ink)] m-0 mt-1">
              Pilih nama Anda di bawah ini agar seluruh santri binaan dan riwayat lama langsung
              terhubung ke akun Google Anda tanpa membuat profil ganda.
            </p>
          </div>
          <div className="max-w-md">
            <label htmlFor="ob-legacy" className="field-label">
              Tautkan dengan Profil Lama (Opsional)
            </label>
            <select
              id="ob-legacy"
              value={legacyStaffId}
              onChange={(e) => handleSelectLegacy(e.target.value)}
              className="field-select"
            >
              <option value="">Tidak, saya mulai pilih santri sendiri</option>
              {legacyUnlinkedWali.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.nama_lengkap} ({w.santri_count} santri lama)
                </option>
              ))}
            </select>
          </div>
        </section>
      ) : null}

      {/* Step 2: Santri Binaan Selection */}
      <section id="ob-santri-list" className="card-ledger overflow-hidden">
        <div className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold m-0">2. Pilih Santri Binaan Anda</h2>
              <p className="text-xs text-[var(--ink-muted)] m-0 mt-0.5">
                Saat ini ada {unassignedCount} santri belum memiliki wali pamong dari total {santriList.length} santri aktif.
              </p>
            </div>
            <span className="badge-status status-hadir self-start sm:self-auto">
              {selectedIds.length} dipilih
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="ob-search" className="field-label">Cari Santri</label>
              <input
                id="ob-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ketik nama lengkap atau panggilan..."
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="ob-kelas" className="field-label">Kelas Ngaji</label>
              <select
                id="ob-kelas"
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
              <label htmlFor="ob-jk" className="field-label">Laki-laki / Perempuan</label>
              <select
                id="ob-jk"
                value={filterGender}
                onChange={(e) => setFilterGender(e.target.value)}
                className="field-select"
              >
                <option value="">Semua</option>
                <option value="L">Laki-laki (L)</option>
                <option value="P">Perempuan (P)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-sm text-[var(--ink)] select-none min-h-[44px]">
              <input
                type="checkbox"
                checked={onlyAvailable}
                onChange={(e) => setOnlyAvailable(e.target.checked)}
                className="w-4 h-4 accent-[var(--green)]"
              />
              <span>Tampilkan yang belum punya wali &amp; binaan saya saja</span>
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={selectAllVisible}
                disabled={paginatedSantri.length === 0}
                className="btn-secondary min-h-[44px] px-3 text-xs"
              >
                Pilih halaman ini ({paginatedSantri.filter(isSelectable).length})
              </button>
              <button
                type="button"
                onClick={clearVisible}
                disabled={paginatedSantri.length === 0}
                className="btn-secondary min-h-[44px] px-3 text-xs"
              >
                Bersihkan halaman ini
              </button>
            </div>
          </div>

          {filteredSantri.length === 0 ? (
            <div className="p-6 rounded-[8px] bg-[var(--canvas)] border border-dashed border-[var(--border)] text-center">
              <p className="m-0 text-sm font-semibold text-[var(--ink)]">
                Tidak ada santri yang cocok dengan filter saat ini.
              </p>
              <p className="m-0 mt-1 text-xs text-[var(--ink-muted)]">
                Coba hapus kata kunci pencarian atau tampilkan juga santri yang sudah memiliki wali pamong.
              </p>
              {onlyAvailable ? (
                <button
                  type="button"
                  onClick={() => setOnlyAvailable(false)}
                  className="btn-secondary mt-3 text-sm"
                >
                  Tampilkan juga santri milik wali lain
                </button>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {paginatedSantri.map((s) => {
                const selectable = isSelectable(s);
                const checked = selectedSet.has(s.id);
                const fromLegacy = legacySantriIds.has(s.id);
                const ownedByOther = Boolean(
                  s.wali_pamong_id &&
                    s.wali_pamong_id !== staff.id &&
                    (!legacyStaffId || s.wali_pamong_id !== legacyStaffId)
                );
                return (
                  <label
                    key={s.id}
                    className={`flex items-start gap-3 p-3 rounded-[8px] border min-h-[56px] transition-colors ${
                      !selectable
                        ? 'bg-[var(--surface-subtle)] border-[var(--border-soft)] opacity-85 cursor-not-allowed'
                        : checked
                          ? 'bg-[var(--green-tint)] border-[var(--green)] cursor-pointer'
                          : 'bg-[var(--canvas)] border-[var(--border-soft)] hover:border-[var(--border)] cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!selectable}
                      onChange={() => toggleSantri(s.id)}
                      className="w-4 h-4 mt-1 shrink-0 accent-[var(--green)]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-[var(--ink)] leading-snug">
                        {s.nama_lengkap}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="badge-meta">{s.kelas_label}</span>
                        {s.kelas_sekolah ? (
                          <span className="badge-role">Kls {s.kelas_sekolah}</span>
                        ) : null}
                        <span className="text-[var(--ink-muted)]">
                          {s.jenis_kelamin === 'P' ? 'Perempuan' : 'Laki-laki'}
                        </span>
                        {fromLegacy ? (
                          <span className="badge-status status-pulang">Data lama</span>
                        ) : ownedByOther && s.wali_nama ? (
                          <span className="badge-status status-sakit">Wali: {s.wali_nama}</span>
                        ) : null}
                      </div>
                      {!selectable ? (
                        <div className="text-xs text-[var(--ink-muted)] mt-1">
                          Sudah dibina {s.wali_nama || 'wali lain'}. Salah wali? Hubungi Admin.
                        </div>
                      ) : null}
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {filteredSantri.length > 0 ? (
          <PaginationBar
            totalItems={filteredSantri.length}
            page={safePage}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            itemLabel="santri"
            scrollAnchorId="ob-santri-list"
          />
        ) : null}
      </section>

      {/* Sticky Bottom Action Bar with Expandable Selection Tray */}
      <div className="onboarding-sticky-bar">
        <div className="ledger-container space-y-2.5">
          {showTray && selectedSantriItems.length > 0 ? (
            <div className="max-h-36 overflow-y-auto pb-2 border-b border-[var(--border-soft)] flex flex-wrap gap-1.5">
              {selectedSantriItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleSantri(item.id)}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-[6px] bg-[var(--green-tint)] border border-[var(--green)] text-xs font-semibold text-[var(--green-hover)]"
                  aria-label={`Hapus ${item.nama_lengkap} dari pilihan`}
                >
                  <span>{item.nama_panggilan}</span>
                  <span aria-hidden="true">&times;</span>
                </button>
              ))}
            </div>
          ) : null}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center justify-between sm:justify-start gap-2">
              <span className="text-sm font-semibold text-[var(--ink)]">
                {selectedIds.length} santri dipilih
              </span>
              {selectedIds.length > 0 ? (
                <button
                  type="button"
                  aria-expanded={showTray}
                  onClick={() => setShowTray((v) => !v)}
                  className="text-xs font-semibold text-[var(--green)] underline min-h-[36px] px-1"
                >
                  {showTray ? 'Tutup Pilihan' : 'Lihat Pilihan'}
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {isFirstTime ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSkip}
                  className="btn-secondary flex-1 sm:flex-none"
                >
                  Lewati Dulu
                </button>
              ) : null}
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="btn-primary flex-1 sm:flex-none"
              >
                {saving
                  ? 'Menyimpan...'
                  : isFirstTime
                    ? 'Simpan & Buka Ringkasan'
                    : 'Simpan Perubahan Binaan'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

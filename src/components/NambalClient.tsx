'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatTanggalIndo } from '@/lib/wa-template';
import type { StaffRole } from '@/types/db';
import { PaginationBar } from '@/components/PaginationBar';
import { ToastRegion, useToast } from '@/components/ToastRegion';

export interface NambalRow {
  id: string;
  santri_id: string;
  kitab_id: string;
  halaman_expr: string;
  alasan_absen: 'alfa' | 'pulang' | 'sakit' | 'izin';
  status: 'belum' | 'selesai';
  diselesaikan_at: string | null;
  santri: {
    id: string;
    nama_lengkap: string;
    nama_panggilan: string;
    kelas_aktif_id: string;
    wali_pamong_id: string | null;
  } | null;
  kurikulum_kitab: { id: string; nama: string } | null;
  sesi_pengajian: { id: string; tanggal: string; sesi_waktu: string } | null;
}

const ALASAN_LABELS: Record<NambalRow['alasan_absen'], string> = {
  alfa: 'Alfa',
  pulang: 'Pulang',
  sakit: 'Sakit',
  izin: 'Izin'
};

export function NambalClient({
  currentStaffId,
  currentStaffRole,
  initialRows,
  kelasList,
  staffList
}: {
  currentStaffId: string;
  currentStaffRole: StaffRole;
  initialRows: NambalRow[];
  kelasList: Array<{ id: string; label_file: string }>;
  staffList: Array<{ id: string; nama_singkat: string }>;
}) {
  const router = useRouter();
  const { toast, notify, dismiss } = useToast();
  const [rows, setRows] = useState<NambalRow[]>(initialRows);

  useEffect(() => {
    setRows(initialRows);
  }, [initialRows]);

  const [filterStatus, setFilterStatus] = useState<'belum' | 'selesai' | 'semua'>('belum');
  const [filterKelas, setFilterKelas] = useState('');
  const [filterWali, setFilterWali] = useState(
    currentStaffRole === 'wali_pamong' ? currentStaffId : ''
  );
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'baris' | 'grup'>('baris');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyGroupId, setBusyGroupId] = useState<string | null>(null);

  const kelasMap = useMemo(
    () => new Map(kelasList.map((k) => [k.id, k.label_file])),
    [kelasList]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterStatus !== 'semua' && r.status !== filterStatus) return false;
      if (filterKelas && r.santri?.kelas_aktif_id !== filterKelas) return false;
      if (filterWali && r.santri?.wali_pamong_id !== filterWali) return false;
      if (q) {
        const hay = `${r.santri?.nama_lengkap || ''} ${r.santri?.nama_panggilan || ''} ${r.kurikulum_kitab?.nama || ''} ${r.halaman_expr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, filterStatus, filterKelas, filterWali, search]);

  useEffect(() => {
    setPage(1);
  }, [filterStatus, filterKelas, filterWali, search, pageSize, viewMode]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  const groupedBySantri = useMemo(() => {
    const map = new Map<
      string,
      {
        santriId: string;
        namaLengkap: string;
        namaPanggilan: string;
        kelasLabel: string;
        items: NambalRow[];
        pendingCount: number;
      }
    >();
    for (const r of filtered) {
      const existing = map.get(r.santri_id);
      if (existing) {
        existing.items.push(r);
        if (r.status === 'belum') existing.pendingCount += 1;
      } else {
        map.set(r.santri_id, {
          santriId: r.santri_id,
          namaLengkap: r.santri?.nama_lengkap || 'Santri',
          namaPanggilan: r.santri?.nama_panggilan || 'santri',
          kelasLabel: kelasMap.get(r.santri?.kelas_aktif_id || '') || r.santri?.kelas_aktif_id || '-',
          items: [r],
          pendingCount: r.status === 'belum' ? 1 : 0
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.pendingCount - a.pendingCount || a.namaLengkap.localeCompare(b.namaLengkap)
    );
  }, [filtered, kelasMap]);

  async function toggleStatus(row: NambalRow, skipUndo = false) {
    const nextStatus = row.status === 'selesai' ? 'belum' : 'selesai';
    setBusyId(row.id);
    try {
      const res = await fetch(`/api/nambal/${row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal memperbarui status.', 'error');
        return;
      }
      setRows((prev) =>
        prev.map((item) =>
          item.id === row.id
            ? {
                ...item,
                status: nextStatus,
                diselesaikan_at: nextStatus === 'selesai' ? new Date().toISOString() : null
              }
            : item
        )
      );
      const updatedRow: NambalRow = {
        ...row,
        status: nextStatus,
        diselesaikan_at: nextStatus === 'selesai' ? new Date().toISOString() : null
      };
      notify(
        nextStatus === 'selesai'
          ? `Tanggungan ${row.santri?.nama_panggilan || 'santri'} selesai. Halaman otomatis terarsir di Pantau Makna.`
          : 'Status dikembalikan menjadi belum selesai. Arsir otomatis dari nambal ini dicabut.',
        'ok',
        skipUndo
          ? undefined
          : {
              actionLabel: 'Urungkan',
              onAction: () => {
                void toggleStatus(updatedRow, true);
              }
            }
      );
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function resolveAllForSantri(santriId: string, namaPanggilan: string, pendingItems: NambalRow[]) {
    if (pendingItems.length === 0) return;
    setBusyGroupId(santriId);
    const doneIds: string[] = [];
    let failed = 0;
    try {
      for (const item of pendingItems) {
        try {
          const res = await fetch(`/api/nambal/${item.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'selesai' })
          });
          if (res.ok) {
            doneIds.push(item.id);
          } else {
            failed += 1;
          }
        } catch {
          failed += 1;
        }
      }
      if (doneIds.length > 0) {
        const doneSet = new Set(doneIds);
        const nowIso = new Date().toISOString();
        setRows((prev) =>
          prev.map((item) =>
            doneSet.has(item.id)
              ? { ...item, status: 'selesai', diselesaikan_at: nowIso }
              : item
          )
        );
        router.refresh();
      }
      if (failed > 0) {
        notify(`${doneIds.length} tanggungan ${namaPanggilan} selesai, ${failed} gagal diperbarui.`, 'error');
      } else {
        notify(`Semua ${doneIds.length} tanggungan ${namaPanggilan} ditandai selesai dan terarsir otomatis.`);
      }
    } finally {
      setBusyGroupId(null);
    }
  }

  return (
    <div id="nambal-top" className="space-y-5">
      <section className="card-ledger p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label htmlFor="nambal-search" className="field-label">Cari Santri / Kitab</label>
          <input
            id="nambal-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ketik nama atau kitab..."
            className="field-input"
          />
        </div>
        <div>
          <label htmlFor="nambal-status" className="field-label">Status Nambal</label>
          <select
            id="nambal-status"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as 'belum' | 'selesai' | 'semua')}
            className="field-select"
          >
            <option value="belum">Belum Selesai</option>
            <option value="selesai">Sudah Selesai</option>
            <option value="semua">Semua Status</option>
          </select>
        </div>
        <div>
          <label htmlFor="nambal-kelas" className="field-label">Kelas</label>
          <select
            id="nambal-kelas"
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
          <label htmlFor="nambal-wali" className="field-label">Wali Pamong</label>
          <select
            id="nambal-wali"
            value={filterWali}
            onChange={(e) => setFilterWali(e.target.value)}
            className="field-select"
          >
            <option value="">Semua Wali</option>
            {staffList.map((st) => (
              <option key={st.id} value={st.id}>{st.nama_singkat}</option>
            ))}
          </select>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[var(--ink-muted)]">
          Menandai selesai otomatis mengarsir halaman di Pantau Makna santri; batal selesai mencabut arsir otomatis tersebut.
        </span>
        {filtered.length > 0 ? (
          <div className="inline-flex rounded-[6px] border border-[var(--border)] overflow-hidden shrink-0" role="group" aria-label="Mode tampilan tanggungan">
            <button
              type="button"
              aria-pressed={viewMode === 'baris'}
              onClick={() => setViewMode('baris')}
              className={`min-h-[44px] px-3 text-xs font-semibold ${
                viewMode === 'baris'
                  ? 'bg-[var(--green)] text-white'
                  : 'bg-white text-[var(--ink)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              Daftar Baris
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'grup'}
              onClick={() => setViewMode('grup')}
              className={`min-h-[44px] px-3 text-xs font-semibold border-l border-[var(--border)] ${
                viewMode === 'grup'
                  ? 'bg-[var(--green)] text-white'
                  : 'bg-white text-[var(--ink)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              Kelompok per Santri
            </button>
          </div>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <section className="card-ledger p-8 text-center">
          <h2 className="text-base font-bold m-0">Tidak ada tanggungan pada filter ini</h2>
          <p className="text-sm text-[var(--ink-muted)] mt-1 m-0">
            Saat ada santri tidak hadir di sesi Pengajian Makna yang mencantumkan kitab &amp; halaman, daftar bolongan otomatis muncul di sini.
          </p>
          {filterWali ? (
            <button
              type="button"
              onClick={() => setFilterWali('')}
              className="btn-secondary mt-4 text-sm"
            >
              Tampilkan Semua Wali Pamong
            </button>
          ) : null}
        </section>
      ) : viewMode === 'grup' ? (
        <section className="space-y-3">
          <h2 className="sr-only">Daftar Tanggungan Nambal per Santri</h2>
          {groupedBySantri.map((group) => {
            const pendingItems = group.items.filter((item) => item.status === 'belum');
            const isGroupBusy = busyGroupId === group.santriId;
            return (
              <article key={group.santriId} className="card-ledger p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-soft)]">
                  <div>
                    <Link
                      href={`/santri/${group.santriId}?tab=nambal`}
                      className="font-bold text-base text-[var(--ink)] hover:text-[var(--green)] no-underline"
                    >
                      {group.namaLengkap}
                    </Link>
                    <div className="text-xs text-[var(--ink-muted)] mt-0.5 flex flex-wrap items-center gap-2">
                      <span className="badge-meta">{group.kelasLabel}</span>
                      <span>{group.items.length} catatan ({group.pendingCount} belum selesai)</span>
                    </div>
                  </div>
                  {pendingItems.length > 0 ? (
                    <button
                      type="button"
                      disabled={isGroupBusy || busyId !== null}
                      onClick={() => resolveAllForSantri(group.santriId, group.namaPanggilan, pendingItems)}
                      className="btn-secondary text-xs shrink-0"
                    >
                      {isGroupBusy ? 'Menyimpan...' : `Selesaikan Semua (${pendingItems.length})`}
                    </button>
                  ) : null}
                </div>

                <ul className="list-none m-0 p-0 divide-y divide-[var(--border-soft)]">
                  {group.items.map((row) => (
                    <li key={row.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--ink)]">
                          {row.kurikulum_kitab?.nama || row.kitab_id} <span className="text-[var(--ink-muted)] font-normal">| Hal. {row.halaman_expr}</span>
                        </div>
                        <div className="text-xs text-[var(--ink-muted)] mt-1 flex flex-wrap items-center gap-2">
                          <span className={`badge-status status-${row.alasan_absen}`}>
                            {ALASAN_LABELS[row.alasan_absen]}
                          </span>
                          {row.status === 'selesai' ? (
                            <span className="badge-status status-hadir">Selesai</span>
                          ) : (
                            <span className="badge-status status-pulang">Belum</span>
                          )}
                          <span>
                            {row.sesi_pengajian?.tanggal ? formatTanggalIndo(row.sesi_pengajian.tanggal) : ''}
                            {row.sesi_pengajian?.sesi_waktu ? ` (${row.sesi_pengajian.sesi_waktu})` : ''}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === row.id || isGroupBusy}
                        onClick={() => toggleStatus(row)}
                        className="btn-secondary text-xs px-3 shrink-0"
                      >
                        {busyId === row.id
                          ? 'Menyimpan...'
                          : row.status === 'selesai'
                            ? 'Batal Selesai'
                            : 'Tandai Selesai'}
                      </button>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </section>
      ) : (
        <section className="card-ledger overflow-hidden">
          <h2 className="sr-only">Daftar Tanggungan Nambal</h2>

          {/* Mobile Card Layout */}
          <div className="md:hidden divide-y divide-[var(--border-soft)]">
            {paginated.map((row) => (
              <article key={row.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/santri/${row.santri_id}?tab=nambal`}
                      className="font-bold text-sm text-[var(--ink)] hover:text-[var(--green)] no-underline block"
                    >
                      {row.santri?.nama_lengkap || 'Santri'}
                    </Link>
                    <div className="text-xs text-[var(--ink-muted)] mt-0.5">
                      {kelasMap.get(row.santri?.kelas_aktif_id || '') || row.santri?.kelas_aktif_id || '-'}
                    </div>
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
                <div className="text-sm text-[var(--ink)]">
                  <strong>{row.kurikulum_kitab?.nama || row.kitab_id}</strong> | Hal. {row.halaman_expr}
                </div>
                <div className="text-xs text-[var(--ink-muted)]">
                  {row.sesi_pengajian?.tanggal ? formatTanggalIndo(row.sesi_pengajian.tanggal) : ''}
                  {row.sesi_pengajian?.sesi_waktu ? ` | ${row.sesi_pengajian.sesi_waktu}` : ''}
                </div>
                <button
                  type="button"
                  disabled={busyId === row.id}
                  onClick={() => toggleStatus(row)}
                  className="btn-secondary w-full text-sm"
                >
                  {busyId === row.id
                    ? 'Menyimpan...'
                    : row.status === 'selesai'
                      ? 'Batal Selesai'
                      : 'Tandai Selesai'}
                </button>
              </article>
            ))}
          </div>

          {/* Desktop Table Layout */}
          <div className="hidden md:block table-scroll">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Santri</th>
                  <th>Kitab &amp; Halaman</th>
                  <th>Sesi Asal</th>
                  <th>Alasan</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link
                        href={`/santri/${row.santri_id}?tab=nambal`}
                        className="font-bold text-[var(--ink)] hover:text-[var(--green)] no-underline"
                      >
                        {row.santri?.nama_lengkap || 'Santri'}
                      </Link>
                      <div className="text-xs text-[var(--ink-muted)]">
                        {kelasMap.get(row.santri?.kelas_aktif_id || '') || row.santri?.kelas_aktif_id || '-'}
                      </div>
                    </td>
                    <td>
                      <div className="font-semibold">{row.kurikulum_kitab?.nama || row.kitab_id}</div>
                      <div className="text-xs text-[var(--ink-muted)]">Hal. {row.halaman_expr}</div>
                    </td>
                    <td className="text-xs text-[var(--ink-muted)]">
                      <div>{row.sesi_pengajian?.tanggal ? formatTanggalIndo(row.sesi_pengajian.tanggal) : ''}</div>
                      <div>{row.sesi_pengajian?.sesi_waktu || ''}</div>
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
                        disabled={busyId === row.id}
                        onClick={() => toggleStatus(row)}
                        className="btn-secondary text-xs px-3"
                      >
                        {busyId === row.id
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
          <PaginationBar
            totalItems={filtered.length}
            page={safePage}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            itemLabel="tanggungan"
            scrollAnchorId="nambal-top"
          />
        </section>
      )}

      <ToastRegion toast={toast} onDismiss={dismiss} />
    </div>
  );
}

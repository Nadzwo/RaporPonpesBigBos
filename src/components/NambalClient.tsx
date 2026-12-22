'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatTanggalIndo } from '@/lib/wa-template';
import { PaginationBar } from '@/components/PaginationBar';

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

export function NambalClient({
  initialRows,
  kelasList,
  staffList
}: {
  initialRows: NambalRow[];
  kelasList: Array<{ id: string; label_file: string }>;
  staffList: Array<{ id: string; nama_singkat: string }>;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<NambalRow[]>(initialRows);
  const [filterStatus, setFilterStatus] = useState<'belum' | 'selesai' | 'semua'>('belum');
  const [filterKelas, setFilterKelas] = useState('');
  const [filterWali, setFilterWali] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);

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
  }, [filterStatus, filterKelas, filterWali, search, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  async function toggleStatus(row: NambalRow) {
    const nextStatus = row.status === 'selesai' ? 'belum' : 'selesai';
    setBusyId(row.id);
    setToast(null);
    try {
      const res = await fetch(`/api/nambal/${row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus })
      });
      const json = await res.json();
      if (!res.ok) {
        setToast({ text: json.error || 'Gagal memperbarui status.', tone: 'error' });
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
      setToast({
        text:
          nextStatus === 'selesai'
            ? `Tanggungan ${row.santri?.nama_panggilan || 'santri'} ditandai selesai. Halaman otomatis terarsir di Pantau Makna.`
            : 'Status dikembalikan menjadi belum selesai.',
        tone: 'ok'
      });
      router.refresh();
    } catch {
      setToast({ text: 'Gagal menghubungi server.', tone: 'error' });
    } finally {
      setBusyId(null);
      window.setTimeout(() => setToast(null), 3500);
    }
  }

  return (
    <div className="space-y-5">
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

      {filtered.length === 0 ? (
        <section className="card-ledger p-8 text-center">
          <h2 className="text-base font-bold m-0">Tidak ada tanggungan pada filter ini</h2>
          <p className="text-sm text-[var(--ink-muted)] mt-1 m-0">
            Saat ada santri tidak hadir di sesi Pengajian Makna yang mencantumkan kitab &amp; halaman, daftar bolongan otomatis muncul di sini.
          </p>
        </section>
      ) : (
        <section className="card-ledger overflow-hidden">
          <div className="table-scroll">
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
                        href={`/santri/${row.santri_id}`}
                        className="font-bold text-[var(--ink)] hover:text-[var(--green)] no-underline"
                      >
                        {row.santri?.nama_lengkap || 'Santri'}
                      </Link>
                      <div className="text-xs text-[var(--ink-muted)]">
                        {row.santri?.kelas_aktif_id?.toUpperCase()}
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
                        {row.alasan_absen.toUpperCase()}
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
                        className={row.status === 'selesai' ? 'btn-secondary min-h-[40px] text-xs px-3' : 'btn-primary min-h-[40px] text-xs px-3'}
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
          />
        </section>
      )}

      {toast ? (
        <div role="status" className="toast-banner" data-tone={toast.tone}>
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-white underline text-xs font-semibold shrink-0"
          >
            Tutup
          </button>
        </div>
      ) : null}
    </div>
  );
}

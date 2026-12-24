'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import JSZip from 'jszip';
import type { StaffRole } from '@/types/db';
import { parseDateToIso } from '@/lib/wa-template';
import { DownloadIcon } from '@/components/Icons';
import { PaginationBar } from '@/components/PaginationBar';
import { ModalDialog } from '@/components/ModalDialog';
import { ToastRegion, useToast } from '@/components/ToastRegion';

export interface SantriListItem {
  id: string;
  nis: string;
  nama_lengkap: string;
  nama_panggilan: string;
  jenis_kelamin: 'L' | 'P';
  kelas_aktif_id: string;
  wali_pamong_id: string | null;
  tanggal_masuk: string;
  status: 'aktif' | 'lulus' | 'pindah';
  pending_nambal: number;
  alquran_percent: number;
  wali_nama: string;
  kelas_label: string;
}

interface ParsedImportRow {
  nama_lengkap: string;
  nama_panggilan: string;
  jenis_kelamin: string;
  kelas: string;
  wali_pamong: string;
  tanggal_masuk: string;
  nis: string;
}

function splitDelimitedLine(line: string, sep: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function parseBulkText(raw: string): ParsedImportRow[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const result: ParsedImportRow[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const sep = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
    const cols = splitDelimitedLine(line, sep);
    if (cols.length === 0 || !cols[0]) continue;
    // Skip header row
    if (i === 0 && /nama\s*lengkap|^nama$/i.test(cols[0])) continue;
    result.push({
      nama_lengkap: cols[0] || '',
      nama_panggilan: cols[1] || '',
      jenis_kelamin: cols[2] || 'L',
      kelas: cols[3] || 'Bacaan',
      wali_pamong: cols[4] || '',
      tanggal_masuk: cols[5] || '',
      nis: cols[6] || ''
    });
  }
  return result;
}

function dedupeZipFilename(name: string, used: Set<string>): string {
  if (!used.has(name)) {
    used.add(name);
    return name;
  }
  const dotIdx = name.lastIndexOf('.');
  const base = dotIdx > 0 ? name.slice(0, dotIdx) : name;
  const ext = dotIdx > 0 ? name.slice(dotIdx) : '';
  let counter = 2;
  while (used.has(`${base}_${counter}${ext}`)) {
    counter += 1;
  }
  const unique = `${base}_${counter}${ext}`;
  used.add(unique);
  return unique;
}

export function SantriListClient({
  currentStaffId,
  currentStaffRole,
  initialSantri,
  kelasList,
  waliList,
  initialKelasFilter,
  initialWaliFilter
}: {
  currentStaffId: string;
  currentStaffRole: StaffRole;
  initialSantri: SantriListItem[];
  kelasList: Array<{ id: string; label_file: string }>;
  waliList: Array<{ id: string; nama_singkat: string }>;
  initialKelasFilter: string;
  initialWaliFilter: string;
}) {
  const router = useRouter();
  const isAdmin = currentStaffRole === 'admin';
  const { toast, notify, dismiss } = useToast(4500);
  const [santriRows, setSantriRows] = useState<SantriListItem[]>(initialSantri);
  useEffect(() => {
    setSantriRows(initialSantri);
  }, [initialSantri]);

  const [search, setSearch] = useState('');
  const [filterKelas, setFilterKelas] = useState(initialKelasFilter);
  const [filterWali, setFilterWali] = useState(
    initialWaliFilter || (currentStaffRole === 'wali_pamong' ? currentStaffId : '')
  );
  const [filterGender, setFilterGender] = useState('');
  const [filterStatus, setFilterStatus] = useState<'aktif' | 'semua'>('aktif');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [editingSantri, setEditingSantri] = useState<SantriListItem | null>(null);
  const [editForm, setEditForm] = useState({
    nama_lengkap: '',
    nama_panggilan: '',
    jenis_kelamin: 'L' as 'L' | 'P',
    kelas_aktif_id: 'bacaan',
    wali_pamong_id: '',
    tanggal_masuk: '',
    nis: '',
    status: 'aktif' as 'aktif' | 'lulus' | 'pindah'
  });
  const [editBusy, setEditBusy] = useState(false);
  const [deletingSantri, setDeletingSantri] = useState<SantriListItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Add form state
  const [addNama, setAddNama] = useState('');
  const [addPanggilan, setAddPanggilan] = useState('');
  const [addJk, setAddJk] = useState<'L' | 'P'>('L');
  const [addKelas, setAddKelas] = useState('bacaan');
  const [addWali, setAddWali] = useState(
    currentStaffRole === 'wali_pamong' ? currentStaffId : ''
  );
  const [addTgl, setAddTgl] = useState('');
  const [addNis, setAddNis] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Import state
  const [importRaw, setImportRaw] = useState('');
  const [importBusy, setImportBusy] = useState(false);

  // Batch ZIP state
  const [zipBusy, setZipBusy] = useState(false);
  const [zipProgress, setZipProgress] = useState({ done: 0, total: 0 });
  const [zipFailures, setZipFailures] = useState<Array<{ santri: SantriListItem; reason: string }>>([]);
  const zipAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      zipAbortRef.current?.abort();
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return santriRows.filter((s) => {
      if (filterStatus === 'aktif' && s.status !== 'aktif') return false;
      if (filterKelas && s.kelas_aktif_id !== filterKelas) return false;
      if (filterWali === '__unassigned__') {
        if (s.wali_pamong_id) return false;
      } else if (filterWali && s.wali_pamong_id !== filterWali) {
        return false;
      }
      if (filterGender && s.jenis_kelamin !== filterGender) return false;
      if (q) {
        const hay = `${s.nama_lengkap} ${s.nama_panggilan} ${s.nis} ${s.wali_nama}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [santriRows, search, filterKelas, filterWali, filterGender, filterStatus]);

  useEffect(() => {
    setPage(1);
  }, [search, filterKelas, filterWali, filterGender, filterStatus, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  const parsedImport = useMemo(() => parseBulkText(importRaw), [importRaw]);

  const isEmptyNewWali =
    currentStaffRole === 'wali_pamong' &&
    filterWali === currentStaffId &&
    !search.trim() &&
    !filterKelas &&
    !filterGender &&
    filtered.length === 0;

  async function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!addNama.trim()) {
      notify('Nama lengkap wajib diisi.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/santri', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nama_lengkap: addNama,
          nama_panggilan: addPanggilan,
          jenis_kelamin: addJk,
          kelas_aktif_id: addKelas,
          wali_pamong_id: addWali || null,
          tanggal_masuk: addTgl,
          nis: addNis
        })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal menambah santri.', 'error');
        return;
      }
      if (json.data?.id) {
        const created = json.data;
        const kelasLabel =
          kelasList.find((k) => k.id === created.kelas_aktif_id)?.label_file ||
          created.kelas_aktif_id;
        const waliNama = created.wali_pamong_id
          ? waliList.find((w) => w.id === created.wali_pamong_id)?.nama_singkat || ''
          : '';
        const newItem: SantriListItem = {
          id: created.id,
          nis: created.nis || '',
          nama_lengkap: created.nama_lengkap,
          nama_panggilan: created.nama_panggilan || created.nama_lengkap.split(' ')[0],
          jenis_kelamin: created.jenis_kelamin,
          kelas_aktif_id: created.kelas_aktif_id,
          wali_pamong_id: created.wali_pamong_id || null,
          tanggal_masuk: created.tanggal_masuk || '',
          status: created.status || 'aktif',
          pending_nambal: 0,
          alquran_percent: 0,
          wali_nama: waliNama,
          kelas_label: kelasLabel
        };
        setSantriRows((prev) =>
          [...prev, newItem].sort((a, b) => a.nama_lengkap.localeCompare(b.nama_lengkap))
        );
      }
      setShowAdd(false);
      setAddNama('');
      setAddPanggilan('');
      setAddTgl('');
      setAddNis('');
      notify('Santri baru berhasil ditambahkan.');
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  function openEditModal(s: SantriListItem) {
    setEditingSantri(s);
    setEditForm({
      nama_lengkap: s.nama_lengkap,
      nama_panggilan: s.nama_panggilan,
      jenis_kelamin: s.jenis_kelamin,
      kelas_aktif_id: s.kelas_aktif_id,
      wali_pamong_id: s.wali_pamong_id || '',
      tanggal_masuk: s.tanggal_masuk || '',
      nis: s.nis || '',
      status: s.status
    });
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSantri) return;
    if (!editForm.nama_lengkap.trim()) {
      notify('Nama lengkap wajib diisi.', 'error');
      return;
    }
    setEditBusy(true);
    try {
      const res = await fetch(`/api/santri/${encodeURIComponent(editingSantri.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          santri: {
            nama_lengkap: editForm.nama_lengkap,
            nama_panggilan: editForm.nama_panggilan,
            jenis_kelamin: editForm.jenis_kelamin,
            kelas_aktif_id: editForm.kelas_aktif_id,
            wali_pamong_id: editForm.wali_pamong_id || null,
            tanggal_masuk: editForm.tanggal_masuk,
            nis: editForm.nis,
            status: editForm.status
          }
        })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal memperbarui data santri.', 'error');
        return;
      }
      const nextKelasLabel =
        kelasList.find((k) => k.id === editForm.kelas_aktif_id)?.label_file ||
        editForm.kelas_aktif_id;
      const nextWaliNama = editForm.wali_pamong_id
        ? waliList.find((w) => w.id === editForm.wali_pamong_id)?.nama_singkat || ''
        : '';
      setSantriRows((prev) =>
        prev.map((row) =>
          row.id === editingSantri.id
            ? {
                ...row,
                nama_lengkap: editForm.nama_lengkap.trim(),
                nama_panggilan: editForm.nama_panggilan.trim() || row.nama_panggilan,
                jenis_kelamin: editForm.jenis_kelamin,
                kelas_aktif_id: editForm.kelas_aktif_id,
                kelas_label: nextKelasLabel,
                wali_pamong_id: editForm.wali_pamong_id || null,
                wali_nama: nextWaliNama,
                tanggal_masuk: editForm.tanggal_masuk.trim(),
                nis: editForm.nis.trim(),
                status: editForm.status
              }
            : row
        )
      );
      setEditingSantri(null);
      notify('Data santri berhasil diperbarui.');
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setEditBusy(false);
    }
  }

  async function handleDeleteSantri(s: SantriListItem) {
    setDeleteBusy(true);
    try {
      const res = await fetch(`/api/santri/${encodeURIComponent(s.id)}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal menghapus santri.', 'error');
        return;
      }
      setSantriRows((prev) => prev.filter((row) => row.id !== s.id));
      setDeletingSantri(null);
      notify(`Santri ${s.nama_lengkap} berhasil dihapus.`);
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setDeleteBusy(false);
    }
  }

  async function handleCsvFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setImportRaw(text);
    } catch {
      notify('Gagal membaca berkas CSV.', 'error');
    }
  }

  async function handleImportSubmit() {
    if (parsedImport.length === 0) {
      notify('Belum ada baris data valid untuk diimpor.', 'error');
      return;
    }
    setImportBusy(true);
    try {
      const res = await fetch('/api/santri/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: parsedImport })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal mengimpor santri.', 'error');
        return;
      }
      setShowImport(false);
      setImportRaw('');
      notify(`Impor selesai: ${json.inserted} ditambahkan, ${json.updated} diperbarui.`);
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setImportBusy(false);
    }
  }

  function handleCancelZip() {
    zipAbortRef.current?.abort();
    zipAbortRef.current = null;
  }

  async function handleBatchZip(customList?: SantriListItem[]) {
    const targetList = customList ? [...customList] : [...filtered];
    if (targetList.length === 0) {
      notify('Tidak ada santri pada filter saat ini.', 'error');
      return;
    }

    const snapshotTag = customList
      ? 'UlangiGagal'
      : filterKelas ||
        (filterWali === '__unassigned__'
          ? 'TanpaWali'
          : filterWali
            ? waliList.find((w) => w.id === filterWali)?.nama_singkat
            : 'Semua') ||
        'Semua';

    const controller = new AbortController();
    zipAbortRef.current = controller;

    setZipFailures([]);
    setZipBusy(true);
    setZipProgress({ done: 0, total: targetList.length });

    const santriById = new Map(targetList.map((s) => [s.id, s]));
    const finalZip = new JSZip();
    const usedNames = new Set<string>();
    const succeededIds = new Set<string>();
    const failedMap = new Map<string, string>();

    const chunkQueue: string[][] = [];
    const CHUNK_SIZE = 4;
    for (let i = 0; i < targetList.length; i += CHUNK_SIZE) {
      chunkQueue.push(targetList.slice(i, i + CHUNK_SIZE).map((s) => s.id));
    }

    const updateProgress = () => {
      const doneCount = Math.min(targetList.length, succeededIds.size + failedMap.size);
      setZipProgress({ done: doneCount, total: targetList.length });
    };

    const runBatchRequest = async (chunkIds: string[], isRetry: boolean) => {
      try {
        const res = await fetch('/api/pdf/batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ santriIds: chunkIds }),
          signal: controller.signal
        });

        if (!res.ok) {
          let errMsg = `HTTP ${res.status}`;
          try {
            const errJson = await res.json();
            if (errJson?.error) errMsg = String(errJson.error);
          } catch {
            // keep HTTP status message
          }
          for (const id of chunkIds) {
            if (!succeededIds.has(id)) failedMap.set(id, errMsg);
          }
          updateProgress();
          return;
        }

        const remainingRaw = res.headers.get('X-Batch-Remaining') || '';
        const remainingIds = remainingRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const remainingSet = new Set(remainingIds);

        const failedRaw = res.headers.get('X-Batch-Failed') || '';
        const batchFailedIds = new Set<string>();
        if (failedRaw) {
          try {
            const parsed = JSON.parse(decodeURIComponent(failedRaw)) as Array<{ id: string; error: string }>;
            for (const f of parsed) {
              if (f?.id) {
                batchFailedIds.add(f.id);
                if (!succeededIds.has(f.id)) {
                  failedMap.set(f.id, f.error || 'Gagal membuat PDF.');
                }
              }
            }
          } catch {
            // ignore malformed header
          }
        }

        const buffer = await res.arrayBuffer();
        const batchZip = await JSZip.loadAsync(buffer);
        const entries = Object.values(batchZip.files).filter((entry) => !entry.dir);
        for (const entry of entries) {
          const bytes = await entry.async('uint8array');
          finalZip.file(dedupeZipFilename(entry.name, usedNames), bytes);
        }

        for (const id of chunkIds) {
          if (remainingSet.has(id) || batchFailedIds.has(id)) continue;
          succeededIds.add(id);
          failedMap.delete(id);
        }

        if (remainingIds.length > 0) {
          const requeueSize = isRetry ? 1 : 3;
          for (let i = 0; i < remainingIds.length; i += requeueSize) {
            chunkQueue.push(remainingIds.slice(i, i + requeueSize));
          }
        }
        updateProgress();
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const msg = err instanceof Error ? err.message : 'Koneksi terputus.';
        for (const id of chunkIds) {
          if (!succeededIds.has(id)) failedMap.set(id, msg);
        }
        updateProgress();
      }
    };

    async function batchWorker() {
      while (chunkQueue.length > 0) {
        if (controller.signal.aborted) break;
        const chunk = chunkQueue.shift();
        if (!chunk || chunk.length === 0) continue;
        await runBatchRequest(chunk, false);
      }
    }

    await Promise.all([batchWorker(), batchWorker()]);

    // Auto-retry pass 1: smaller batch (2 santri, sequential)
    if (!controller.signal.aborted && failedMap.size > 0) {
      const retryIds = Array.from(failedMap.keys());
      for (let i = 0; i < retryIds.length; i += 2) {
        if (controller.signal.aborted) break;
        chunkQueue.push(retryIds.slice(i, i + 2));
      }
      while (chunkQueue.length > 0) {
        if (controller.signal.aborted) break;
        const chunk = chunkQueue.shift();
        if (!chunk || chunk.length === 0) continue;
        await runBatchRequest(chunk, true);
      }
    }

    // Auto-retry pass 2: single PDF endpoint sequentially for any remaining failures
    if (!controller.signal.aborted && failedMap.size > 0) {
      const singleRetryIds = Array.from(failedMap.keys());
      for (const id of singleRetryIds) {
        if (controller.signal.aborted) break;
        const s = santriById.get(id);
        try {
          const res = await fetch(`/api/pdf/${encodeURIComponent(id)}`, {
            signal: controller.signal
          });
          if (!res.ok) {
            let errMsg = `HTTP ${res.status}`;
            try {
              const errJson = await res.json();
              if (errJson?.error) errMsg = String(errJson.error);
            } catch {
              // keep HTTP status
            }
            failedMap.set(id, errMsg);
          } else {
            const disp = res.headers.get('Content-Disposition') || '';
            const match = disp.match(/filename="([^"]+)"/);
            const rawName = match ? match[1] : `${s?.nama_lengkap || id}.pdf`;
            const bytes = new Uint8Array(await res.arrayBuffer());
            finalZip.file(dedupeZipFilename(rawName, usedNames), bytes);
            succeededIds.add(id);
            failedMap.delete(id);
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') break;
          failedMap.set(id, err instanceof Error ? err.message : 'Koneksi terputus.');
        }
        updateProgress();
      }
    }

    zipAbortRef.current = null;

    if (controller.signal.aborted) {
      setZipBusy(false);
      notify('Unduh ZIP dibatalkan.');
      return;
    }

    const remainingFailures: Array<{ santri: SantriListItem; reason: string }> = [];
    for (const [id, reason] of failedMap.entries()) {
      const santri = santriById.get(id);
      if (santri) remainingFailures.push({ santri, reason });
    }
    setZipFailures(remainingFailures);

    if (succeededIds.size === 0) {
      setZipBusy(false);
      notify('Gagal membuat berkas PDF ZIP. Lihat daftar error di atas tabel.', 'error');
      return;
    }

    const zipBlob = await finalZip.generateAsync({ type: 'blob', compression: 'STORE' });
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Rapot_Ponpes_BIG_${snapshotTag}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setZipBusy(false);
    notify(
      remainingFailures.length > 0
        ? `ZIP diunduh (${succeededIds.size} berhasil, ${remainingFailures.length} gagal).`
        : `ZIP berisi ${succeededIds.size} rapot PDF berhasil diunduh.`,
      remainingFailures.length > 0 ? 'error' : 'ok'
    );
  }

  return (
    <div id="santri-list-top" className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setShowAdd(true)} className="btn-primary">
          + Tambah Santri
        </button>
        <button type="button" onClick={() => setShowImport(true)} className="btn-secondary">
          Impor Massal (CSV / Excel)
        </button>
        <button
          type="button"
          disabled={zipBusy || filtered.length === 0}
          onClick={() => void handleBatchZip()}
          className="btn-secondary"
        >
          <DownloadIcon size={18} />
          <span>
            {zipBusy
              ? `Membuat ZIP (${zipProgress.done}/${zipProgress.total})...`
              : `Unduh ZIP Rapot (${filtered.length})`}
          </span>
        </button>
        {zipBusy ? (
          <button type="button" onClick={handleCancelZip} className="btn-danger">
            Batalkan ZIP
          </button>
        ) : null}
      </div>

      {zipFailures.length > 0 ? (
        <div
          role="alert"
          className="p-4 rounded-[8px] bg-[var(--danger-bg)] border border-[var(--danger-text)] space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--danger-text)] m-0">
                {zipFailures.length} rapot gagal masuk ke ZIP
              </h2>
              <p className="text-xs text-[var(--ink)] m-0 mt-0.5">
                Sistem sudah mencoba ulang otomatis 2 kali. Anda dapat mengulangi khusus santri berikut:
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                disabled={zipBusy}
                onClick={() => void handleBatchZip(zipFailures.map((f) => f.santri))}
                className="btn-secondary text-xs px-3"
              >
                Ulangi yang Gagal Saja ({zipFailures.length})
              </button>
              <button
                type="button"
                onClick={() => setZipFailures([])}
                className="btn-secondary text-xs px-3"
              >
                Tutup
              </button>
            </div>
          </div>
          <ul className="m-0 pl-5 text-xs text-[var(--ink)] space-y-1">
            {zipFailures.map((f) => (
              <li key={f.santri.id}>
                <strong>{f.santri.nama_lengkap}</strong>: {f.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Filters */}
      <section className="card-ledger p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="lg:col-span-2">
          <label htmlFor="st-search" className="field-label">Cari Santri</label>
          <input
            id="st-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nama lengkap, panggilan, atau NIS..."
            className="field-input"
          />
        </div>
        <div>
          <label htmlFor="st-kelas" className="field-label">Kelas</label>
          <select id="st-kelas" value={filterKelas} onChange={(e) => setFilterKelas(e.target.value)} className="field-select">
            <option value="">Semua Kelas</option>
            {kelasList.map((k) => (
              <option key={k.id} value={k.id}>{k.label_file}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="st-wali" className="field-label">Wali Pamong</label>
          <select id="st-wali" value={filterWali} onChange={(e) => setFilterWali(e.target.value)} className="field-select">
            <option value="">Semua Wali</option>
            <option value="__unassigned__">Belum punya wali</option>
            {waliList.map((w) => (
              <option key={w.id} value={w.id}>{w.nama_singkat}</option>
            ))}
          </select>
        </div>
        <fieldset className="border-0 m-0 p-0">
          <legend className="field-label">L/P &amp; Status</legend>
          <div className="grid grid-cols-2 gap-1.5">
            <select aria-label="Filter jenis kelamin" value={filterGender} onChange={(e) => setFilterGender(e.target.value)} className="field-select px-2 text-sm">
              <option value="">Semua</option>
              <option value="L">L</option>
              <option value="P">P</option>
            </select>
            <select aria-label="Filter status santri" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as 'aktif' | 'semua')} className="field-select px-2 text-sm">
              <option value="aktif">Aktif</option>
              <option value="semua">Semua</option>
            </select>
          </div>
        </fieldset>
      </section>

      {/* Santri List */}
      <section className="card-ledger overflow-hidden">
        <div className="p-4 border-b border-[var(--border-soft)] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold m-0">Daftar Santri ({filtered.length})</h2>
          {filterWali ? (
            <button type="button" onClick={() => setFilterWali('')} className="min-h-[44px] px-2 text-xs font-semibold text-[var(--green)] underline">
              Tampilkan semua wali
            </button>
          ) : null}
        </div>
        {filtered.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm font-medium text-[var(--ink)] m-0">
              {isEmptyNewWali
                ? 'Anda belum memilih santri binaan.'
                : 'Tidak ada santri yang sesuai dengan filter.'}
            </p>
            {isEmptyNewWali ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/onboarding" className="btn-secondary">
                  Pilih Santri Binaan
                </Link>
                <button type="button" onClick={() => setFilterWali('')} className="btn-secondary">
                  Lihat Semua Santri Pondok
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <>
            {/* Mobile Stacked Cards */}
            <div className="md:hidden divide-y divide-[var(--border-soft)]">
              {paginated.map((s) => (
                <article key={s.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/santri/${s.id}`}
                        className="font-bold text-sm text-[var(--ink)] hover:text-[var(--green)] no-underline block"
                      >
                        {s.nama_lengkap}
                      </Link>
                      <div className="text-xs text-[var(--ink-muted)] mt-0.5">
                        {s.nama_panggilan} | {s.jenis_kelamin === 'P' ? 'Perempuan' : 'Laki-laki'}
                        {s.nis ? ` | NIS: ${s.nis}` : ''}
                      </div>
                    </div>
                    <span className="badge-role shrink-0">{s.kelas_label}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-[var(--ink-muted)]">
                      Wali: <strong className="text-[var(--ink)]">{s.wali_nama || '-'}</strong>
                    </span>
                    <span className="text-[var(--ink-muted)]">
                      Al-Qur&apos;an (manual): <strong className="text-[var(--ink)]">{s.alquran_percent}%</strong>
                    </span>
                    {s.pending_nambal > 0 ? (
                      <span className="badge-status status-pulang">{s.pending_nambal} bolong</span>
                    ) : (
                      <span className="badge-status status-hadir">Nambal aman</span>
                    )}
                    {s.status !== 'aktif' ? (
                      <span className="badge-meta">{s.status === 'lulus' ? 'Lulus' : 'Pindah'}</span>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <Link href={`/santri/${s.id}`} className="btn-secondary px-2 text-xs">
                      Buka
                    </Link>
                    <button type="button" onClick={() => openEditModal(s)} className="btn-secondary px-2 text-xs">
                      Edit
                    </button>
                    <a href={`/api/pdf/${encodeURIComponent(s.id)}`} className="btn-secondary px-2 text-xs">
                      PDF
                    </a>
                  </div>
                  {isAdmin ? (
                    <button
                      type="button"
                      onClick={() => setDeletingSantri(s)}
                      className="btn-danger w-full text-xs"
                    >
                      Hapus Santri
                    </button>
                  ) : null}
                </article>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Nama Santri</th>
                    <th>Kelas</th>
                    <th>Wali Pamong</th>
                    <th>Al-Qur&apos;an (manual)</th>
                    <th>Nambal</th>
                    <th style={{ textAlign: 'right' }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link href={`/santri/${s.id}`} className="font-bold text-[var(--ink)] hover:text-[var(--green)] no-underline">
                            {s.nama_lengkap}
                          </Link>
                          {s.status !== 'aktif' ? (
                            <span className="badge-meta">
                              {s.status === 'lulus' ? 'Lulus' : 'Pindah'}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-[var(--ink-muted)]">
                          Panggilan: {s.nama_panggilan} | {s.jenis_kelamin === 'P' ? 'Perempuan' : 'Laki-laki'}
                          {s.nis ? ` | NIS: ${s.nis}` : ''}
                        </div>
                      </td>
                      <td>
                        <span className="badge-role">{s.kelas_label}</span>
                      </td>
                      <td className="text-sm font-medium">{s.wali_nama || '-'}</td>
                      <td className="text-sm font-semibold">{s.alquran_percent}%</td>
                      <td>
                        {s.pending_nambal > 0 ? (
                          <span className="badge-status status-pulang">{s.pending_nambal} bolong</span>
                        ) : (
                          <span className="text-xs text-[var(--ink-muted)]">Aman</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <Link href={`/santri/${s.id}`} className="btn-secondary px-3 text-xs">
                            Buka
                          </Link>
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            className="btn-secondary px-3 text-xs"
                          >
                            Edit
                          </button>
                          <a
                            href={`/api/pdf/${encodeURIComponent(s.id)}`}
                            className="btn-secondary px-3 text-xs"
                          >
                            PDF
                          </a>
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() => setDeletingSantri(s)}
                              className="btn-danger px-3 text-xs"
                            >
                              Hapus
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <PaginationBar
          totalItems={filtered.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          itemLabel="santri"
          scrollAnchorId="santri-list-top"
        />
      </section>

      {/* Add Santri Modal */}
      <ModalDialog
        open={showAdd}
        onClose={() => setShowAdd(false)}
        titleId="add-santri-title"
        title="Tambah Santri Baru"
        busy={submitting}
      >
        <form onSubmit={handleAddSubmit} className="space-y-3">
          <div>
            <label htmlFor="add-nama" className="field-label">Nama Lengkap</label>
            <input id="add-nama" type="text" required value={addNama} onChange={(e) => setAddNama(e.target.value)} className="field-input" placeholder="Sesuai akta / buku induk" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="add-panggilan" className="field-label">Nama Panggilan (untuk WA)</label>
              <input id="add-panggilan" type="text" value={addPanggilan} onChange={(e) => setAddPanggilan(e.target.value)} className="field-input" placeholder="Otomatis dari nama depan jika kosong" />
            </div>
            <div>
              <label htmlFor="add-jk" className="field-label">Jenis Kelamin</label>
              <select id="add-jk" value={addJk} onChange={(e) => setAddJk(e.target.value as 'L' | 'P')} className="field-select">
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="add-kelas" className="field-label">Kelas Aktif</label>
              <select id="add-kelas" value={addKelas} onChange={(e) => setAddKelas(e.target.value)} className="field-select">
                {kelasList.map((k) => <option key={k.id} value={k.id}>{k.label_file}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="add-wali" className="field-label">Wali Pamong</label>
              <select id="add-wali" value={addWali} onChange={(e) => setAddWali(e.target.value)} className="field-select">
                <option value="">Belum ada wali pamong</option>
                {waliList.map((w) => <option key={w.id} value={w.id}>{w.nama_singkat}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="add-tgl" className="field-label">Tanggal Masuk (opsional)</label>
              <input id="add-tgl" type="date" value={addTgl} onChange={(e) => setAddTgl(e.target.value)} className="field-input" />
            </div>
            <div>
              <label htmlFor="add-nis" className="field-label">NIS (opsional)</label>
              <input id="add-nis" type="text" value={addNis} onChange={(e) => setAddNis(e.target.value)} className="field-input" placeholder="Nomor induk santri" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" disabled={submitting} onClick={() => setShowAdd(false)} className="btn-secondary">Batal</button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Menyimpan...' : 'Simpan Santri'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Bulk Import Modal */}
      <ModalDialog
        open={showImport}
        onClose={() => setShowImport(false)}
        titleId="imp-santri-title"
        title="Impor Massal Santri (CSV / Salin-Tempel Excel)"
        size="lg"
        busy={importBusy}
      >
        <p className="text-xs text-[var(--ink-muted)] mt-0 mb-3">
          Urutan kolom: <strong>Nama Lengkap, Nama Panggilan, L/P, Kelas, Wali Pamong, Tgl Masuk, NIS</strong>. Bisa salin-tempel langsung dari Google Sheets / Excel.
        </p>
        <div className="space-y-3">
          <div>
            <label htmlFor="imp-file" className="field-label">Unggah berkas CSV (opsional)</label>
            <input id="imp-file" type="file" accept=".csv,.tsv,.txt" onChange={handleCsvFile} className="field-input py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="imp-raw" className="field-label">Atau tempel baris data di sini</label>
            <textarea
              id="imp-raw"
              rows={6}
              value={importRaw}
              onChange={(e) => setImportRaw(e.target.value)}
              placeholder={'Nama Lengkap, Panggilan, L/P, Kelas, Wali Pamong, Tanggal Masuk, NIS\nMuhammad Ali, Ali, L, Cepatan, Yuftah, 13 Juli 2026, '}
              className="field-textarea text-xs"
              style={{ fontFamily: 'ui-monospace, Consolas, monospace' }}
            />
          </div>

          {parsedImport.length > 0 ? (
            <div className="space-y-2">
              <div className="p-2.5 rounded-[6px] bg-[var(--yellow-tint)] border border-[#8f7300] text-xs font-medium text-[var(--ink)]">
                Santri dengan nama sama akan diperbarui biodata dan kelasnya; nilai serta progres lama tidak terhapus.
              </div>
              <div className="border border-[var(--border-soft)] rounded-[6px] overflow-hidden">
                <div className="px-3 py-2 bg-[var(--surface-subtle)] text-xs font-bold">
                  Pratinjau: {parsedImport.length} baris siap diimpor
                </div>
                <div className="table-scroll max-h-48">
                  <table className="ledger-table text-xs">
                    <thead>
                      <tr>
                        <th>Nama Lengkap</th>
                        <th>Panggilan</th>
                        <th>L/P</th>
                        <th>Kelas</th>
                        <th>Wali</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parsedImport.slice(0, 15).map((r, i) => (
                        <tr key={`${r.nama_lengkap}-${i}`}>
                          <td>{r.nama_lengkap}</td>
                          <td>{r.nama_panggilan || '(otomatis)'}</td>
                          <td>{r.jenis_kelamin}</td>
                          <td>{r.kelas}</td>
                          <td>{r.wali_pamong || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" disabled={importBusy} onClick={() => setShowImport(false)} className="btn-secondary">Batal</button>
            <button type="button" disabled={importBusy || parsedImport.length === 0} onClick={() => void handleImportSubmit()} className="btn-primary">
              {importBusy ? 'Mengimpor...' : `Impor ${parsedImport.length} Santri`}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Edit Santri Modal */}
      <ModalDialog
        open={Boolean(editingSantri)}
        onClose={() => setEditingSantri(null)}
        titleId="edit-santri-title"
        title="Edit Data Santri"
        busy={editBusy}
      >
        <form onSubmit={handleEditSubmit} className="space-y-3">
          <div>
            <label htmlFor="edit-nama" className="field-label">Nama Lengkap</label>
            <input
              id="edit-nama"
              type="text"
              required
              value={editForm.nama_lengkap}
              onChange={(e) => setEditForm({ ...editForm, nama_lengkap: e.target.value })}
              className="field-input"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-panggilan" className="field-label">Nama Panggilan (untuk WA)</label>
              <input
                id="edit-panggilan"
                type="text"
                value={editForm.nama_panggilan}
                onChange={(e) => setEditForm({ ...editForm, nama_panggilan: e.target.value })}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="edit-jk" className="field-label">Jenis Kelamin</label>
              <select
                id="edit-jk"
                value={editForm.jenis_kelamin}
                onChange={(e) => setEditForm({ ...editForm, jenis_kelamin: e.target.value as 'L' | 'P' })}
                className="field-select"
              >
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-kelas" className="field-label">Kelas Aktif</label>
              <select
                id="edit-kelas"
                value={editForm.kelas_aktif_id}
                onChange={(e) => setEditForm({ ...editForm, kelas_aktif_id: e.target.value })}
                className="field-select"
              >
                {kelasList.map((k) => <option key={k.id} value={k.id}>{k.label_file}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="edit-wali" className="field-label">Wali Pamong</label>
              <select
                id="edit-wali"
                value={editForm.wali_pamong_id}
                onChange={(e) => setEditForm({ ...editForm, wali_pamong_id: e.target.value })}
                className="field-select"
              >
                <option value="">Belum ada wali pamong</option>
                {waliList.map((w) => <option key={w.id} value={w.id}>{w.nama_singkat}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="edit-status" className="field-label">Status</label>
              <select
                id="edit-status"
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value as 'aktif' | 'lulus' | 'pindah' })}
                className="field-select"
              >
                <option value="aktif">Aktif</option>
                <option value="lulus">Lulus</option>
                <option value="pindah">Pindah</option>
              </select>
            </div>
            <div>
              <label htmlFor="edit-tgl" className="field-label">Tanggal Masuk</label>
              <input
                id="edit-tgl"
                type="date"
                value={parseDateToIso(editForm.tanggal_masuk)}
                onChange={(e) => setEditForm({ ...editForm, tanggal_masuk: e.target.value })}
                className="field-input"
              />
              {editForm.tanggal_masuk?.trim() && !parseDateToIso(editForm.tanggal_masuk) ? (
                <p className="text-xs text-[var(--ink-muted)] mt-1 m-0">
                  Format lama: {editForm.tanggal_masuk}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor="edit-nis" className="field-label">NIS</label>
              <input
                id="edit-nis"
                type="text"
                value={editForm.nis}
                onChange={(e) => setEditForm({ ...editForm, nis: e.target.value })}
                className="field-input"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" disabled={editBusy} onClick={() => setEditingSantri(null)} className="btn-secondary">
              Batal
            </button>
            <button type="submit" disabled={editBusy} className="btn-primary">
              {editBusy ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Admin Delete Santri Confirmation Modal */}
      <ModalDialog
        open={Boolean(deletingSantri)}
        onClose={() => setDeletingSantri(null)}
        titleId="del-santri-title"
        title="Hapus Santri Permanen?"
        size="sm"
        busy={deleteBusy}
      >
        {deletingSantri ? (
          <>
            <p className="text-sm text-[var(--ink-muted)] m-0 mb-4 leading-relaxed">
              Anda akan menghapus <strong>{deletingSantri.nama_lengkap}</strong>. Seluruh data nilai, progres Pantau Makna, absensi, dan tanggungan nambal santri ini akan ikut terhapus permanen dan tidak bisa dikembalikan.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={deleteBusy} onClick={() => setDeletingSantri(null)} className="btn-secondary">
                Batal
              </button>
              <button type="button" disabled={deleteBusy} onClick={() => void handleDeleteSantri(deletingSantri)} className="btn-danger">
                {deleteBusy ? 'Menghapus...' : 'Ya, Hapus Permanen'}
              </button>
            </div>
          </>
        ) : null}
      </ModalDialog>

      <ToastRegion toast={toast} onDismiss={dismiss} />
    </div>
  );
}

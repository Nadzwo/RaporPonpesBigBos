'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type {
  JenisKegiatan,
  KurikulumKitab,
  PonpesSettings,
  PresetSesiWaktu,
  StaffMember,
  StaffRole
} from '@/types/db';
import { ModalDialog } from '@/components/ModalDialog';
import { ToastRegion, useToast } from '@/components/ToastRegion';

type TabKey = 'profil' | 'tim' | 'pondok' | 'kegiatan' | 'kitab';

interface SesiDraftRow extends PresetSesiWaktu {
  _uid: string;
}

const ROLE_OPTIONS: Array<{ value: StaffRole; label: string }> = [
  { value: 'guru', label: 'Guru / Pengajar' },
  { value: 'wali_pamong', label: 'Wali Pamong' },
  { value: 'admin', label: 'Admin' }
];

const MAX_TTD_DATA_URL_LENGTH = 460000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca berkas gambar.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Berkas gambar tidak dapat diproses.'));
    img.src = src;
  });
}

function isAllowedTtdMime(dataUrl: string): boolean {
  return (
    dataUrl.startsWith('data:image/png;base64,') ||
    dataUrl.startsWith('data:image/jpeg;base64,') ||
    dataUrl.startsWith('data:image/webp;base64,')
  );
}

async function fileToSignatureDataUrl(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Pilih berkas gambar PNG, JPG, atau WebP.');
  }
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Ukuran gambar maksimal 2 MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  if (rawDataUrl.length <= MAX_TTD_DATA_URL_LENGTH && isAllowedTtdMime(rawDataUrl)) {
    return rawDataUrl;
  }

  const img = await loadImage(rawDataUrl);
  const maxWidth = 800;
  const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
  const targetWidth = Math.max(1, Math.round(img.naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal memproses gambar tanda tangan.');
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  const pngUrl = canvas.toDataURL('image/png');
  if (pngUrl.length <= MAX_TTD_DATA_URL_LENGTH) {
    return pngUrl;
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  const jpegUrl = canvas.toDataURL('image/jpeg', 0.85);
  if (jpegUrl.length <= 480000) {
    return jpegUrl;
  }

  throw new Error('Ukuran gambar tanda tangan masih terlalu besar setelah dikompresi. Gunakan gambar lain atau gambar langsung di kanvas.');
}

export function PengaturanClient({
  currentStaff,
  settings,
  staffList,
  jenisList,
  kitabList,
  kelasList
}: {
  currentStaff: StaffMember;
  settings: PonpesSettings;
  staffList: StaffMember[];
  jenisList: JenisKegiatan[];
  kitabList: KurikulumKitab[];
  kelasList: Array<{ id: string; label_file: string }>;
}) {
  const router = useRouter();
  const isAdmin = currentStaff.role === 'admin';
  const { toast, notify, dismiss } = useToast(4000);
  const [tab, setTab] = useState<TabKey>('profil');

  const kelasMap = useMemo(
    () => new Map(kelasList.map((k) => [k.id, k.label_file])),
    [kelasList]
  );

  // ----- TTD Canvas & Upload State -----
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [draftTtdDataUrl, setDraftTtdDataUrl] = useState('');
  const [savedTtd, setSavedTtd] = useState(currentStaff.ttd_data_url || '');
  const [myWa, setMyWa] = useState(currentStaff.no_wa || '');
  const [savingTtd, setSavingTtd] = useState(false);
  const [confirmClearTtd, setConfirmClearTtd] = useState(false);

  useEffect(() => {
    if (tab !== 'profil') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = '#18221d';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, [tab]);

  function getPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height)
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const p = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    drawingRef.current = true;
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const p = getPoint(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }

  function handlePointerUp() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) {
      setDraftTtdDataUrl(canvas.toDataURL('image/png'));
    }
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setDraftTtdDataUrl('');
  }

  function handleUploadTtd(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('Pilih berkas gambar PNG, JPG, atau WebP.', 'error');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      notify('Ukuran gambar maksimal 2 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraftTtdDataUrl(reader.result);
        notify('Gambar tanda tangan siap disimpan. Klik Simpan Profil & TTD.');
      }
    };
    reader.onerror = () => {
      notify('Gagal membaca berkas gambar.', 'error');
    };
    reader.readAsDataURL(file);
  }

  async function saveTtdProfile(clearRemote = false) {
    const nextTtd = clearRemote ? '' : draftTtdDataUrl || savedTtd;
    setSavingTtd(true);
    try {
      const res = await fetch('/api/profile/ttd', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttd_data_url: nextTtd, no_wa: myWa })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal menyimpan profil.', 'error');
        return;
      }
      setSavedTtd(nextTtd);
      setConfirmClearTtd(false);
      clearCanvas();
      if (json.data) {
        setStaffRows((prev) => prev.map((r) => (r.id === currentStaff.id ? json.data : r)));
      }
      notify(clearRemote ? 'Tanda tangan tersimpan telah dihapus.' : 'Profil & tanda tangan digital berhasil disimpan.');
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setSavingTtd(false);
    }
  }

  // ----- Admin: Staff state -----
  const [staffRows, setStaffRows] = useState<StaffMember[]>(staffList);
  const [newStSingkat, setNewStSingkat] = useState('');
  const [newStLengkap, setNewStLengkap] = useState('');
  const [newStEmail, setNewStEmail] = useState('');
  const [newStRole, setNewStRole] = useState<StaffRole>('guru');
  const [addingStaff, setAddingStaff] = useState(false);
  const [busyStaffId, setBusyStaffId] = useState<string | null>(null);
  const [deletingStaff, setDeletingStaff] = useState<StaffMember | null>(null);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [editStForm, setEditStForm] = useState<{
    nama_singkat: string;
    nama_lengkap: string;
    email: string;
    no_wa: string;
    role: StaffRole;
    aktif: boolean;
    ttd_data_url: string;
  }>({
    nama_singkat: '',
    nama_lengkap: '',
    email: '',
    no_wa: '',
    role: 'guru',
    aktif: true,
    ttd_data_url: ''
  });
  const [editStError, setEditStError] = useState('');
  const editTtdCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const editTtdDrawingRef = useRef(false);

  useEffect(() => {
    if (!editingStaff) return;
    const canvas = editTtdCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = '#18221d';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, [editingStaff]);

  function openEditStaff(st: StaffMember) {
    setEditStForm({
      nama_singkat: st.nama_singkat || '',
      nama_lengkap: st.nama_lengkap || '',
      email: st.email || '',
      no_wa: st.no_wa || '',
      role: st.role,
      aktif: Boolean(st.aktif),
      ttd_data_url: st.ttd_data_url || ''
    });
    setEditStError('');
    setEditingStaff(st);
  }

  function getEditTtdPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = editTtdCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height)
    };
  }

  function handleEditTtdPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = editTtdCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const p = getEditTtdPoint(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    editTtdDrawingRef.current = true;
  }

  function handleEditTtdPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!editTtdDrawingRef.current) return;
    const ctx = editTtdCanvasRef.current?.getContext('2d');
    if (!ctx) return;
    const p = getEditTtdPoint(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }

  function handleEditTtdPointerUp() {
    if (!editTtdDrawingRef.current) return;
    editTtdDrawingRef.current = false;
    const canvas = editTtdCanvasRef.current;
    if (canvas) {
      setEditStForm((prev) => ({ ...prev, ttd_data_url: canvas.toDataURL('image/png') }));
    }
  }

  function clearEditTtdCanvas() {
    const canvas = editTtdCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  async function handleEditTtdUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await fileToSignatureDataUrl(file);
      clearEditTtdCanvas();
      setEditStForm((prev) => ({ ...prev, ttd_data_url: dataUrl }));
      setEditStError('');
      notify('Gambar tanda tangan siap disimpan. Klik Simpan Perubahan.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memproses gambar tanda tangan.';
      setEditStError(message);
      notify(message, 'error');
    }
  }

  async function handleSaveEditStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!editingStaff) return;
    const namaSingkat = editStForm.nama_singkat.trim();
    if (!namaSingkat) {
      setEditStError('Nama singkat wajib diisi.');
      return;
    }

    setEditStError('');
    setBusyStaffId(editingStaff.id);
    try {
      const res = await fetch('/api/staff', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingStaff.id,
          nama_singkat: namaSingkat,
          nama_lengkap: editStForm.nama_lengkap.trim() || namaSingkat,
          email: editStForm.email.trim().toLowerCase() || null,
          no_wa: editStForm.no_wa.trim(),
          role: editStForm.role,
          aktif: editStForm.aktif,
          ttd_data_url: editStForm.ttd_data_url
        })
      });
      const json = await res.json();
      if (!res.ok) {
        const message = json.error || 'Gagal memperbarui profil anggota tim.';
        setEditStError(message);
        notify(message, 'error');
        return;
      }
      setStaffRows((prev) => prev.map((r) => (r.id === editingStaff.id ? json.data : r)));
      if (editingStaff.id === currentStaff.id) {
        setMyWa(json.data.no_wa || '');
        setSavedTtd(json.data.ttd_data_url || '');
      }
      setEditingStaff(null);
      setEditStError('');
      notify(`Profil ${json.data.nama_singkat} berhasil diperbarui.`);
      router.refresh();
    } catch {
      const message = 'Gagal menghubungi server.';
      setEditStError(message);
      notify(message, 'error');
    } finally {
      setBusyStaffId(null);
    }
  }

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!newStSingkat.trim()) {
      notify('Nama singkat anggota tim wajib diisi.', 'error');
      return;
    }
    setAddingStaff(true);
    try {
      const res = await fetch('/api/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nama_singkat: newStSingkat.trim(),
          nama_lengkap: newStLengkap.trim() || newStSingkat.trim(),
          email: newStEmail.trim() || null,
          role: newStRole
        })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal menambah anggota tim.', 'error');
        return;
      }
      setStaffRows((prev) => [...prev, json.data]);
      setNewStSingkat('');
      setNewStLengkap('');
      setNewStEmail('');
      notify('Anggota tim berhasil ditambahkan.');
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setAddingStaff(false);
    }
  }

  async function handleUpdateStaff(st: StaffMember, patch: Partial<StaffMember>) {
    setBusyStaffId(st.id);
    try {
      const res = await fetch('/api/staff', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: st.id, ...patch })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal memperbarui anggota tim.', 'error');
        return;
      }
      setStaffRows((prev) => prev.map((r) => (r.id === st.id ? json.data : r)));
      notify(`Data ${st.nama_singkat} diperbarui.`);
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setBusyStaffId(null);
    }
  }

  async function handleDeleteStaff(st: StaffMember) {
    if (st.id === currentStaff.id) return;
    setBusyStaffId(st.id);
    try {
      const res = await fetch(`/api/staff?id=${encodeURIComponent(st.id)}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal menghapus akun tim.', 'error');
        return;
      }
      setStaffRows((prev) => prev.filter((r) => r.id !== st.id));
      setDeletingStaff(null);
      notify(`Akun ${st.nama_singkat} telah dihapus.`);
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setBusyStaffId(null);
    }
  }

  // ----- Admin: Settings state -----
  const [ponpesForm, setPonpesForm] = useState(settings);
  const nextUidRef = useRef(0);
  const [sesiDraft, setSesiDraft] = useState<SesiDraftRow[]>(() =>
    (settings.preset_sesi_waktu || []).map((p) => {
      nextUidRef.current += 1;
      return { ...p, _uid: `sesi-${nextUidRef.current}` };
    })
  );
  const [savingSettings, setSavingSettings] = useState(false);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const cleanedPresets: PresetSesiWaktu[] = sesiDraft
      .map((p) => ({ label: p.label.trim(), liburOnly: Boolean(p.liburOnly) }))
      .filter((p) => p.label.length > 0);
    if (cleanedPresets.length === 0) {
      notify('Minimal satu preset sesi waktu harus memiliki nama.', 'error');
      return;
    }
    setSavingSettings(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...ponpesForm, preset_sesi_waktu: cleanedPresets })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal menyimpan pengaturan.', 'error');
        return;
      }
      setPonpesForm(json.data);
      setSesiDraft(
        cleanedPresets.map((p) => {
          nextUidRef.current += 1;
          return { ...p, _uid: `sesi-${nextUidRef.current}` };
        })
      );
      notify('Identitas pondok & jadwal sesi berhasil disimpan.');
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setSavingSettings(false);
    }
  }

  // ----- Admin: Jenis Kegiatan state -----
  const [jenisRows, setJenisRows] = useState<JenisKegiatan[]>(jenisList);
  const [newJkNama, setNewJkNama] = useState('');
  const [newJkCakupan, setNewJkCakupan] = useState<'per_kelas' | 'gabungan'>('gabungan');
  const [newJkMakna, setNewJkMakna] = useState(false);
  const [newJkRapot, setNewJkRapot] = useState(true);
  const [addingJenis, setAddingJenis] = useState(false);
  const [busyJenisId, setBusyJenisId] = useState<string | null>(null);

  async function handleAddJenis(e: React.FormEvent) {
    e.preventDefault();
    if (!newJkNama.trim()) {
      notify('Nama kegiatan wajib diisi.', 'error');
      return;
    }
    setAddingJenis(true);
    try {
      const res = await fetch('/api/kurikulum', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity: 'jenis_kegiatan',
          nama: newJkNama.trim(),
          cakupan: newJkCakupan,
          update_pantau_makna: newJkMakna,
          hitung_absensi_rapot: newJkRapot
        })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal menambah jenis kegiatan.', 'error');
        return;
      }
      setJenisRows((prev) => [...prev, json.data]);
      setNewJkNama('');
      notify('Jenis kegiatan ditambahkan.');
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setAddingJenis(false);
    }
  }

  async function handleToggleJenis(j: JenisKegiatan, patch: Partial<JenisKegiatan>) {
    setBusyJenisId(j.id);
    try {
      const res = await fetch('/api/kurikulum', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity: 'jenis_kegiatan', ...j, ...patch })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal memperbarui kegiatan.', 'error');
        return;
      }
      setJenisRows((prev) => prev.map((r) => (r.id === j.id ? json.data : r)));
      notify(`Kegiatan ${j.nama} diperbarui.`);
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setBusyJenisId(null);
    }
  }

  // ----- Admin: Kitab state -----
  const [kitabRows, setKitabRows] = useState<KurikulumKitab[]>(kitabList);
  const [newKbNama, setNewKbNama] = useState('');
  const [newKbKelas, setNewKbKelas] = useState('cepatan');
  const [newKbHal, setNewKbHal] = useState('100');
  const [addingKitab, setAddingKitab] = useState(false);
  const [editingKitab, setEditingKitab] = useState<KurikulumKitab | null>(null);
  const [editKbForm, setEditKbForm] = useState({
    nama: '',
    judul_lembar: '',
    kelas_id: '',
    total_halaman: '100'
  });
  const [deletingKitab, setDeletingKitab] = useState<KurikulumKitab | null>(null);
  const [busyKitabId, setBusyKitabId] = useState<string | null>(null);

  async function handleAddKitab(e: React.FormEvent) {
    e.preventDefault();
    if (!newKbNama.trim()) {
      notify('Nama kitab wajib diisi.', 'error');
      return;
    }
    setAddingKitab(true);
    try {
      const res = await fetch('/api/kurikulum', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity: 'kitab',
          nama: newKbNama.trim(),
          kelas_id: newKbKelas || null,
          total_halaman: Number.parseInt(newKbHal, 10) || 1
        })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal menambah kitab.', 'error');
        return;
      }
      setKitabRows((prev) => [...prev, json.data]);
      setNewKbNama('');
      notify('Kitab baru ditambahkan.');
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setAddingKitab(false);
    }
  }

  function openEditKitab(kb: KurikulumKitab) {
    setEditingKitab(kb);
    setEditKbForm({
      nama: kb.nama,
      judul_lembar: kb.judul_lembar || '',
      kelas_id: kb.kelas_id || '',
      total_halaman: String(kb.total_halaman)
    });
  }

  async function handleUpdateKitab(e: React.FormEvent) {
    e.preventDefault();
    if (!editingKitab) return;
    const nama = editKbForm.nama.trim();
    const totalHalaman = Number.parseInt(editKbForm.total_halaman, 10);
    if (!nama || !Number.isFinite(totalHalaman) || totalHalaman <= 0) {
      notify('Nama kitab dan total halaman (>0) wajib diisi.', 'error');
      return;
    }
    setBusyKitabId(editingKitab.id);
    try {
      const res = await fetch('/api/kurikulum', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity: 'kitab',
          id: editingKitab.id,
          nama,
          judul_lembar: editKbForm.judul_lembar.trim(),
          kelas_id: editKbForm.kelas_id || null,
          total_halaman: totalHalaman
        })
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal memperbarui kitab.', 'error');
        return;
      }
      setKitabRows((prev) => prev.map((row) => (row.id === editingKitab.id ? json.data : row)));
      setEditingKitab(null);
      notify(`Kitab ${nama} berhasil diperbarui.`);
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setBusyKitabId(null);
    }
  }

  async function handleDeleteKitab(kb: KurikulumKitab) {
    setBusyKitabId(kb.id);
    try {
      const res = await fetch(`/api/kurikulum?entity=kitab&id=${encodeURIComponent(kb.id)}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || 'Gagal menghapus kitab.', 'error');
        return;
      }
      setKitabRows((prev) => prev.filter((row) => row.id !== kb.id));
      setDeletingKitab(null);
      notify(`Kitab ${kb.nama} telah dihapus.`);
      router.refresh();
    } catch {
      notify('Gagal menghubungi server.', 'error');
    } finally {
      setBusyKitabId(null);
    }
  }

  const tabs: Array<{ key: TabKey; label: string; adminOnly?: boolean }> = [
    { key: 'profil', label: 'TTD & Profil Saya' },
    { key: 'tim', label: 'Tim & Email Google', adminOnly: true },
    { key: 'pondok', label: 'Identitas & Sesi', adminOnly: true },
    { key: 'kegiatan', label: 'Jenis Kegiatan', adminOnly: true },
    { key: 'kitab', label: 'Kurikulum & Kitab', adminOnly: true }
  ];
  const visibleTabs = tabs.filter((t) => !t.adminOnly || isAdmin);

  function handleTabKeyDown(e: React.KeyboardEvent, idx: number) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' ? 1 : -1;
    const next = visibleTabs[(idx + delta + visibleTabs.length) % visibleTabs.length];
    if (next) {
      setTab(next.key);
      window.setTimeout(() => {
        document.getElementById(`cfg-tab-${next.key}`)?.focus();
      }, 0);
    }
  }

  return (
    <div className="space-y-5">
      {isAdmin ? (
        <div role="tablist" aria-label="Menu pengaturan" className="flex flex-wrap gap-2 border-b border-[var(--border-soft)] pb-2">
          {visibleTabs.map((t, idx) => (
            <button
              key={t.key}
              id={`cfg-tab-${t.key}`}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              aria-controls={`cfg-panel-${t.key}`}
              tabIndex={tab === t.key ? 0 : -1}
              onClick={() => setTab(t.key)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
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
      ) : null}

      {/* Tab 1: Profile & TTD Digital */}
      {tab === 'profil' ? (
        <section
          id="cfg-panel-profil"
          role={isAdmin ? 'tabpanel' : undefined}
          aria-labelledby={isAdmin ? 'cfg-tab-profil' : undefined}
          className="card-ledger p-5 max-w-2xl space-y-5"
        >
          <div>
            <h2 className="text-lg font-bold m-0">Tanda Tangan Digital &amp; Profil</h2>
            <p className="text-sm text-[var(--ink-muted)] mt-1 m-0">
              {currentStaff.role === 'guru'
                ? 'Simpan tanda tangan digital dan nomor WhatsApp profil Anda.'
                : 'Cukup simpan satu kali di sini. Tanda tangan otomatis terpasang di seluruh rapot santri binaan Anda.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-[var(--canvas)] p-3.5 rounded-[6px] border border-[var(--border-soft)]">
            <div><span className="text-[var(--ink-muted)]">Nama Lengkap:</span> <strong>{currentStaff.nama_lengkap}</strong></div>
            <div><span className="text-[var(--ink-muted)]">Email Google:</span> <strong>{currentStaff.email || '-'}</strong></div>
          </div>

          <div>
            <label htmlFor="my-wa" className="field-label">Nomor WhatsApp (opsional)</label>
            <input id="my-wa" type="tel" value={myWa} onChange={(e) => setMyWa(e.target.value)} className="field-input max-w-xs" placeholder="08..." />
          </div>

          {draftTtdDataUrl ? (
            <div>
              <span className="field-label">Pratinjau Tanda Tangan Baru (Belum Disimpan)</span>
              <div className="p-3 border border-[#8f7300] rounded-[6px] bg-[var(--yellow-tint)] inline-block">
                <img src={draftTtdDataUrl} alt="Pratinjau tanda tangan baru" width={220} height={80} className="max-h-20 w-auto object-contain" />
              </div>
            </div>
          ) : savedTtd ? (
            <div>
              <span className="field-label">Tanda Tangan Tersimpan Saat Ini</span>
              <div className="p-3 border border-[var(--border-soft)] rounded-[6px] bg-white inline-block">
                <img src={savedTtd} alt="Tanda tangan digital tersimpan" width={220} height={80} className="max-h-20 w-auto object-contain" />
              </div>
            </div>
          ) : null}

          <div>
            <span className="field-label">Gambar Tanda Tangan Baru</span>
            <div className="border border-dashed border-[var(--border)] rounded-[8px] bg-white overflow-hidden">
              <canvas
                ref={canvasRef}
                width={520}
                height={180}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full aspect-[520/180] h-auto touch-none cursor-crosshair block"
                aria-label="Area tanda tangan digital"
              />
            </div>
            <div className="mt-3">
              <label htmlFor="ttd-upload" className="field-label">Atau Unggah Gambar Tanda Tangan (PNG / JPG)</label>
              <input
                id="ttd-upload"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUploadTtd}
                className="field-input py-2 text-sm max-w-sm"
              />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" disabled={savingTtd} onClick={() => saveTtdProfile(false)} className="btn-primary">
                {savingTtd ? 'Menyimpan...' : 'Simpan Profil & TTD'}
              </button>
              <button type="button" disabled={savingTtd} onClick={clearCanvas} className="btn-secondary">
                Hapus Goresan
              </button>
              {savedTtd ? (
                <button type="button" disabled={savingTtd} onClick={() => setConfirmClearTtd(true)} className="btn-danger">
                  Hapus TTD Tersimpan
                </button>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {/* Tab 2: Staff & Google Email Whitelist */}
      {tab === 'tim' && isAdmin ? (
        <div
          id="cfg-panel-tim"
          role="tabpanel"
          aria-labelledby="cfg-tab-tim"
          className="space-y-5"
        >
          <section className="card-ledger p-5">
            <h2 className="text-lg font-bold m-0 mb-3">Tambah Guru / Wali Pamong / Admin</h2>
            <form onSubmit={handleAddStaff} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <label htmlFor="st-singkat" className="field-label">Nama Singkat</label>
                <input id="st-singkat" required value={newStSingkat} onChange={(e) => setNewStSingkat(e.target.value)} className="field-input" placeholder="Mis. Ust. Hasan" />
              </div>
              <div>
                <label htmlFor="st-lengkap" className="field-label">Nama Lengkap</label>
                <input id="st-lengkap" value={newStLengkap} onChange={(e) => setNewStLengkap(e.target.value)} className="field-input" placeholder="Nama lengkap resmi" />
              </div>
              <div>
                <label htmlFor="st-email" className="field-label">Email Google</label>
                <input id="st-email" type="email" value={newStEmail} onChange={(e) => setNewStEmail(e.target.value)} className="field-input" placeholder="email@gmail.com" />
              </div>
              <div>
                <label htmlFor="st-role" className="field-label">Peran</label>
                <select id="st-role" value={newStRole} onChange={(e) => setNewStRole(e.target.value as StaffRole)} className="field-select">
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <button type="submit" disabled={addingStaff} className="btn-primary">
                {addingStaff ? 'Menambah...' : 'Tambah Tim'}
              </button>
            </form>
          </section>

          <section className="card-ledger overflow-hidden">
            <div className="p-4 border-b border-[var(--border-soft)]">
              <h2 className="text-lg font-bold m-0">Daftar Tim &amp; Email Login Google ({staffRows.length})</h2>
              <p className="text-xs text-[var(--ink-muted)] m-0 mt-1">
                Wali pamong baru otomatis masuk ke daftar ini saat pertama kali login dengan Google. Admin dapat mengubah profil, peran, tanda tangan, menonaktifkan, atau menghapus akun di sini.
              </p>
            </div>

            {/* Mobile stacked cards */}
            <div className="md:hidden divide-y divide-[var(--border-soft)]">
              {staffRows.map((st) => {
                const isSelf = st.id === currentStaff.id;
                const isBusy = busyStaffId === st.id;
                return (
                  <article key={st.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-[var(--ink)]">{st.nama_singkat}</div>
                        <div className="text-xs text-[var(--ink-muted)]">{st.nama_lengkap}</div>
                        {st.no_wa ? (
                          <div className="text-xs text-[var(--ink-muted)]">WA: {st.no_wa}</div>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap justify-end gap-1">
                        {st.aktif ? (
                          <span className="badge-status status-hadir">Aktif</span>
                        ) : (
                          <span className="badge-status status-alfa">Nonaktif</span>
                        )}
                        {st.ttd_data_url ? (
                          <span className="badge-meta">TTD Tersimpan</span>
                        ) : (
                          <span className="badge-status status-sakit">TTD Belum ada</span>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="field-label text-xs" htmlFor={`m-email-${st.id}`}>Email Google</label>
                      <input
                        key={`m-email-${st.id}-${st.email || ''}`}
                        id={`m-email-${st.id}`}
                        type="email"
                        disabled={isBusy}
                        defaultValue={st.email || ''}
                        placeholder="Masukkan email Gmail..."
                        onBlur={(e) => {
                          const val = e.target.value.trim().toLowerCase() || null;
                          if (val !== (st.email || null)) void handleUpdateStaff(st, { email: val });
                        }}
                        className="field-input text-sm"
                      />
                    </div>
                    <div>
                      <label className="field-label text-xs" htmlFor={`m-role-${st.id}`}>Peran</label>
                      <select
                        id={`m-role-${st.id}`}
                        disabled={isSelf || isBusy}
                        value={st.role}
                        onChange={(e) => void handleUpdateStaff(st, { role: e.target.value as StaffRole })}
                        className="field-select text-sm"
                      >
                        {ROLE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditStaff(st)}
                        aria-label={`Edit profil ${st.nama_singkat}`}
                        className="btn-secondary text-sm w-full"
                      >
                        Edit Profil
                      </button>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={isSelf || isBusy}
                          onClick={() => void handleUpdateStaff(st, { aktif: !st.aktif })}
                          className={st.aktif ? 'btn-secondary text-sm' : 'btn-primary text-sm'}
                        >
                          {st.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                        <button
                          type="button"
                          disabled={isSelf || isBusy}
                          onClick={() => setDeletingStaff(st)}
                          className="btn-danger text-sm"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Nama</th>
                    <th>Email Google</th>
                    <th>Peran</th>
                    <th>TTD</th>
                    <th>Status</th>
                    <th>Aksi Akun</th>
                  </tr>
                </thead>
                <tbody>
                  {staffRows.map((st) => {
                    const isSelf = st.id === currentStaff.id;
                    const isBusy = busyStaffId === st.id;
                    return (
                      <tr key={st.id}>
                        <td>
                          <div className="font-bold">{st.nama_singkat}</div>
                          <div className="text-xs text-[var(--ink-muted)]">{st.nama_lengkap}</div>
                          {st.no_wa ? (
                            <div className="text-xs text-[var(--ink-muted)]">WA: {st.no_wa}</div>
                          ) : null}
                        </td>
                        <td>
                          <input
                            key={`d-email-${st.id}-${st.email || ''}`}
                            type="email"
                            disabled={isBusy}
                            defaultValue={st.email || ''}
                            placeholder="Masukkan email Gmail..."
                            aria-label={`Email Google untuk ${st.nama_singkat}`}
                            onBlur={(e) => {
                              const val = e.target.value.trim().toLowerCase() || null;
                              if (val !== (st.email || null)) void handleUpdateStaff(st, { email: val });
                            }}
                            className="field-input text-xs min-w-[200px]"
                          />
                        </td>
                        <td>
                          <select
                            aria-label={`Peran untuk ${st.nama_singkat}`}
                            disabled={isSelf || isBusy}
                            value={st.role}
                            onChange={(e) => void handleUpdateStaff(st, { role: e.target.value as StaffRole })}
                            className="field-select text-xs"
                          >
                            {ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          {st.ttd_data_url ? (
                            <span className="badge-status status-hadir">Tersimpan</span>
                          ) : (
                            <span className="badge-status status-sakit">Belum ada</span>
                          )}
                        </td>
                        <td>
                          {st.aktif ? (
                            <span className="badge-status status-hadir">Aktif</span>
                          ) : (
                            <span className="badge-status status-alfa">Nonaktif</span>
                          )}
                        </td>
                        <td>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openEditStaff(st)}
                              aria-label={`Edit profil ${st.nama_singkat}`}
                              className="btn-secondary text-xs px-3"
                            >
                              Edit Profil
                            </button>
                            <button
                              type="button"
                              disabled={isSelf || isBusy}
                              onClick={() => void handleUpdateStaff(st, { aktif: !st.aktif })}
                              aria-label={`${st.aktif ? 'Nonaktifkan' : 'Aktifkan'} akun ${st.nama_singkat}`}
                              className={st.aktif ? 'btn-secondary text-xs px-3' : 'btn-primary text-xs px-3'}
                            >
                              {st.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                            <button
                              type="button"
                              disabled={isSelf || isBusy}
                              onClick={() => setDeletingStaff(st)}
                              aria-label={`Hapus akun ${st.nama_singkat}`}
                              className="btn-danger text-xs px-3"
                            >
                              Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {/* Tab 3: Settings & Preset Sesi Waktu */}
      {tab === 'pondok' && isAdmin ? (
        <form
          id="cfg-panel-pondok"
          role="tabpanel"
          aria-labelledby="cfg-tab-pondok"
          onSubmit={handleSaveSettings}
          className="card-ledger p-5 max-w-3xl space-y-4"
        >
          <h2 className="text-lg font-bold m-0">Identitas Pondok &amp; Jadwal Sesi</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cfg-nama" className="field-label">Nama Resmi Pondok</label>
              <input id="cfg-nama" value={ponpesForm.nama} onChange={(e) => setPonpesForm({ ...ponpesForm, nama: e.target.value })} className="field-input" />
            </div>
            <div>
              <label htmlFor="cfg-singkat" className="field-label">Nama Singkat (Footer PDF)</label>
              <input id="cfg-singkat" value={ponpesForm.nama_singkat} onChange={(e) => setPonpesForm({ ...ponpesForm, nama_singkat: e.target.value })} className="field-input" />
            </div>
            <div>
              <label htmlFor="cfg-nsp" className="field-label">NSP</label>
              <input id="cfg-nsp" value={ponpesForm.nsp} onChange={(e) => setPonpesForm({ ...ponpesForm, nsp: e.target.value })} className="field-input" />
            </div>
            <div>
              <label htmlFor="cfg-ketua" className="field-label">Ketua Pondok</label>
              <input id="cfg-ketua" value={ponpesForm.ketua_pondok} onChange={(e) => setPonpesForm({ ...ponpesForm, ketua_pondok: e.target.value })} className="field-input" />
            </div>
          </div>
          <div>
            <label htmlFor="cfg-wa-close" className="field-label">Kalimat Penutup Laporan WA</label>
            <input id="cfg-wa-close" value={ponpesForm.wa_closing} onChange={(e) => setPonpesForm({ ...ponpesForm, wa_closing: e.target.value })} className="field-input" />
          </div>
          <div>
            <span className="field-label">Preset Sesi Waktu Pengajian</span>
            <div className="space-y-2">
              {sesiDraft.map((p, idx) => (
                <div key={p._uid} className="flex flex-wrap items-center gap-2">
                  <input
                    value={p.label}
                    aria-label={`Nama sesi ${idx + 1}`}
                    onChange={(e) => {
                      const next = [...sesiDraft];
                      next[idx] = { ...p, label: e.target.value };
                      setSesiDraft(next);
                    }}
                    className="field-input flex-1 min-w-[200px]"
                  />
                  <label className="inline-flex items-center gap-2 text-xs font-medium min-h-[44px]">
                    <input
                      type="checkbox"
                      checked={p.liburOnly}
                      onChange={(e) => {
                        const next = [...sesiDraft];
                        next[idx] = { ...p, liburOnly: e.target.checked };
                        setSesiDraft(next);
                      }}
                      className="w-4 h-4 accent-[var(--green)]"
                    />
                    <span>Hanya saat libur sekolah</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setSesiDraft(sesiDraft.filter((row) => row._uid !== p._uid))}
                    className="btn-danger px-3 text-xs"
                  >
                    Hapus
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  nextUidRef.current += 1;
                  setSesiDraft([...sesiDraft, { _uid: `sesi-${nextUidRef.current}`, label: '', liburOnly: false }]);
                }}
                className="btn-secondary text-xs"
              >
                + Tambah Preset Sesi
              </button>
            </div>
          </div>
          <div className="pt-2">
            <button type="submit" disabled={savingSettings} className="btn-primary">
              {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>
      ) : null}

      {/* Tab 4: Jenis Kegiatan */}
      {tab === 'kegiatan' && isAdmin ? (
        <div
          id="cfg-panel-kegiatan"
          role="tabpanel"
          aria-labelledby="cfg-tab-kegiatan"
          className="space-y-5"
        >
          <section className="card-ledger p-5">
            <h2 className="text-lg font-bold m-0 mb-3">Tambah Jenis Kegiatan Baru</h2>
            <form onSubmit={handleAddJenis} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <div>
                <label htmlFor="jk-nama" className="field-label">Nama Kegiatan</label>
                <input id="jk-nama" required value={newJkNama} onChange={(e) => setNewJkNama(e.target.value)} className="field-input" placeholder="Mis. Tahfidz / Musyawarah" />
              </div>
              <div>
                <label htmlFor="jk-cakupan" className="field-label">Cakupan Santri</label>
                <select id="jk-cakupan" value={newJkCakupan} onChange={(e) => setNewJkCakupan(e.target.value as 'per_kelas' | 'gabungan')} className="field-select">
                  <option value="gabungan">Gabungan Semua Santri</option>
                  <option value="per_kelas">Per Kelas</option>
                </select>
              </div>
              <div className="flex flex-col gap-1 text-xs font-medium">
                <label className="inline-flex items-center gap-2 min-h-[36px]">
                  <input type="checkbox" checked={newJkMakna} onChange={(e) => setNewJkMakna(e.target.checked)} className="w-4 h-4 accent-[var(--green)]" />
                  <span>Update Pantau Makna</span>
                </label>
                <label className="inline-flex items-center gap-2 min-h-[36px]">
                  <input type="checkbox" checked={newJkRapot} onChange={(e) => setNewJkRapot(e.target.checked)} className="w-4 h-4 accent-[var(--green)]" />
                  <span>Masuk Absensi Rapot</span>
                </label>
              </div>
              <button type="submit" disabled={addingJenis} className="btn-primary">
                {addingJenis ? 'Menambah...' : 'Tambah Kegiatan'}
              </button>
            </form>
          </section>

          <section className="card-ledger overflow-hidden">
            <div className="p-4 border-b border-[var(--border-soft)]">
              <h2 className="text-lg font-bold m-0">Daftar Jenis Kegiatan ({jenisRows.length})</h2>
            </div>
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Kegiatan</th>
                    <th>Cakupan</th>
                    <th>Update Makna</th>
                    <th>Masuk Rapot</th>
                  </tr>
                </thead>
                <tbody>
                  {jenisRows.map((j) => {
                    const isBusy = busyJenisId === j.id;
                    return (
                      <tr key={j.id}>
                        <td className="font-bold">{j.nama}</td>
                        <td className="text-xs">{j.cakupan === 'per_kelas' ? 'Per Kelas' : 'Gabungan'}</td>
                        <td>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-pressed={j.update_pantau_makna}
                            aria-label={`Update Pantau Makna untuk ${j.nama}: ${j.update_pantau_makna ? 'Ya' : 'Tidak'}`}
                            onClick={() => void handleToggleJenis(j, { update_pantau_makna: !j.update_pantau_makna })}
                            className={`min-h-[44px] min-w-[72px] px-3 rounded-[6px] text-xs font-bold border ${
                              j.update_pantau_makna
                                ? 'bg-[var(--green-tint)] text-[var(--green-hover)] border-[var(--green)]'
                                : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)] border-[var(--border)]'
                            }`}
                          >
                            {j.update_pantau_makna ? 'Ya' : 'Tidak'}
                          </button>
                        </td>
                        <td>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-pressed={j.hitung_absensi_rapot}
                            aria-label={`Masuk Absensi Rapot untuk ${j.nama}: ${j.hitung_absensi_rapot ? 'Ya' : 'Tidak'}`}
                            onClick={() => void handleToggleJenis(j, { hitung_absensi_rapot: !j.hitung_absensi_rapot })}
                            className={`min-h-[44px] min-w-[72px] px-3 rounded-[6px] text-xs font-bold border ${
                              j.hitung_absensi_rapot
                                ? 'bg-[var(--green-tint)] text-[var(--green-hover)] border-[var(--green)]'
                                : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)] border-[var(--border)]'
                            }`}
                          >
                            {j.hitung_absensi_rapot ? 'Ya' : 'Tidak'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {/* Tab 5: Kurikulum & Kitab */}
      {tab === 'kitab' && isAdmin ? (
        <div
          id="cfg-panel-kitab"
          role="tabpanel"
          aria-labelledby="cfg-tab-kitab"
          className="space-y-5"
        >
          <section className="card-ledger p-5">
            <h2 className="text-lg font-bold m-0 mb-3">Tambah Kitab Baru</h2>
            <form onSubmit={handleAddKitab} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div className="sm:col-span-2">
                <label htmlFor="kb-nama" className="field-label">Nama Kitab</label>
                <input id="kb-nama" required value={newKbNama} onChange={(e) => setNewKbNama(e.target.value)} className="field-input" placeholder="Mis. K. Mu'amalah" />
              </div>
              <div>
                <label htmlFor="kb-kelas" className="field-label">Kelas</label>
                <select id="kb-kelas" value={newKbKelas} onChange={(e) => setNewKbKelas(e.target.value)} className="field-select">
                  <option value="">Semua Kelas</option>
                  {kelasList.map((k) => <option key={k.id} value={k.id}>{k.label_file}</option>)}
                </select>
              </div>
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <label htmlFor="kb-hal" className="field-label">Hal.</label>
                  <input id="kb-hal" type="number" min={1} required value={newKbHal} onChange={(e) => setNewKbHal(e.target.value)} className="field-input" />
                </div>
                <button type="submit" disabled={addingKitab} className="btn-primary shrink-0">
                  {addingKitab ? 'Menambah...' : 'Tambah'}
                </button>
              </div>
            </form>
          </section>

          <section className="card-ledger overflow-hidden">
            <div className="p-4 border-b border-[var(--border-soft)]">
              <h2 className="text-lg font-bold m-0">Daftar Kitab ({kitabRows.length})</h2>
            </div>

            {/* Mobile stacked cards */}
            <div className="md:hidden divide-y divide-[var(--border-soft)]">
              {kitabRows.map((kb) => {
                const isProtected = Boolean(kb.is_alquran || kb.id === 'alquran');
                const isBusy = busyKitabId === kb.id;
                return (
                  <article key={kb.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-[var(--ink)]">{kb.nama}</div>
                        <div className="text-xs text-[var(--ink-muted)] mt-0.5">
                          {kb.kelas_id ? kelasMap.get(kb.kelas_id) || kb.kelas_id : 'Semua Kelas'} | {kb.total_halaman} halaman
                        </div>
                      </div>
                      {isProtected ? <span className="badge-meta shrink-0">Utama</span> : null}
                    </div>
                    <div className={isProtected ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-2 gap-2'}>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditKitab(kb)}
                        className="btn-secondary text-sm"
                      >
                        Edit
                      </button>
                      {!isProtected ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDeletingKitab(kb)}
                          className="btn-danger text-sm"
                        >
                          Hapus
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Kitab</th>
                    <th>Kelas</th>
                    <th style={{ textAlign: 'right' }}>Total Halaman</th>
                    <th style={{ textAlign: 'right' }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {kitabRows.map((kb) => {
                    const isProtected = Boolean(kb.is_alquran || kb.id === 'alquran');
                    const isBusy = busyKitabId === kb.id;
                    return (
                      <tr key={kb.id}>
                        <td className="font-bold">{kb.nama}</td>
                        <td className="text-xs text-[var(--ink-muted)]">
                          {kb.kelas_id ? kelasMap.get(kb.kelas_id) || kb.kelas_id : 'Semua Kelas'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{kb.total_halaman}</td>
                        <td style={{ textAlign: 'right' }}>
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openEditKitab(kb)}
                              aria-label={`Edit kitab ${kb.nama}`}
                              className="btn-secondary text-xs px-3"
                            >
                              Edit
                            </button>
                            {isProtected ? (
                              <span className="badge-meta">Utama</span>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setDeletingKitab(kb)}
                                aria-label={`Hapus kitab ${kb.nama}`}
                                className="btn-danger text-xs px-3"
                              >
                                Hapus
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      <ModalDialog
        open={confirmClearTtd}
        onClose={() => setConfirmClearTtd(false)}
        titleId="del-ttd-title"
        title="Hapus Tanda Tangan Tersimpan?"
        size="sm"
        busy={savingTtd}
      >
        <p className="text-sm text-[var(--ink-muted)] m-0 mb-4 leading-relaxed">
          Tanda tangan digital yang tersimpan akan dihapus dari seluruh rapot PDF Anda sampai Anda menyimpan tanda tangan baru.
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" disabled={savingTtd} onClick={() => setConfirmClearTtd(false)} className="btn-secondary">
            Batal
          </button>
          <button type="button" disabled={savingTtd} onClick={() => void saveTtdProfile(true)} className="btn-danger">
            {savingTtd ? 'Menghapus...' : 'Ya, Hapus TTD'}
          </button>
        </div>
      </ModalDialog>

      <ModalDialog
        open={Boolean(editingStaff)}
        onClose={() => {
          if (!editingStaff || busyStaffId !== editingStaff.id) {
            setEditingStaff(null);
            setEditStError('');
          }
        }}
        titleId="edit-staff-title"
        title="Edit Profil Anggota Tim"
        size="md"
        busy={Boolean(editingStaff && busyStaffId === editingStaff.id)}
      >
        {editingStaff ? (
          <form onSubmit={handleSaveEditStaff} className="space-y-4">
            {editStError ? (
              <div
                role="alert"
                className="rounded-lg border border-[var(--danger-text)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger-text)]"
              >
                {editStError}
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-st-singkat" className="field-label">Nama Singkat</label>
                <input
                  id="edit-st-singkat"
                  type="text"
                  required
                  value={editStForm.nama_singkat}
                  onChange={(e) => setEditStForm({ ...editStForm, nama_singkat: e.target.value })}
                  className="field-input"
                  placeholder="Mis. Ust. Hasan"
                />
              </div>
              <div>
                <label htmlFor="edit-st-lengkap" className="field-label">Nama Lengkap (di Rapot PDF)</label>
                <input
                  id="edit-st-lengkap"
                  type="text"
                  value={editStForm.nama_lengkap}
                  onChange={(e) => setEditStForm({ ...editStForm, nama_lengkap: e.target.value })}
                  className="field-input"
                  placeholder="Nama lengkap resmi"
                />
              </div>
              <div>
                <label htmlFor="edit-st-email" className="field-label">Email Google</label>
                <input
                  id="edit-st-email"
                  type="email"
                  value={editStForm.email}
                  onChange={(e) => setEditStForm({ ...editStForm, email: e.target.value })}
                  className="field-input"
                  placeholder="email@gmail.com"
                />
              </div>
              <div>
                <label htmlFor="edit-st-wa" className="field-label">Nomor WhatsApp</label>
                <input
                  id="edit-st-wa"
                  type="tel"
                  value={editStForm.no_wa}
                  onChange={(e) => setEditStForm({ ...editStForm, no_wa: e.target.value })}
                  className="field-input"
                  placeholder="08123456789"
                />
              </div>
              <div>
                <label htmlFor="edit-st-role" className="field-label">Peran</label>
                <select
                  id="edit-st-role"
                  disabled={editingStaff.id === currentStaff.id}
                  value={editStForm.role}
                  onChange={(e) => setEditStForm({ ...editStForm, role: e.target.value as StaffRole })}
                  className="field-select"
                >
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-end pb-2">
                <label htmlFor="edit-st-aktif" className="flex items-center gap-2.5 text-sm font-medium text-[var(--ink)] cursor-pointer select-none min-h-[44px]">
                  <input
                    id="edit-st-aktif"
                    type="checkbox"
                    disabled={editingStaff.id === currentStaff.id}
                    checked={editStForm.aktif}
                    onChange={(e) => setEditStForm({ ...editStForm, aktif: e.target.checked })}
                    className="h-4 w-4 accent-[var(--green)]"
                  />
                  <span>Akun aktif (dapat login)</span>
                </label>
              </div>
            </div>

            {editingStaff.id === currentStaff.id ? (
              <p className="text-xs text-[var(--ink-muted)] m-0">
                Peran dan status aktif akun Admin Anda sendiri tidak dapat diubah di sini.
              </p>
            ) : null}

            <div className="border border-[var(--border-soft)] rounded-xl p-3.5 bg-[var(--surface-subtle)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="field-label m-0">Tanda Tangan Digital (Rapot PDF)</span>
                {editStForm.ttd_data_url ? (
                  <span className="badge-status status-hadir">Tersimpan</span>
                ) : (
                  <span className="badge-status status-sakit">Belum ada</span>
                )}
              </div>

              {editStForm.ttd_data_url ? (
                <div className="bg-white border border-[var(--border-soft)] rounded-lg p-2 inline-block">
                  <img
                    src={editStForm.ttd_data_url}
                    alt={`Pratinjau tanda tangan ${editStForm.nama_singkat || 'anggota tim'}`}
                    width={220}
                    height={80}
                    className="max-h-20 w-auto object-contain block"
                  />
                </div>
              ) : (
                <p className="text-xs text-[var(--ink-muted)] m-0">
                  Belum ada tanda tangan tersimpan.
                </p>
              )}

              <div>
                <p className="text-xs text-[var(--ink-muted)] m-0 mb-1.5">
                  Gambar tanda tangan langsung pada kotak di bawah, atau unggah gambar PNG/JPG/WebP.
                </p>
                <canvas
                  ref={editTtdCanvasRef}
                  width={440}
                  height={130}
                  aria-label="Kanvas gambar tanda tangan anggota tim"
                  onPointerDown={handleEditTtdPointerDown}
                  onPointerMove={handleEditTtdPointerMove}
                  onPointerUp={handleEditTtdPointerUp}
                  onPointerLeave={handleEditTtdPointerUp}
                  className="w-full max-w-[440px] h-[130px] bg-white border border-[var(--border-soft)] rounded-lg touch-none cursor-crosshair block"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="btn-secondary text-xs px-3 cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--green)]">
                  Unggah Gambar TTD
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => void handleEditTtdUpload(e)}
                  />
                </label>
                <button
                  type="button"
                  onClick={clearEditTtdCanvas}
                  className="btn-secondary text-xs px-3"
                >
                  Bersihkan Kanvas
                </button>
                {editStForm.ttd_data_url ? (
                  <button
                    type="button"
                    onClick={() => {
                      clearEditTtdCanvas();
                      setEditStForm((prev) => ({ ...prev, ttd_data_url: '' }));
                    }}
                    className="btn-danger text-xs px-3"
                  >
                    Hapus TTD
                  </button>
                ) : null}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-soft)]">
              <button
                type="button"
                disabled={busyStaffId === editingStaff.id}
                onClick={() => {
                  setEditingStaff(null);
                  setEditStError('');
                }}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyStaffId === editingStaff.id}
                className="btn-primary"
              >
                {busyStaffId === editingStaff.id ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        ) : null}
      </ModalDialog>

      <ModalDialog
        open={Boolean(deletingStaff)}
        onClose={() => setDeletingStaff(null)}
        titleId="del-staff-title"
        title="Hapus Akun Anggota Tim?"
        size="sm"
        busy={Boolean(deletingStaff && busyStaffId === deletingStaff.id)}
      >
        {deletingStaff ? (
          <>
            <p className="text-sm text-[var(--ink-muted)] m-0 mb-4 leading-relaxed">
              Hapus akun <strong>{deletingStaff.nama_singkat}</strong>? Santri binaan di bawah wali ini akan berubah menjadi belum punya wali, tetapi nilai dan riwayat santri tetap aman.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busyStaffId === deletingStaff.id}
                onClick={() => setDeletingStaff(null)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyStaffId === deletingStaff.id}
                onClick={() => void handleDeleteStaff(deletingStaff)}
                className="btn-danger"
              >
                {busyStaffId === deletingStaff.id ? 'Menghapus...' : 'Ya, Hapus Akun'}
              </button>
            </div>
          </>
        ) : null}
      </ModalDialog>

      <ModalDialog
        open={Boolean(editingKitab)}
        onClose={() => setEditingKitab(null)}
        titleId="edit-kitab-title"
        title="Edit Data Kitab"
        busy={Boolean(editingKitab && busyKitabId === editingKitab.id)}
      >
        {editingKitab ? (
          <form onSubmit={handleUpdateKitab} className="space-y-3">
            <div>
              <label htmlFor="edit-kb-nama" className="field-label">Nama Kitab</label>
              <input
                id="edit-kb-nama"
                type="text"
                required
                value={editKbForm.nama}
                onChange={(e) => setEditKbForm({ ...editKbForm, nama: e.target.value })}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="edit-kb-judul" className="field-label">Judul Lembar PDF (opsional)</label>
              <input
                id="edit-kb-judul"
                type="text"
                value={editKbForm.judul_lembar}
                onChange={(e) => setEditKbForm({ ...editKbForm, judul_lembar: e.target.value })}
                placeholder={`Otomatis: MAKNA ${(editKbForm.nama || 'KITAB').toUpperCase()}`}
                className="field-input"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-kb-kelas" className="field-label">Kelas</label>
                <select
                  id="edit-kb-kelas"
                  value={editKbForm.kelas_id}
                  onChange={(e) => setEditKbForm({ ...editKbForm, kelas_id: e.target.value })}
                  className="field-select"
                >
                  <option value="">Semua Kelas</option>
                  {kelasList.map((k) => <option key={k.id} value={k.id}>{k.label_file}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="edit-kb-hal" className="field-label">Total Halaman</label>
                <input
                  id="edit-kb-hal"
                  type="number"
                  min={1}
                  required
                  value={editKbForm.total_halaman}
                  onChange={(e) => setEditKbForm({ ...editKbForm, total_halaman: e.target.value })}
                  className="field-input"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <button
                type="button"
                disabled={busyKitabId === editingKitab.id}
                onClick={() => setEditingKitab(null)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyKitabId === editingKitab.id}
                className="btn-primary"
              >
                {busyKitabId === editingKitab.id ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        ) : null}
      </ModalDialog>

      <ModalDialog
        open={Boolean(deletingKitab)}
        onClose={() => setDeletingKitab(null)}
        titleId="del-kitab-title"
        title="Hapus Kitab?"
        size="sm"
        busy={Boolean(deletingKitab && busyKitabId === deletingKitab.id)}
      >
        {deletingKitab ? (
          <>
            <p className="text-sm text-[var(--ink-muted)] m-0 mb-4 leading-relaxed">
              Hapus kitab <strong>{deletingKitab.nama}</strong>? Seluruh progres Pantau Makna dan tanggungan nambal yang terkait dengan kitab ini juga akan terhapus permanen dan tidak bisa dikembalikan.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busyKitabId === deletingKitab.id}
                onClick={() => setDeletingKitab(null)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyKitabId === deletingKitab.id}
                onClick={() => void handleDeleteKitab(deletingKitab)}
                className="btn-danger"
              >
                {busyKitabId === deletingKitab.id ? 'Menghapus...' : 'Ya, Hapus Kitab'}
              </button>
            </div>
          </>
        ) : null}
      </ModalDialog>

      <ToastRegion toast={toast} onDismiss={dismiss} />
    </div>
  );
}

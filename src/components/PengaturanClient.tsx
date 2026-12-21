'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type {
  JenisKegiatan,
  KurikulumKitab,
  PonpesSettings,
  PresetSesiWaktu,
  StaffMember,
  StaffRole
} from '@/types/db';

type TabKey = 'profil' | 'tim' | 'pondok' | 'kegiatan' | 'kitab';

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
  const [tab, setTab] = useState<TabKey>('profil');
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);

  function notify(text: string, tone: 'ok' | 'error' = 'ok') {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 4000);
  }

  // ----- TTD Canvas State -----
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [savedTtd, setSavedTtd] = useState(currentStaff.ttd_data_url || '');
  const [myWa, setMyWa] = useState(currentStaff.no_wa || '');
  const [savingTtd, setSavingTtd] = useState(false);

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
    setHasStroke(true);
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
    drawingRef.current = false;
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  }

  async function saveTtdProfile(clearRemote = false) {
    const canvas = canvasRef.current;
    const nextTtd = clearRemote ? '' : hasStroke && canvas ? canvas.toDataURL('image/png') : savedTtd;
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
      if (clearRemote) clearCanvas();
      notify('Profil & tanda tangan digital berhasil disimpan.');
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

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nama_singkat: newStSingkat,
        nama_lengkap: newStLengkap || newStSingkat,
        email: newStEmail || null,
        role: newStRole
      })
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || 'Gagal menambah tim.', 'error');
    setStaffRows((prev) => [...prev, json.data]);
    setNewStSingkat('');
    setNewStLengkap('');
    setNewStEmail('');
    notify('Anggota tim berhasil ditambahkan.');
    router.refresh();
  }

  async function handleUpdateStaff(st: StaffMember, patch: Partial<StaffMember>) {
    const res = await fetch('/api/staff', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: st.id, ...patch })
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || 'Gagal memperbarui staff.', 'error');
    setStaffRows((prev) => prev.map((r) => (r.id === st.id ? json.data : r)));
    notify(`Data ${st.nama_singkat} diperbarui.`);
  }

  async function handleDeleteStaff(st: StaffMember) {
    if (st.id === currentStaff.id) return;
    const confirmed = window.confirm(
      `Hapus akun ${st.nama_singkat}? Santri binaan di bawah wali ini akan berubah menjadi belum punya wali.`
    );
    if (!confirmed) return;
    const res = await fetch(`/api/staff?id=${encodeURIComponent(st.id)}`, {
      method: 'DELETE'
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || 'Gagal menghapus akun tim.', 'error');
    setStaffRows((prev) => prev.filter((r) => r.id !== st.id));
    notify(`Akun ${st.nama_singkat} telah dihapus.`);
    router.refresh();
  }

  // ----- Admin: Settings state -----
  const [ponpesForm, setPonpesForm] = useState(settings);
  const [sesiDraft, setSesiDraft] = useState<PresetSesiWaktu[]>(settings.preset_sesi_waktu || []);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...ponpesForm, preset_sesi_waktu: sesiDraft })
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || 'Gagal menyimpan pengaturan.', 'error');
    setPonpesForm(json.data);
    notify('Identitas pondok & jadwal sesi berhasil disimpan.');
    router.refresh();
  }

  // ----- Admin: Jenis Kegiatan state -----
  const [jenisRows, setJenisRows] = useState<JenisKegiatan[]>(jenisList);
  const [newJkNama, setNewJkNama] = useState('');
  const [newJkCakupan, setNewJkCakupan] = useState<'per_kelas' | 'gabungan'>('gabungan');
  const [newJkMakna, setNewJkMakna] = useState(false);
  const [newJkRapot, setNewJkRapot] = useState(true);

  async function handleAddJenis(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/kurikulum', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entity: 'jenis_kegiatan',
        nama: newJkNama,
        cakupan: newJkCakupan,
        update_pantau_makna: newJkMakna,
        hitung_absensi_rapot: newJkRapot
      })
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || 'Gagal menambah jenis kegiatan.', 'error');
    setJenisRows((prev) => [...prev, json.data]);
    setNewJkNama('');
    notify('Jenis kegiatan ditambahkan.');
  }

  async function handleToggleJenis(j: JenisKegiatan, patch: Partial<JenisKegiatan>) {
    const res = await fetch('/api/kurikulum', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'jenis_kegiatan', ...j, ...patch })
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || 'Gagal memperbarui kegiatan.', 'error');
    setJenisRows((prev) => prev.map((r) => (r.id === j.id ? json.data : r)));
    notify(`Kegiatan ${j.nama} diperbarui.`);
  }

  // ----- Admin: Kitab state -----
  const [kitabRows, setKitabRows] = useState<KurikulumKitab[]>(kitabList);
  const [newKbNama, setNewKbNama] = useState('');
  const [newKbKelas, setNewKbKelas] = useState('cepatan');
  const [newKbHal, setNewKbHal] = useState('100');

  async function handleAddKitab(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/kurikulum', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entity: 'kitab',
        nama: newKbNama,
        kelas_id: newKbKelas || null,
        total_halaman: Number.parseInt(newKbHal, 10) || 1
      })
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || 'Gagal menambah kitab.', 'error');
    setKitabRows((prev) => [...prev, json.data]);
    setNewKbNama('');
    notify('Kitab baru ditambahkan.');
  }

  const tabs: Array<{ key: TabKey; label: string; adminOnly?: boolean }> = [
    { key: 'profil', label: 'TTD & Profil Saya' },
    { key: 'tim', label: 'Tim & Email Google', adminOnly: true },
    { key: 'pondok', label: 'Identitas & Sesi', adminOnly: true },
    { key: 'kegiatan', label: 'Jenis Kegiatan', adminOnly: true },
    { key: 'kitab', label: 'Kurikulum & Kitab', adminOnly: true }
  ];

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Menu pengaturan" className="flex flex-wrap gap-2 border-b border-[var(--border-soft)] pb-2">
        {tabs
          .filter((t) => !t.adminOnly || isAdmin)
          .map((t) => (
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

      {/* Tab 1: Profile & TTD Digital */}
      {tab === 'profil' ? (
        <section className="card-ledger p-5 max-w-2xl space-y-5">
          <div>
            <h2 className="text-lg font-bold m-0">Tanda Tangan Digital &amp; Profil</h2>
            <p className="text-sm text-[var(--ink-muted)] mt-1 m-0">
              Cukup simpan satu kali di sini. Tanda tangan otomatis terpasang di seluruh rapot santri asuhan Anda.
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

          {savedTtd ? (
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
                className="w-full h-44 touch-none cursor-crosshair block"
                aria-label="Area tanda tangan digital"
              />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={savingTtd} onClick={() => saveTtdProfile(false)} className="btn-primary">
                {savingTtd ? 'Menyimpan...' : 'Simpan Profil & TTD'}
              </button>
              <button type="button" onClick={clearCanvas} className="btn-secondary">
                Hapus Goresan
              </button>
              {savedTtd ? (
                <button type="button" disabled={savingTtd} onClick={() => saveTtdProfile(true)} className="btn-danger">
                  Hapus TTD Tersimpan
                </button>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {/* Tab 2: Staff & Google Email Whitelist */}
      {tab === 'tim' && isAdmin ? (
        <div className="space-y-5">
          <section className="card-ledger p-5">
            <h2 className="text-base font-bold m-0 mb-3">Tambah Guru / Wali Pamong / Admin</h2>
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
                  <option value="guru">Guru / Pengajar</option>
                  <option value="wali_pamong">Wali Pamong</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <button type="submit" className="btn-primary">Tambah Tim</button>
            </form>
          </section>

          <section className="card-ledger overflow-hidden">
            <div className="p-4 border-b border-[var(--border-soft)]">
              <h2 className="text-base font-bold m-0">Daftar Tim &amp; Email Login Google ({staffRows.length})</h2>
              <p className="text-xs text-[var(--ink-muted)] m-0 mt-1">
                Wali pamong baru otomatis masuk ke daftar ini saat pertama kali login dengan Google. Admin cukup mengatur peran, menonaktifkan, atau menghapus akun di sini.
              </p>
            </div>
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Nama</th>
                    <th>Email Google</th>
                    <th>Peran</th>
                    <th>TTD</th>
                    <th>Aksi Akun</th>
                  </tr>
                </thead>
                <tbody>
                  {staffRows.map((st) => (
                    <tr key={st.id}>
                      <td>
                        <div className="font-bold">{st.nama_singkat}</div>
                        <div className="text-xs text-[var(--ink-muted)]">{st.nama_lengkap}</div>
                      </td>
                      <td>
                        <input
                          type="email"
                          defaultValue={st.email || ''}
                          placeholder="Masukkan email Gmail..."
                          aria-label={`Email Google untuk ${st.nama_singkat}`}
                          onBlur={(e) => {
                            const val = e.target.value.trim().toLowerCase() || null;
                            if (val !== (st.email || null)) handleUpdateStaff(st, { email: val });
                          }}
                          className="field-input min-h-[38px] text-xs min-w-[210px]"
                        />
                      </td>
                      <td>
                        <select
                          aria-label={`Peran untuk ${st.nama_singkat}`}
                          value={st.role}
                          onChange={(e) => handleUpdateStaff(st, { role: e.target.value as StaffRole })}
                          className="field-select min-h-[38px] text-xs"
                        >
                          <option value="guru">Guru</option>
                          <option value="wali_pamong">Wali Pamong</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td>
                        {st.ttd_data_url ? (
                          <span className="badge-status status-hadir">Ada</span>
                        ) : (
                          <span className="badge-status status-sakit">Belum</span>
                        )}
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={st.id === currentStaff.id}
                            onClick={() => handleUpdateStaff(st, { aktif: !st.aktif })}
                            aria-label={`${st.aktif ? 'Nonaktifkan' : 'Aktifkan'} akun ${st.nama_singkat}`}
                            className={st.aktif ? 'btn-secondary min-h-[36px] text-xs px-3' : 'btn-primary min-h-[36px] text-xs px-3'}
                          >
                            {st.aktif ? 'Aktif' : 'Nonaktif'}
                          </button>
                          <button
                            type="button"
                            disabled={st.id === currentStaff.id}
                            onClick={() => handleDeleteStaff(st)}
                            aria-label={`Hapus akun ${st.nama_singkat}`}
                            className="btn-danger min-h-[36px] text-xs px-3"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {/* Tab 3: Settings & Preset Sesi Waktu */}
      {tab === 'pondok' && isAdmin ? (
        <form onSubmit={handleSaveSettings} className="card-ledger p-5 max-w-3xl space-y-4">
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
                <div key={idx} className="flex flex-wrap items-center gap-2">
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
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={p.liburOnly}
                      onChange={(e) => {
                        const next = [...sesiDraft];
                        next[idx] = { ...p, liburOnly: e.target.checked };
                        setSesiDraft(next);
                      }}
                    />
                    <span>Hanya saat libur sekolah</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setSesiDraft(sesiDraft.filter((_, i) => i !== idx))}
                    className="btn-danger min-h-[40px] px-3 text-xs"
                  >
                    Hapus
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setSesiDraft([...sesiDraft, { label: 'Sesi Baru', liburOnly: false }])}
                className="btn-secondary min-h-[40px] text-xs"
              >
                + Tambah Preset Sesi
              </button>
            </div>
          </div>
          <div className="pt-2">
            <button type="submit" className="btn-primary">Simpan Pengaturan</button>
          </div>
        </form>
      ) : null}

      {/* Tab 4: Jenis Kegiatan */}
      {tab === 'kegiatan' && isAdmin ? (
        <div className="space-y-5">
          <section className="card-ledger p-5">
            <h2 className="text-base font-bold m-0 mb-3">Tambah Jenis Kegiatan Baru</h2>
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
              <div className="flex flex-col gap-1.5 text-xs font-medium">
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={newJkMakna} onChange={(e) => setNewJkMakna(e.target.checked)} /> Update Pantau Makna</label>
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={newJkRapot} onChange={(e) => setNewJkRapot(e.target.checked)} /> Masuk Absensi Rapot</label>
              </div>
              <button type="submit" className="btn-primary">Tambah Kegiatan</button>
            </form>
          </section>

          <section className="card-ledger overflow-hidden">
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
                  {jenisRows.map((j) => (
                    <tr key={j.id}>
                      <td className="font-bold">{j.nama}</td>
                      <td className="text-xs">{j.cakupan === 'per_kelas' ? 'Per Kelas' : 'Gabungan'}</td>
                      <td>
                        <button type="button" onClick={() => handleToggleJenis(j, { update_pantau_makna: !j.update_pantau_makna })} className={j.update_pantau_makna ? 'badge-status status-hadir' : 'badge-status bg-[var(--surface-subtle)] text-[var(--ink-muted)]'}>
                          {j.update_pantau_makna ? 'Ya' : 'Tidak'}
                        </button>
                      </td>
                      <td>
                        <button type="button" onClick={() => handleToggleJenis(j, { hitung_absensi_rapot: !j.hitung_absensi_rapot })} className={j.hitung_absensi_rapot ? 'badge-status status-hadir' : 'badge-status bg-[var(--surface-subtle)] text-[var(--ink-muted)]'}>
                          {j.hitung_absensi_rapot ? 'Ya' : 'Tidak'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {/* Tab 5: Kurikulum & Kitab */}
      {tab === 'kitab' && isAdmin ? (
        <div className="space-y-5">
          <section className="card-ledger p-5">
            <h2 className="text-base font-bold m-0 mb-3">Tambah Kitab Baru</h2>
            <form onSubmit={handleAddKitab} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div className="sm:col-span-2">
                <label htmlFor="kb-nama" className="field-label">Nama Kitab</label>
                <input id="kb-nama" required value={newKbNama} onChange={(e) => setNewKbNama(e.target.value)} className="field-input" placeholder="Mis. K. Mu'amalah" />
              </div>
              <div>
                <label htmlFor="kb-kelas" className="field-label">Kelas</label>
                <select id="kb-kelas" value={newKbKelas} onChange={(e) => setNewKbKelas(e.target.value)} className="field-select">
                  {kelasList.map((k) => <option key={k.id} value={k.id}>{k.label_file}</option>)}
                </select>
              </div>
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <label htmlFor="kb-hal" className="field-label">Hal.</label>
                  <input id="kb-hal" type="number" min={1} required value={newKbHal} onChange={(e) => setNewKbHal(e.target.value)} className="field-input" />
                </div>
                <button type="submit" className="btn-primary shrink-0">Tambah</button>
              </div>
            </form>
          </section>

          <section className="card-ledger overflow-hidden">
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Kitab</th>
                    <th>Kelas</th>
                    <th style={{ textAlign: 'right' }}>Total Halaman</th>
                  </tr>
                </thead>
                <tbody>
                  {kitabRows.map((kb) => (
                    <tr key={kb.id}>
                      <td className="font-bold">{kb.nama}</td>
                      <td className="text-xs uppercase text-[var(--ink-muted)]">{kb.kelas_id || 'Semua'}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{kb.total_halaman}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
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

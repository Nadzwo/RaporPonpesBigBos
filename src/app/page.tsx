import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { AppShell } from '@/components/AppShell';
import { PendingApproval } from '@/components/PendingApproval';
import { CopyWaButton, QuickResolveNambalButton } from '@/components/DashboardActions';
import { buildWaReport, formatTanggalIndo } from '@/lib/wa-template';
import type { AbsenStatus } from '@/types/db';

export const dynamic = 'force-dynamic';

function getTodayJakarta(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

const ALASAN_LABELS: Record<string, string> = {
  alfa: 'Alfa',
  pulang: 'Pulang',
  sakit: 'Sakit',
  izin: 'Izin'
};

export default async function DashboardPage() {
  const { user, staff } = await getCurrentStaff();
  if (!user) redirect('/login');
  if (!staff) return <PendingApproval email={user.email || '(email tidak tersedia)'} />;

  const isAdmin = staff.role === 'admin';
  const isGuru = staff.role === 'guru';
  const seeAllScope = isAdmin || isGuru;

  if (staff.role === 'wali_pamong' && !staff.onboarding_done) {
    redirect('/onboarding');
  }

  const supabase = await createClient();
  const today = getTodayJakarta();

  const [
    settingsRes,
    santriRes,
    kelasRes,
    staffRes,
    sesiTodayRes,
    nambalAllRes
  ] = await Promise.all([
    supabase.from('ponpes_settings').select('wa_closing').eq('id', 'default').single(),
    supabase
      .from('santri')
      .select('id, nama_lengkap, nama_panggilan, kelas_aktif_id, wali_pamong_id, jenis_kelamin, status, biodata')
      .eq('status', 'aktif')
      .order('nama_lengkap'),
    supabase.from('kurikulum_kelas').select('id, nama, label_file, urutan').order('urutan'),
    supabase.from('staff').select('id, nama_singkat, role, ttd_data_url').eq('aktif', true).order('nama_singkat'),
    supabase
      .from('sesi_pengajian')
      .select(
        'id, tanggal, sesi_waktu, materi_teks, halaman_expr, jenis_kegiatan(nama, cakupan, label_wa_prefix), kurikulum_kelas(label_file), kurikulum_kitab(nama), absensi_sesi(status, santri(id, nama_panggilan, nama_lengkap, jenis_kelamin))'
      )
      .eq('tanggal', today)
      .order('created_at', { ascending: false }),
    seeAllScope
      ? supabase
          .from('tanggungan_nambal')
          .select(
            'id, halaman_expr, alasan_absen, santri(id, nama_lengkap, nama_panggilan, kelas_aktif_id, wali_pamong_id), kurikulum_kitab(nama), sesi_pengajian(tanggal, sesi_waktu)',
            { count: 'exact' }
          )
          .eq('status', 'belum')
          .order('created_at', { ascending: false })
          .limit(8)
      : Promise.resolve({ data: null, count: 0 })
  ]);

  const activeSantri = santriRes.data || [];
  const kelasList = kelasRes.data || [];
  const staffList = staffRes.data || [];
  const waClosing = settingsRes.data?.wa_closing || 'الحمدلله جزاكم الله خيرا 🙏';

  const scopedSantri = seeAllScope
    ? activeSantri
    : activeSantri.filter((s) => s.wali_pamong_id === staff.id);

  type NambalDashRow = {
    id: string;
    halaman_expr: string;
    alasan_absen: string;
    santri: { id: string; nama_lengkap: string; nama_panggilan: string; kelas_aktif_id: string; wali_pamong_id: string | null } | null;
    kurikulum_kitab: { nama: string } | null;
    sesi_pengajian: { tanggal: string; sesi_waktu: string } | null;
  };

  let pendingNambal: NambalDashRow[] = [];
  let totalPendingNambal = 0;

  if (seeAllScope) {
    pendingNambal = (nambalAllRes.data || []) as unknown as NambalDashRow[];
    totalPendingNambal = nambalAllRes.count ?? pendingNambal.length;
  } else if (scopedSantri.length > 0) {
    const scopedIds = scopedSantri.map((s) => s.id);
    const nambalScopedRes = await supabase
      .from('tanggungan_nambal')
      .select(
        'id, halaman_expr, alasan_absen, santri(id, nama_lengkap, nama_panggilan, kelas_aktif_id, wali_pamong_id), kurikulum_kitab(nama), sesi_pengajian(tanggal, sesi_waktu)',
        { count: 'exact' }
      )
      .eq('status', 'belum')
      .in('santri_id', scopedIds)
      .order('created_at', { ascending: false })
      .limit(8);
    pendingNambal = (nambalScopedRes.data || []) as unknown as NambalDashRow[];
    totalPendingNambal = nambalScopedRes.count ?? pendingNambal.length;
  }

  const todaySessions = (sesiTodayRes.data || []) as unknown as Array<{
    id: string;
    tanggal: string;
    sesi_waktu: string;
    materi_teks: string;
    halaman_expr: string;
    jenis_kegiatan: { nama: string; cakupan: 'per_kelas' | 'gabungan'; label_wa_prefix: string } | null;
    kurikulum_kelas: { label_file: string } | null;
    kurikulum_kitab: { nama: string } | null;
    absensi_sesi: Array<{
      status: AbsenStatus;
      santri: { id: string; nama_panggilan: string; nama_lengkap: string; jenis_kelamin: 'L' | 'P' } | null;
    }>;
  }>;

  const kelasMap = new Map(kelasList.map((k) => [k.id, k.label_file]));
  const kelasCounts = kelasList.map((k) => ({
    ...k,
    count: scopedSantri.filter((s) => s.kelas_aktif_id === k.id).length
  }));
  const visibleKelasCounts = seeAllScope ? kelasCounts : kelasCounts.filter((k) => k.count > 0);

  const waliCounts = staffList
    .filter((st) => activeSantri.some((s) => s.wali_pamong_id === st.id))
    .map((st) => ({
      ...st,
      count: activeSantri.filter((s) => s.wali_pamong_id === st.id).length
    }));
  const unassignedCount = activeSantri.filter((s) => !s.wali_pamong_id).length;

  const myMissingTtd = staff.role !== 'guru' && !staff.ttd_data_url;

  return (
    <AppShell staff={staff}>
      {/* Primary Operational Focus */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[var(--border-soft)]">
        <div>
          <h1 className="page-title">Assalamu&apos;alaikum, {staff.nama_singkat}</h1>
          <p className="page-subtitle">
            {formatTanggalIndo(today)} |{' '}
            {seeAllScope
              ? `${activeSantri.length} santri aktif (keseluruhan)`
              : `${scopedSantri.length} santri binaan Anda`}{' '}
            | {todaySessions.length} sesi tercatat hari ini
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/absensi" className="btn-primary">
            Catat Pengajian &amp; WA
          </Link>
          {seeAllScope ? (
            <Link href="/santri" className="btn-secondary">
              {isAdmin ? 'Kelola Santri & Rapot' : 'Santri & Rapot'}
            </Link>
          ) : (
            <>
              <Link href={`/santri?wali=${staff.id}`} className="btn-secondary">
                Santri Binaan ({scopedSantri.length})
              </Link>
              <Link href="/onboarding" className="btn-secondary">
                Atur Santri Binaan
              </Link>
            </>
          )}
        </div>
      </section>

      {myMissingTtd ? (
        <div
          role="status"
          className="mt-5 p-4 rounded-[8px] bg-[var(--yellow-tint)] border border-[#8f7300] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="m-0 text-sm font-medium text-[var(--ink)]">
            Tanda tangan digital Anda belum tersimpan. Simpan satu kali agar otomatis tampil di seluruh rapot santri binaan Anda.
          </p>
          <Link href="/pengaturan" className="btn-secondary shrink-0">
            Atur Tanda Tangan
          </Link>
        </div>
      ) : null}

      {/* Main Split Layout: Today's Sessions + Urgent Nambal Queue */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 card-ledger p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-bold m-0">Pengajian Hari Ini</h2>
              <p className="text-xs text-[var(--ink-muted)] m-0 mt-0.5">
                Salin ulang laporan WA untuk grup pondok kapan saja
              </p>
            </div>
            <Link href="/absensi?tab=riwayat" className="text-sm font-semibold text-[var(--green)] hover:underline whitespace-nowrap">
              Lihat semua riwayat
            </Link>
          </div>

          {todaySessions.length === 0 ? (
            <div className="p-6 rounded-[8px] bg-[var(--canvas)] border border-dashed border-[var(--border)] text-center">
              <p className="m-0 text-sm font-semibold text-[var(--ink)]">
                Belum ada sesi pengajian yang dicatat hari ini.
              </p>
              <p className="m-0 mt-1 text-xs text-[var(--ink-muted)]">
                Klik tombol Catat Pengajian &amp; WA di atas untuk mulai mengabsen dan membuat teks laporan WA otomatis.
              </p>
              <Link href="/absensi" className="btn-secondary mt-4">
                Mulai Sesi Pertama
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {todaySessions.map((sesi) => {
                const participants = sesi.absensi_sesi
                  .filter((a) => a.santri)
                  .map((a) => ({
                    id: a.santri!.id,
                    nama_panggilan: a.santri!.nama_panggilan,
                    nama_lengkap: a.santri!.nama_lengkap,
                    jenis_kelamin: a.santri!.jenis_kelamin,
                    status: a.status
                  }));
                const hadirCount = participants.filter((p) => p.status === 'hadir').length;
                const kurangCount = participants.length - hadirCount;
                const waText = buildWaReport({
                  tanggal: sesi.tanggal,
                  sesiWaktu: sesi.sesi_waktu,
                  jenisNama: sesi.jenis_kegiatan?.nama || 'Pengajian',
                  labelWaPrefix: sesi.jenis_kegiatan?.label_wa_prefix || 'Update Materi',
                  cakupan: sesi.jenis_kegiatan?.cakupan || 'per_kelas',
                  kelasLabel: sesi.kurikulum_kelas?.label_file || null,
                  kitabNama: sesi.kurikulum_kitab?.nama || null,
                  materiTeks: sesi.materi_teks,
                  halamanExpr: sesi.halaman_expr,
                  participants,
                  waClosing
                });

                return (
                  <article
                    key={sesi.id}
                    className="p-4 rounded-[8px] border border-[var(--border-soft)] bg-[var(--canvas)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[var(--ink)]">
                        {sesi.sesi_waktu} | {sesi.jenis_kegiatan?.nama}
                        {sesi.kurikulum_kelas ? ` (${sesi.kurikulum_kelas.label_file})` : ''}
                      </div>
                      <div className="text-xs text-[var(--ink-muted)] mt-1">
                        {sesi.kurikulum_kitab?.nama || sesi.materi_teks || 'Tanpa judul materi'}
                        {sesi.halaman_expr ? ` | Hal: ${sesi.halaman_expr}` : ''}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs">
                        <span className="badge-status status-hadir">Hadir: {hadirCount}</span>
                        {kurangCount > 0 ? (
                          <span className="badge-status status-alfa">Kurang: {kurangCount}</span>
                        ) : (
                          <span className="badge-status status-hadir">Semua hadir</span>
                        )}
                      </div>
                    </div>
                    <CopyWaButton text={waText} label="Salin WA" />
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 card-ledger p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-bold m-0">
                {seeAllScope
                  ? `Antrean Nambal (${totalPendingNambal})`
                  : `Antrean Nambal Binaan (${totalPendingNambal})`}
              </h2>
              <p className="text-xs text-[var(--ink-muted)] m-0 mt-0.5">
                Halaman bolong otomatis dari absensi pengajian makna
              </p>
            </div>
            <Link href="/nambal" className="text-sm font-semibold text-[var(--green)] hover:underline whitespace-nowrap">
              Semua
            </Link>
          </div>

          {pendingNambal.length === 0 ? (
            <div className="p-5 rounded-[8px] bg-[var(--canvas)] border border-dashed border-[var(--border)] text-center">
              <p className="m-0 text-sm font-medium text-[var(--ink)]">
                {seeAllScope
                  ? 'Belum ada tanggungan nambal yang menunggu.'
                  : 'Belum ada tanggungan nambal pada santri binaan Anda.'}
              </p>
              <p className="m-0 mt-1 text-xs text-[var(--ink-muted)]">
                Tanggungan akan muncul otomatis jika ada santri tidak hadir pada sesi Pengajian Makna yang mencantumkan kitab &amp; halaman.
              </p>
            </div>
          ) : (
            <ul className="list-none m-0 p-0 space-y-2.5">
              {pendingNambal.map((item) => (
                <li
                  key={item.id}
                  className="p-3 rounded-[8px] border border-[var(--border-soft)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/santri/${item.santri?.id || ''}?tab=nambal`}
                      className="text-sm font-bold text-[var(--ink)] hover:text-[var(--green)] no-underline block truncate"
                    >
                      {item.santri?.nama_lengkap || 'Santri'}
                    </Link>
                    <div className="text-xs text-[var(--ink-muted)] mt-0.5">
                      {item.kurikulum_kitab?.nama || 'Kitab'} Hal. <strong>{item.halaman_expr}</strong>
                    </div>
                    <div className="text-xs text-[var(--ink-muted)] mt-1 flex flex-wrap items-center gap-2">
                      <span className={`badge-status status-${item.alasan_absen}`}>
                        {ALASAN_LABELS[item.alasan_absen] || item.alasan_absen}
                      </span>
                      <span>
                        {item.sesi_pengajian?.tanggal
                          ? formatTanggalIndo(item.sesi_pengajian.tanggal)
                          : ''}
                      </span>
                    </div>
                  </div>
                  <QuickResolveNambalButton nambalId={item.id} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Role-aware Bottom Breakdown */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="card-ledger p-5">
          <h2 className="text-lg font-bold m-0 mb-3">
            {seeAllScope ? 'Sebaran Santri per Kelas (Keseluruhan)' : 'Sebaran Santri Binaan per Kelas'}
          </h2>
          {visibleKelasCounts.length === 0 ? (
            <div className="p-5 rounded-[8px] bg-[var(--canvas)] border border-dashed border-[var(--border)] text-center">
              <p className="m-0 text-sm font-medium text-[var(--ink)]">
                Anda belum memilih santri binaan.
              </p>
              <Link href="/onboarding" className="btn-secondary mt-3">
                Atur Santri Binaan
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {visibleKelasCounts.map((k) => (
                <Link
                  key={k.id}
                  href={seeAllScope ? `/santri?kelas=${k.id}` : `/santri?kelas=${k.id}&wali=${staff.id}`}
                  className="p-3.5 rounded-[8px] border border-[var(--border-soft)] bg-[var(--canvas)] hover:bg-[var(--green-tint)] transition-colors no-underline text-inherit flex items-center justify-between"
                >
                  <span className="font-semibold text-sm">{k.label_file}</span>
                  <span className="text-xl font-bold text-[var(--green-hover)]">{k.count}</span>
                </Link>
              ))}
            </div>
          )}
        </section>

        {isAdmin ? (
          <section className="card-ledger p-5">
            <h2 className="text-lg font-bold m-0 mb-3">Sebaran Santri per Wali Pamong</h2>
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Wali Pamong</th>
                    <th style={{ textAlign: 'right' }}>Santri</th>
                    <th style={{ textAlign: 'right' }}>TTD Digital</th>
                  </tr>
                </thead>
                <tbody>
                  {waliCounts.map((w) => (
                    <tr key={w.id}>
                      <td>
                        <Link
                          href={`/santri?wali=${w.id}`}
                          className="font-semibold text-[var(--ink)] hover:text-[var(--green)] no-underline"
                        >
                          {w.nama_singkat}
                        </Link>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{w.count}</td>
                      <td style={{ textAlign: 'right' }}>
                        {w.ttd_data_url ? (
                          <span className="badge-status status-hadir">Tersimpan</span>
                        ) : (
                          <span className="badge-status status-sakit">Belum ada</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {unassignedCount > 0 ? (
                    <tr>
                      <td>
                        <Link
                          href="/santri?wali=__unassigned__"
                          className="font-semibold text-[var(--ink-muted)] hover:text-[var(--green)] no-underline"
                        >
                          Belum punya wali pamong
                        </Link>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{unassignedCount}</td>
                      <td style={{ textAlign: 'right' }}>
                        <span className="badge-status status-pulang">Menunggu</span>
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        ) : isGuru ? (
          <section className="card-ledger p-5 flex flex-col justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold m-0 mb-2">Ringkasan Akses Guru</h2>
              <p className="text-sm text-[var(--ink-muted)] m-0 leading-relaxed">
                Sebagai Guru / Pengajar, Anda dapat mencatat sesi pengajian untuk semua kelas,
                menyalin laporan WhatsApp otomatis, serta membantu menandai setoran nambal santri.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <Link href="/absensi" className="btn-secondary text-sm">
                Absensi &amp; WA
              </Link>
              <Link href="/nambal" className="btn-secondary text-sm">
                Antrean Nambal
              </Link>
              <Link href="/santri" className="btn-secondary text-sm">
                Santri &amp; Rapot
              </Link>
            </div>
          </section>
        ) : (
          <section className="card-ledger p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-lg font-bold m-0">
                Daftar Santri Binaan Anda ({scopedSantri.length})
              </h2>
              <Link href="/onboarding" className="text-sm font-semibold text-[var(--green)] hover:underline whitespace-nowrap">
                Atur Binaan
              </Link>
            </div>
            {scopedSantri.length === 0 ? (
              <div className="p-5 rounded-[8px] bg-[var(--canvas)] border border-dashed border-[var(--border)] text-center">
                <p className="m-0 text-sm font-medium text-[var(--ink)]">
                  Belum ada santri binaan yang terhubung ke akun Anda.
                </p>
                <p className="m-0 mt-1 text-xs text-[var(--ink-muted)]">
                  Pilih santri binaan agar Anda bisa langsung mengisi nilai, Pantau Makna, dan mengunduh rapot PDF.
                </p>
                <Link href="/onboarding" className="btn-secondary mt-3">
                  Atur Santri Binaan
                </Link>
              </div>
            ) : (
              <>
                <div className="table-scroll">
                  <table className="ledger-table">
                    <thead>
                      <tr>
                        <th>Nama Santri</th>
                        <th>Kelas</th>
                        <th style={{ textAlign: 'right' }}>Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scopedSantri.slice(0, 10).map((s) => {
                        const bio = (s.biodata || {}) as Record<string, string | undefined>;
                        const klsSekolah = bio.kelasSekolah ? ` (Kls ${bio.kelasSekolah})` : '';
                        return (
                          <tr key={s.id}>
                            <td>
                              <div className="font-semibold text-[var(--ink)]">{s.nama_lengkap}</div>
                            </td>
                            <td className="text-xs text-[var(--ink-muted)] whitespace-nowrap">
                              {kelasMap.get(s.kelas_aktif_id) || s.kelas_aktif_id}
                              {klsSekolah}
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div className="inline-flex items-center gap-3 whitespace-nowrap">
                                <Link
                                  href={`/santri/${s.id}`}
                                  className="inline-flex items-center min-h-[44px] text-sm font-semibold text-[var(--green)] hover:underline"
                                >
                                  Rapot
                                </Link>
                                <a
                                  href={`/api/pdf/${encodeURIComponent(s.id)}`}
                                  className="inline-flex items-center min-h-[44px] text-sm font-semibold text-[var(--ink)] hover:text-[var(--green)] hover:underline"
                                >
                                  PDF
                                </a>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {scopedSantri.length > 10 ? (
                  <div className="mt-3 pt-3 border-t border-[var(--border-soft)] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[var(--ink-muted)]">
                      Menampilkan 10 dari {scopedSantri.length} santri binaan
                    </span>
                    <Link
                      href={`/santri?wali=${staff.id}`}
                      className="font-semibold text-[var(--green)] hover:underline"
                    >
                      Lihat semua di Santri &amp; Rapot
                    </Link>
                  </div>
                ) : null}
              </>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}

import { redirect } from 'next/navigation';
import { getCurrentStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { AppShell } from '@/components/AppShell';
import { PendingApproval } from '@/components/PendingApproval';
import { AbsensiClient, type AbsensiSesiHistoryItem } from '@/components/AbsensiClient';
import type { JenisKegiatan, PresetSesiWaktu, StaffRole } from '@/types/db';

export const dynamic = 'force-dynamic';

function getTodayJakarta(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

export default async function AbsensiPage({
  searchParams
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { user, staff } = await getCurrentStaff();
  if (!user) redirect('/login');
  if (!staff) return <PendingApproval email={user.email || '(email tidak tersedia)'} />;

  const params = await searchParams;
  const supabase = await createClient();

  const [settingsRes, jenisRes, kelasRes, kitabRes, staffRes, santriRes, historyRes] =
    await Promise.all([
      supabase.from('ponpes_settings').select('preset_sesi_waktu, wa_closing').eq('id', 'default').single(),
      supabase.from('jenis_kegiatan').select('*').eq('aktif', true).order('urutan'),
      supabase.from('kurikulum_kelas').select('id, nama, label_file').order('urutan'),
      supabase.from('kurikulum_kitab').select('id, kelas_id, nama, total_halaman, is_alquran').order('urutan'),
      supabase.from('staff').select('id, nama_singkat, role').eq('aktif', true).order('nama_singkat'),
      supabase
        .from('santri')
        .select('id, nama_lengkap, nama_panggilan, jenis_kelamin, kelas_aktif_id, wali_pamong_id')
        .eq('status', 'aktif')
        .order('nama_lengkap'),
      supabase
        .from('sesi_pengajian')
        .select(
          '*, jenis_kegiatan(id, nama, cakupan, update_pantau_makna, label_wa_prefix), kurikulum_kelas(id, label_file), kurikulum_kitab(id, nama), pengajar:staff!sesi_pengajian_pengajar_id_fkey(id, nama_singkat), absensi_sesi(santri_id, status, catatan, santri(id, nama_panggilan, nama_lengkap, jenis_kelamin))'
        )
        .order('tanggal', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(150)
    ]);

  const presetSesi = (settingsRes.data?.preset_sesi_waktu || []) as PresetSesiWaktu[];
  const waClosing = settingsRes.data?.wa_closing || 'الحمدلله جزاكم الله خيرا 🙏';

  return (
    <AppShell staff={staff}>
      <div className="mb-5">
        <h1 className="page-title">Absensi Pengajian &amp; Laporan WA</h1>
        <p className="page-subtitle">
          Satu kali input otomatis membuat teks laporan WhatsApp, mengarsir Pantau Makna, mencatat tanggungan nambal, dan merekap absensi rapot.
        </p>
      </div>
      <AbsensiClient
        currentStaffId={staff.id}
        currentStaffRole={staff.role}
        initialTab={params.tab === 'riwayat' ? 'riwayat' : 'input'}
        todayStr={getTodayJakarta()}
        presetSesi={presetSesi}
        waClosing={waClosing}
        jenisList={(jenisRes.data || []) as JenisKegiatan[]}
        kelasList={kelasRes.data || []}
        kitabList={kitabRes.data || []}
        staffList={(staffRes.data || []) as Array<{ id: string; nama_singkat: string; role: StaffRole }>}
        santriList={(santriRes.data || []) as Array<{ id: string; nama_lengkap: string; nama_panggilan: string; jenis_kelamin: 'L' | 'P'; kelas_aktif_id: string; wali_pamong_id: string | null }>}
        initialHistory={(historyRes.data || []) as unknown as AbsensiSesiHistoryItem[]}
      />
    </AppShell>
  );
}

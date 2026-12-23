import { redirect } from 'next/navigation';
import { getCurrentStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { AppShell } from '@/components/AppShell';
import { PendingApproval } from '@/components/PendingApproval';
import { NambalClient, type NambalRow } from '@/components/NambalClient';

export const dynamic = 'force-dynamic';

export default async function NambalPage() {
  const { user, staff } = await getCurrentStaff();
  if (!user) redirect('/login');
  if (!staff) return <PendingApproval email={user.email || '(email tidak tersedia)'} />;

  const supabase = await createClient();
  const [nambalRes, kelasRes, staffRes] = await Promise.all([
    supabase
      .from('tanggungan_nambal')
      .select(
        'id, santri_id, kitab_id, halaman_expr, alasan_absen, status, diselesaikan_at, santri(id, nama_lengkap, nama_panggilan, kelas_aktif_id, wali_pamong_id), kurikulum_kitab(id, nama), sesi_pengajian(id, tanggal, sesi_waktu)'
      )
      .order('created_at', { ascending: false })
      .limit(300),
    supabase.from('kurikulum_kelas').select('id, label_file').order('urutan'),
    supabase.from('staff').select('id, nama_singkat').eq('aktif', true).order('nama_singkat')
  ]);

  return (
    <AppShell staff={staff}>
      <div className="mb-5">
        <h1 className="page-title">Tanggungan Nambal Santri</h1>
        <p className="page-subtitle">
          Tandai halaman yang sudah disetorkan agar lembar Pantau Makna santri otomatis terarsir.
        </p>
      </div>
      <NambalClient
        currentStaffId={staff.id}
        currentStaffRole={staff.role}
        initialRows={(nambalRes.data || []) as unknown as NambalRow[]}
        kelasList={kelasRes.data || []}
        staffList={staffRes.data || []}
      />
    </AppShell>
  );
}

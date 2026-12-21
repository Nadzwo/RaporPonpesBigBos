import { redirect } from 'next/navigation';
import { getCurrentStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { AppShell } from '@/components/AppShell';
import { PendingApproval } from '@/components/PendingApproval';
import { PengaturanClient } from '@/components/PengaturanClient';
import type { JenisKegiatan, KurikulumKitab, PonpesSettings, StaffMember } from '@/types/db';

export const dynamic = 'force-dynamic';

export default async function PengaturanPage() {
  const { user, staff } = await getCurrentStaff();
  if (!user) redirect('/login');
  if (!staff) return <PendingApproval email={user.email || '(email tidak tersedia)'} />;

  const supabase = await createClient();
  const [settingsRes, staffRes, jenisRes, kitabRes, kelasRes] = await Promise.all([
    supabase.from('ponpes_settings').select('*').eq('id', 'default').single(),
    supabase.from('staff').select('*').order('nama_singkat'),
    supabase.from('jenis_kegiatan').select('*').order('urutan'),
    supabase.from('kurikulum_kitab').select('*').order('urutan'),
    supabase.from('kurikulum_kelas').select('id, label_file').order('urutan')
  ]);

  return (
    <AppShell staff={staff}>
      <div className="mb-5">
        <h1 className="page-title">Pengaturan</h1>
        <p className="page-subtitle">
          Atur tanda tangan digital Anda{staff.role === 'admin' ? ', whitelist email Google tim, identitas pondok, jadwal sesi, dan kurikulum.' : '.'}
        </p>
      </div>
      <PengaturanClient
        currentStaff={staff}
        settings={settingsRes.data as PonpesSettings}
        staffList={(staffRes.data || []) as StaffMember[]}
        jenisList={(jenisRes.data || []) as JenisKegiatan[]}
        kitabList={(kitabRes.data || []) as KurikulumKitab[]}
        kelasList={kelasRes.data || []}
      />
    </AppShell>
  );
}

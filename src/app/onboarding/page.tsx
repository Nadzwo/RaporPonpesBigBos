import { redirect } from 'next/navigation';
import { getCurrentStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { AppShell } from '@/components/AppShell';
import { PendingApproval } from '@/components/PendingApproval';
import {
  OnboardingClient,
  type LegacyWaliOption,
  type OnboardingSantriItem
} from '@/components/OnboardingClient';

export const dynamic = 'force-dynamic';

export default async function OnboardingPage() {
  const { user, staff } = await getCurrentStaff();
  if (!user) redirect('/login?next=%2Fonboarding');
  if (!staff) return <PendingApproval email={user.email || '(email tidak tersedia)'} />;

  const supabase = await createClient();
  const [kelasRes, santriRes, staffRes] = await Promise.all([
    supabase.from('kurikulum_kelas').select('id, label_file, urutan').order('urutan'),
    supabase
      .from('santri')
      .select('id, nama_lengkap, nama_panggilan, jenis_kelamin, kelas_aktif_id, wali_pamong_id, biodata')
      .eq('status', 'aktif')
      .order('nama_lengkap'),
    supabase
      .from('staff')
      .select('id, nama_singkat, nama_lengkap, role, email, auth_user_id, aktif')
      .eq('aktif', true)
      .order('nama_singkat')
  ]);

  const kelasRows = kelasRes.data || [];
  const kelasMap = new Map(kelasRows.map((k) => [k.id, k.label_file]));
  const staffRows = staffRes.data || [];
  const staffNameMap = new Map(staffRows.map((st) => [st.id, st.nama_singkat]));

  const santriItems: OnboardingSantriItem[] = (santriRes.data || []).map((s) => {
    const bio = (s.biodata || {}) as Record<string, string | undefined>;
    return {
      id: s.id,
      nama_lengkap: s.nama_lengkap,
      nama_panggilan: s.nama_panggilan,
      jenis_kelamin: s.jenis_kelamin,
      kelas_aktif_id: s.kelas_aktif_id,
      kelas_label: kelasMap.get(s.kelas_aktif_id) || s.kelas_aktif_id,
      kelas_sekolah: bio.kelasSekolah ? String(bio.kelasSekolah) : '',
      wali_pamong_id: s.wali_pamong_id,
      wali_nama: s.wali_pamong_id ? staffNameMap.get(s.wali_pamong_id) || '' : ''
    };
  });

  const legacyUnlinkedWali: LegacyWaliOption[] = staffRows
    .filter((st) => st.role === 'wali_pamong' && !st.email && !st.auth_user_id && st.id !== staff.id)
    .map((st) => ({
      id: st.id,
      nama_singkat: st.nama_singkat,
      nama_lengkap: st.nama_lengkap,
      santri_count: santriItems.filter((s) => s.wali_pamong_id === st.id).length
    }));

  return (
    <AppShell staff={staff}>
      <OnboardingClient
        staff={staff}
        kelasList={kelasRows}
        santriList={santriItems}
        legacyUnlinkedWali={legacyUnlinkedWali}
      />
    </AppShell>
  );
}

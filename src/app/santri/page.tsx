import { redirect } from 'next/navigation';
import { getCurrentStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { AppShell } from '@/components/AppShell';
import { PendingApproval } from '@/components/PendingApproval';
import { SantriListClient, type SantriListItem } from '@/components/SantriListClient';
import { computeEffectivePages } from '@/lib/range-parser';

export const dynamic = 'force-dynamic';

export default async function SantriPage({
  searchParams
}: {
  searchParams: Promise<{ kelas?: string; wali?: string }>;
}) {
  const { user, staff } = await getCurrentStaff();
  if (!user) redirect('/login');
  if (!staff) return <PendingApproval email={user.email || '(email tidak tersedia)'} />;

  const params = await searchParams;
  const supabase = await createClient();

  const [santriRes, kelasRes, staffRes, maknaRes, nambalRes, quranKitabRes] = await Promise.all([
    supabase.from('santri').select('*').order('nama_lengkap'),
    supabase.from('kurikulum_kelas').select('id, label_file').order('urutan'),
    supabase.from('staff').select('id, nama_singkat').eq('aktif', true).order('nama_singkat'),
    supabase.from('santri_pantau_makna').select('santri_id, manual_expr, exclude_expr').eq('kitab_id', 'alquran'),
    supabase.from('tanggungan_nambal').select('santri_id').eq('status', 'belum'),
    supabase.from('kurikulum_kitab').select('total_halaman').eq('id', 'alquran').single()
  ]);

  const kelasMap = new Map((kelasRes.data || []).map((k) => [k.id, k.label_file]));
  const staffMap = new Map((staffRes.data || []).map((st) => [st.id, st.nama_singkat]));
  const quranTotal = quranKitabRes.data?.total_halaman || 606;
  const maknaMap = new Map((maknaRes.data || []).map((m) => [m.santri_id, m]));
  const nambalCounts = new Map<string, number>();
  for (const n of nambalRes.data || []) {
    nambalCounts.set(n.santri_id, (nambalCounts.get(n.santri_id) || 0) + 1);
  }

  const items: SantriListItem[] = (santriRes.data || []).map((s) => {
    const mk = maknaMap.get(s.id);
    const eff = computeEffectivePages({
      maxPages: quranTotal,
      manualExpr: mk?.manual_expr || '',
      excludeExpr: mk?.exclude_expr || ''
    });
    return {
      id: s.id,
      nis: s.nis || '',
      nama_lengkap: s.nama_lengkap,
      nama_panggilan: s.nama_panggilan,
      jenis_kelamin: s.jenis_kelamin,
      kelas_aktif_id: s.kelas_aktif_id,
      wali_pamong_id: s.wali_pamong_id,
      tanggal_masuk: s.tanggal_masuk || '',
      status: s.status,
      pending_nambal: nambalCounts.get(s.id) || 0,
      alquran_percent: eff.percent,
      wali_nama: s.wali_pamong_id ? staffMap.get(s.wali_pamong_id) || '' : '',
      kelas_label: kelasMap.get(s.kelas_aktif_id) || s.kelas_aktif_id
    };
  });

  return (
    <AppShell staff={staff}>
      <div className="mb-5">
        <h1 className="page-title">Master Santri &amp; Rapot PDF</h1>
        <p className="page-subtitle">
          Kelola biodata, import daftar santri massal dari Excel/CSV, atau unduh rapot PDF secara satuan maupun batch ZIP.
        </p>
      </div>
      <SantriListClient
        currentStaffId={staff.id}
        currentStaffRole={staff.role}
        initialSantri={items}
        kelasList={kelasRes.data || []}
        waliList={staffRes.data || []}
        initialKelasFilter={params.kelas || ''}
        initialWaliFilter={params.wali || ''}
      />
    </AppShell>
  );
}

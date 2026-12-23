import { notFound, redirect } from 'next/navigation';
import { getCurrentStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { AppShell } from '@/components/AppShell';
import { PendingApproval } from '@/components/PendingApproval';
import { aggregateSantriRapot } from '@/lib/rapot-aggregator';
import {
  SantriDetailClient,
  type DetailTab,
  type SantriNambalItem
} from '@/components/SantriDetailClient';

export const dynamic = 'force-dynamic';

const VALID_TABS: Set<string> = new Set(['nilai', 'makna', 'nambal', 'biodata']);

export default async function SantriDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ tab?: string }>;
}) {
  const { user, staff } = await getCurrentStaff();
  if (!user) redirect('/login');
  if (!staff) return <PendingApproval email={user.email || '(email tidak tersedia)'} />;

  const { id } = await params;
  const sp = searchParams ? await searchParams : {};
  const initialTab: DetailTab =
    sp.tab && VALID_TABS.has(sp.tab) ? (sp.tab as DetailTab) : 'nilai';

  const supabase = await createClient();

  const [aggregated, rawSantriRes, staffRes, absManRes, nambalRes] = await Promise.all([
    aggregateSantriRapot(id),
    supabase.from('santri').select('*').eq('id', id).single(),
    supabase.from('staff').select('id, nama_singkat').eq('aktif', true).order('nama_singkat'),
    supabase.from('absensi_bulanan_manual').select('*').eq('santri_id', id),
    supabase
      .from('tanggungan_nambal')
      .select('id, kitab_id, halaman_expr, alasan_absen, status, kurikulum_kitab(nama), sesi_pengajian(tanggal, sesi_waktu)')
      .eq('santri_id', id)
      .order('created_at', { ascending: false })
  ]);

  if (!aggregated || rawSantriRes.error || !rawSantriRes.data) {
    notFound();
  }

  const manualAbsensiMap: Record<string, { alfa: number; izin: number; sakit: number; sambang: number }> = {};
  for (const row of absManRes.data || []) {
    manualAbsensiMap[`${row.kelas_id}::${String(row.bulan).toUpperCase()}`] = {
      alfa: row.alfa || 0,
      izin: row.izin || 0,
      sakit: row.sakit || 0,
      sambang: row.sambang || 0
    };
  }

  return (
    <AppShell staff={staff}>
      <SantriDetailClient
        currentStaffRole={staff.role}
        initialTab={initialTab}
        data={aggregated}
        waliList={staffRes.data || []}
        rawSantriMeta={rawSantriRes.data}
        manualAbsensiMap={manualAbsensiMap}
        nambalItems={(nambalRes.data || []) as unknown as SantriNambalItem[]}
      />
    </AppShell>
  );
}

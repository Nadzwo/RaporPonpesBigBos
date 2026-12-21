import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStaff } from '@/lib/auth';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff) {
    return NextResponse.json({ error: 'Belum login atau akun tidak aktif.' }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const skip = Boolean(body.skip);
  const namaSingkat = body.nama_singkat ? String(body.nama_singkat).trim() : null;
  const namaLengkap = body.nama_lengkap ? String(body.nama_lengkap).trim() : null;
  const rawLegacyId = body.legacy_staff_id ? String(body.legacy_staff_id).trim() : '';
  const legacyStaffId = rawLegacyId && UUID_RE.test(rawLegacyId) ? rawLegacyId : null;

  let santriIds: string[] | null = null;
  if (Array.isArray(body.santri_ids)) {
    santriIds = body.santri_ids
      .map((v) => String(v || '').trim())
      .filter((v) => UUID_RE.test(v));
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('complete_wali_onboarding', {
    p_nama_singkat: namaSingkat,
    p_nama_lengkap: namaLengkap,
    p_legacy_staff_id: legacyStaffId,
    p_santri_ids: santriIds,
    p_skip: skip
  });

  if (error) {
    console.error('POST /api/onboarding error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ data });
}

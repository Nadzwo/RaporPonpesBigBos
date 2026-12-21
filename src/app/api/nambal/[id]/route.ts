import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStaff } from '@/lib/auth';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { staff } = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });

  const { id } = await context.params;
  const body = await request.json();
  const nextStatus = body.status === 'selesai' ? 'selesai' : 'belum';

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('tanggungan_nambal')
    .update({
      status: nextStatus,
      diselesaikan_at: nextStatus === 'selesai' ? new Date().toISOString() : null,
      diselesaikan_by: nextStatus === 'selesai' ? staff.id : null
    })
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    console.error('PATCH /api/nambal/[id] error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ data });
}

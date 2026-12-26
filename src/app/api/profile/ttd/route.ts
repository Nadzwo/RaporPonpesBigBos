import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStaff } from '@/lib/auth';

export async function PUT(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });

  const body = await request.json();
  const ttdDataUrl = String(body.ttd_data_url || '');
  const noWa = body.no_wa !== undefined ? String(body.no_wa || '').trim() : staff.no_wa;

  if (
    ttdDataUrl &&
    !ttdDataUrl.startsWith('data:image/png;base64,') &&
    !ttdDataUrl.startsWith('data:image/jpeg;base64,') &&
    !ttdDataUrl.startsWith('data:image/webp;base64,')
  ) {
    return NextResponse.json({ error: 'Format tanda tangan tidak valid. Gunakan PNG, JPG, atau WebP.' }, { status: 400 });
  }
  if (ttdDataUrl.length > 500000) {
    return NextResponse.json({ error: 'Ukuran gambar tanda tangan terlalu besar.' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('staff')
    .update({ ttd_data_url: ttdDataUrl, no_wa: noWa })
    .eq('id', staff.id)
    .select('*')
    .single();

  if (error) {
    console.error('PUT /api/profile/ttd error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ data });
}

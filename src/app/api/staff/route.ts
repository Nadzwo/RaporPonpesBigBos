import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStaff } from '@/lib/auth';

export async function POST(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff || staff.role !== 'admin') {
    return NextResponse.json({ error: 'Hanya Admin yang dapat menambah tim.' }, { status: 403 });
  }

  const body = await request.json();
  const namaSingkat = String(body.nama_singkat || '').trim();
  const namaLengkap = String(body.nama_lengkap || '').trim() || namaSingkat;
  const email = body.email ? String(body.email).trim().toLowerCase() : null;
  const role = ['admin', 'wali_pamong', 'guru'].includes(body.role) ? body.role : 'guru';
  const noWa = String(body.no_wa || '').trim();

  if (!namaSingkat) {
    return NextResponse.json({ error: 'Nama singkat wajib diisi.' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('staff')
    .insert({
      nama_singkat: namaSingkat,
      nama_lengkap: namaLengkap,
      email,
      role,
      no_wa: noWa,
      aktif: true
    })
    .select('*')
    .single();

  if (error) {
    console.error('POST /api/staff error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ data }, { status: 201 });
}

export async function PUT(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff || staff.role !== 'admin') {
    return NextResponse.json({ error: 'Hanya Admin yang dapat mengubah data tim.' }, { status: 403 });
  }

  const body = await request.json();
  const id = String(body.id || '').trim();
  if (!id) return NextResponse.json({ error: 'ID staff wajib diisi.' }, { status: 400 });

  const patch: Record<string, unknown> = {};
  if (body.nama_singkat !== undefined) patch.nama_singkat = String(body.nama_singkat).trim();
  if (body.nama_lengkap !== undefined) patch.nama_lengkap = String(body.nama_lengkap).trim();
  if (body.email !== undefined) patch.email = body.email ? String(body.email).trim().toLowerCase() : null;
  if (body.role !== undefined && ['admin', 'wali_pamong', 'guru'].includes(body.role)) patch.role = body.role;
  if (body.no_wa !== undefined) patch.no_wa = String(body.no_wa || '').trim();
  if (body.aktif !== undefined) patch.aktif = Boolean(body.aktif);

  const supabase = await createClient();
  const { data, error } = await supabase.from('staff').update(patch).eq('id', id).select('*').single();
  if (error) {
    console.error('PUT /api/staff error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff || staff.role !== 'admin') {
    return NextResponse.json({ error: 'Hanya Admin yang dapat menghapus akun tim.' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  let id = String(searchParams.get('id') || '').trim();
  if (!id) {
    try {
      const body = await request.json();
      id = String(body.id || '').trim();
    } catch {
      id = '';
    }
  }

  if (!id) {
    return NextResponse.json({ error: 'ID staff wajib diisi.' }, { status: 400 });
  }
  if (id === staff.id) {
    return NextResponse.json({ error: 'Anda tidak dapat menghapus akun Admin Anda sendiri.' }, { status: 400 });
  }

  const supabase = await createClient();
  const { error } = await supabase.from('staff').delete().eq('id', id);
  if (error) {
    console.error('DELETE /api/staff error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

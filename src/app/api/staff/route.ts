import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStaff } from '@/lib/auth';

const VALID_ROLES = ['admin', 'wali_pamong', 'guru'] as const;

function isValidTtdDataUrl(value: string): boolean {
  return (
    value === '' ||
    value.startsWith('data:image/png;base64,') ||
    value.startsWith('data:image/jpeg;base64,') ||
    value.startsWith('data:image/webp;base64,')
  );
}

export async function POST(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff || staff.role !== 'admin') {
    return NextResponse.json({ error: 'Hanya Admin yang dapat menambah tim.' }, { status: 403 });
  }

  const body = await request.json();
  const namaSingkat = String(body.nama_singkat || '').trim();
  const namaLengkap = String(body.nama_lengkap || '').trim() || namaSingkat;
  const email = body.email ? String(body.email).trim().toLowerCase() : null;
  const role = VALID_ROLES.includes(body.role) ? body.role : 'guru';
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
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'Nama singkat atau email Google sudah digunakan oleh anggota tim lain.' },
        { status: 409 }
      );
    }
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

  if (body.nama_singkat !== undefined) {
    const namaSingkat = String(body.nama_singkat || '').trim();
    if (!namaSingkat) {
      return NextResponse.json({ error: 'Nama singkat wajib diisi.' }, { status: 400 });
    }
    patch.nama_singkat = namaSingkat;
  }

  if (body.nama_lengkap !== undefined) {
    const namaLengkap = String(body.nama_lengkap || '').trim();
    const fallback = typeof patch.nama_singkat === 'string' ? patch.nama_singkat : '';
    const resolvedNamaLengkap = namaLengkap || fallback;
    if (!resolvedNamaLengkap) {
      return NextResponse.json({ error: 'Nama lengkap wajib diisi.' }, { status: 400 });
    }
    patch.nama_lengkap = resolvedNamaLengkap;
  }

  if (body.email !== undefined) {
    patch.email = body.email ? String(body.email).trim().toLowerCase() : null;
  }

  if (body.role !== undefined) {
    if (!VALID_ROLES.includes(body.role)) {
      return NextResponse.json({ error: 'Peran anggota tim tidak valid.' }, { status: 400 });
    }
    if (id === staff.id && body.role !== 'admin') {
      return NextResponse.json(
        { error: 'Anda tidak dapat menurunkan peran akun Admin Anda sendiri.' },
        { status: 400 }
      );
    }
    patch.role = body.role;
  }

  if (body.no_wa !== undefined) {
    patch.no_wa = String(body.no_wa || '').trim();
  }

  if (body.aktif !== undefined) {
    const nextAktif = Boolean(body.aktif);
    if (id === staff.id && !nextAktif) {
      return NextResponse.json(
        { error: 'Anda tidak dapat menonaktifkan akun Admin Anda sendiri.' },
        { status: 400 }
      );
    }
    patch.aktif = nextAktif;
  }

  if (body.ttd_data_url !== undefined) {
    const ttdDataUrl = String(body.ttd_data_url || '');
    if (!isValidTtdDataUrl(ttdDataUrl)) {
      return NextResponse.json(
        { error: 'Format tanda tangan tidak valid. Gunakan PNG, JPG, atau WebP.' },
        { status: 400 }
      );
    }
    if (ttdDataUrl.length > 500000) {
      return NextResponse.json(
        { error: 'Ukuran gambar tanda tangan terlalu besar (maksimal sekitar 350 KB).' },
        { status: 400 }
      );
    }
    patch.ttd_data_url = ttdDataUrl;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'Tidak ada data yang diubah.' }, { status: 400 });
  }

  patch.updated_at = new Date().toISOString();

  const supabase = await createClient();
  const { data, error } = await supabase.from('staff').update(patch).eq('id', id).select('*').single();
  if (error) {
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'Nama singkat atau email Google sudah digunakan oleh anggota tim lain.' },
        { status: 409 }
      );
    }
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

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStaff } from '@/lib/auth';

export async function GET() {
  const { staff } = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('santri')
    .select('*, wali:staff!santri_wali_pamong_id_fkey(id, nama_singkat, nama_lengkap), kelas:kurikulum_kelas!santri_kelas_aktif_id_fkey(id, nama, label_file)')
    .order('nama_lengkap');

  if (error) {
    console.error('GET /api/santri error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ data: data || [] });
}

export async function POST(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff || staff.role !== 'admin') {
    return NextResponse.json({ error: 'Hanya Admin yang dapat menambah santri.' }, { status: 403 });
  }

  const body = await request.json();
  const namaLengkap = String(body.nama_lengkap || '').trim();
  if (!namaLengkap) {
    return NextResponse.json({ error: 'Nama lengkap santri wajib diisi.' }, { status: 400 });
  }
  const namaPanggilan =
    String(body.nama_panggilan || '').trim() ||
    namaLengkap.split(/\s+/)[0] ||
    'Santri';
  const jenisKelamin = String(body.jenis_kelamin || 'L').toUpperCase() === 'P' ? 'P' : 'L';
  const kelasAktifId = String(body.kelas_aktif_id || 'bacaan');
  const waliPamongId = body.wali_pamong_id || null;
  const tanggalMasuk = String(body.tanggal_masuk || '').trim();

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('santri')
    .insert({
      nis: String(body.nis || '').trim(),
      nama_lengkap: namaLengkap,
      nama_panggilan: namaPanggilan,
      jenis_kelamin: jenisKelamin,
      kelas_aktif_id: kelasAktifId,
      wali_pamong_id: waliPamongId,
      tanggal_masuk: tanggalMasuk,
      status: body.status || 'aktif',
      biodata: {
        ...(body.biodata || {}),
        jenisKelamin: jenisKelamin === 'P' ? 'Perempuan' : 'Laki-laki',
        tanggalMasuk
      },
      catatan_khusus: String(body.catatan_khusus || '').trim()
    })
    .select('*')
    .single();

  if (error || !data) {
    console.error('POST /api/santri error:', error?.message);
    return NextResponse.json({ error: error?.message || 'Gagal menambah santri.' }, { status: 500 });
  }

  await supabase.from('santri_kelas_riwayat').upsert(
    {
      santri_id: data.id,
      kelas_id: kelasAktifId,
      aktif: true,
      tgl_masuk: tanggalMasuk,
      wali_pamong_id: waliPamongId,
      catatan_wali: ''
    },
    { onConflict: 'santri_id,kelas_id' }
  );

  return NextResponse.json({ data }, { status: 201 });
}

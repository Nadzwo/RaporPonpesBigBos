import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStaff } from '@/lib/auth';

export async function POST(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff || staff.role !== 'admin') {
    return NextResponse.json({ error: 'Hanya Admin yang dapat mengubah kurikulum/kegiatan.' }, { status: 403 });
  }

  const body = await request.json();
  const supabase = await createClient();

  if (body.entity === 'jenis_kegiatan') {
    const nama = String(body.nama || '').trim();
    if (!nama) return NextResponse.json({ error: 'Nama kegiatan wajib diisi.' }, { status: 400 });
    const kode =
      String(body.kode || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') ||
      nama.toLowerCase().replace(/[^a-z0-9]+/g, '_');

    const { data, error } = await supabase
      .from('jenis_kegiatan')
      .insert({
        kode,
        nama,
        cakupan: body.cakupan === 'gabungan' ? 'gabungan' : 'per_kelas',
        update_pantau_makna: Boolean(body.update_pantau_makna),
        hitung_absensi_rapot: body.hitung_absensi_rapot !== false,
        label_wa_prefix: String(body.label_wa_prefix || `Laporan ${nama}`).trim(),
        urutan: Number.parseInt(String(body.urutan || 10), 10) || 10,
        aktif: true
      })
      .select('*')
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ data }, { status: 201 });
  }

  if (body.entity === 'kitab') {
    const nama = String(body.nama || '').trim();
    const totalHalaman = Number.parseInt(String(body.total_halaman || 0), 10);
    if (!nama || totalHalaman <= 0) {
      return NextResponse.json({ error: 'Nama kitab dan total halaman (>0) wajib diisi.' }, { status: 400 });
    }
    const id =
      String(body.id || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') ||
      `kitab_${nama.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    const { data, error } = await supabase
      .from('kurikulum_kitab')
      .insert({
        id,
        kelas_id: body.kelas_id || null,
        nama,
        judul_lembar: String(body.judul_lembar || `MAKNA ${nama.toUpperCase()}`).trim(),
        total_halaman: totalHalaman,
        is_alquran: false,
        urutan: Number.parseInt(String(body.urutan || 50), 10) || 50
      })
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') {
        return NextResponse.json({ error: 'Kitab dengan nama tersebut sudah terdaftar.' }, { status: 409 });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ data }, { status: 201 });
  }

  return NextResponse.json({ error: 'Entity tidak dikenali.' }, { status: 400 });
}

export async function PUT(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff || staff.role !== 'admin') {
    return NextResponse.json({ error: 'Hanya Admin yang dapat mengubah kurikulum/kegiatan.' }, { status: 403 });
  }

  const body = await request.json();
  const supabase = await createClient();

  if (body.entity === 'jenis_kegiatan') {
    const { data, error } = await supabase
      .from('jenis_kegiatan')
      .update({
        nama: String(body.nama || '').trim(),
        cakupan: body.cakupan === 'gabungan' ? 'gabungan' : 'per_kelas',
        update_pantau_makna: Boolean(body.update_pantau_makna),
        hitung_absensi_rapot: Boolean(body.hitung_absensi_rapot),
        label_wa_prefix: String(body.label_wa_prefix || 'Laporan').trim(),
        aktif: body.aktif !== false
      })
      .eq('id', body.id)
      .select('*')
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ data });
  }

  if (body.entity === 'kitab') {
    const nama = String(body.nama || '').trim();
    const totalHalaman = Number.parseInt(String(body.total_halaman || 0), 10);
    if (!body.id || !nama || totalHalaman <= 0) {
      return NextResponse.json({ error: 'ID kitab, nama kitab, dan total halaman (>0) wajib diisi.' }, { status: 400 });
    }
    const judulLembar = String(body.judul_lembar || '').trim() || `MAKNA ${nama.toUpperCase()}`;
    const { data, error } = await supabase
      .from('kurikulum_kitab')
      .update({
        nama,
        judul_lembar: judulLembar,
        kelas_id: body.kelas_id || null,
        total_halaman: totalHalaman
      })
      .eq('id', body.id)
      .select('*')
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ data });
  }

  return NextResponse.json({ error: 'Entity tidak dikenali.' }, { status: 400 });
}

export async function DELETE(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff || staff.role !== 'admin') {
    return NextResponse.json({ error: 'Hanya Admin yang dapat mengubah kurikulum/kegiatan.' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const entity = searchParams.get('entity');
  const id = String(searchParams.get('id') || '').trim();

  if (entity === 'kitab') {
    if (!id) {
      return NextResponse.json({ error: 'ID kitab wajib diisi.' }, { status: 400 });
    }
    const supabase = await createClient();
    const { data: existing, error: fetchErr } = await supabase
      .from('kurikulum_kitab')
      .select('id, is_alquran, nama')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json({ error: 'Kitab tidak ditemukan.' }, { status: 404 });
    }
    if (existing.is_alquran || existing.id === 'alquran') {
      return NextResponse.json({ error: "Kitab Al-Qur'an utama tidak dapat dihapus." }, { status: 400 });
    }

    const { error: delErr } = await supabase
      .from('kurikulum_kitab')
      .delete()
      .eq('id', id);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, id });
  }

  return NextResponse.json({ error: 'Entity tidak dikenali.' }, { status: 400 });
}

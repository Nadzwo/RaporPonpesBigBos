import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStaff } from '@/lib/auth';
import type { AbsenStatus } from '@/types/db';

const VALID_STATUS: Set<string> = new Set(['hadir', 'alfa', 'pulang', 'sakit', 'izin']);

export async function GET(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });

  const { searchParams } = new URL(request.url);
  const kelasId = searchParams.get('kelasId');
  const month = searchParams.get('month'); // YYYY-MM
  const hasValidMonth = Boolean(month && /^\d{4}-\d{2}$/.test(month));
  const maxLimit = hasValidMonth ? 500 : 200;
  const defaultLimit = hasValidMonth ? 500 : 50;
  const limit = Math.min(
    Number.parseInt(searchParams.get('limit') || String(defaultLimit), 10) || defaultLimit,
    maxLimit
  );

  const supabase = await createClient();
  let query = supabase
    .from('sesi_pengajian')
    .select(
      '*, jenis_kegiatan(id, kode, nama, cakupan, update_pantau_makna, hitung_absensi_rapot, label_wa_prefix), kurikulum_kelas(id, nama, label_file), kurikulum_kitab(id, nama), pengajar:staff!sesi_pengajian_pengajar_id_fkey(id, nama_singkat), absensi_sesi(id, santri_id, status, catatan, santri(id, nama_panggilan, nama_lengkap, jenis_kelamin))'
    )
    .order('tanggal', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);

  if (kelasId) query = query.eq('kelas_id', kelasId);
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split('-').map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    query = query.gte('tanggal', `${month}-01`).lte('tanggal', `${month}-${String(lastDay).padStart(2, '0')}`);
  }

  const { data, error } = await query;
  if (error) {
    console.error('GET /api/sesi error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ data: data || [] });
}

export async function POST(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });

  const body = await request.json();
  const tanggal = String(body.tanggal || '').trim();
  const sesiWaktu = String(body.sesi_waktu || '').trim();
  const jenisKegiatanId = String(body.jenis_kegiatan_id || '').trim();
  const isHariLibur = Boolean(body.is_hari_libur);
  const kelasId = body.kelas_id ? String(body.kelas_id) : null;
  const kitabId = body.kitab_id ? String(body.kitab_id) : null;
  const materiTeks = String(body.materi_teks || '').trim();
  const halamanExpr = String(body.halaman_expr || '').trim();
  const pengajarId = body.pengajar_id ? String(body.pengajar_id) : staff.id;
  const catatan = String(body.catatan || '').trim();
  const attendanceInput = Array.isArray(body.absensi) ? body.absensi : [];

  if (!tanggal || !sesiWaktu || !jenisKegiatanId) {
    return NextResponse.json({ error: 'Tanggal, sesi waktu, dan jenis kegiatan wajib diisi.' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: jenis, error: jenisErr } = await supabase
    .from('jenis_kegiatan')
    .select('*')
    .eq('id', jenisKegiatanId)
    .single();

  if (jenisErr || !jenis) {
    return NextResponse.json({ error: 'Jenis kegiatan tidak ditemukan.' }, { status: 400 });
  }

  if (jenis.cakupan === 'per_kelas' && !kelasId) {
    return NextResponse.json({ error: 'Pilih kelas untuk kegiatan per kelas.' }, { status: 400 });
  }

  const hitungAbsensiRapot =
    typeof body.hitung_absensi_rapot === 'boolean'
      ? body.hitung_absensi_rapot
      : Boolean(jenis.hitung_absensi_rapot);

  const { data: createdSesi, error: sesiErr } = await supabase
    .from('sesi_pengajian')
    .insert({
      tanggal,
      sesi_waktu: sesiWaktu,
      is_hari_libur: isHariLibur,
      jenis_kegiatan_id: jenisKegiatanId,
      kelas_id: jenis.cakupan === 'per_kelas' ? kelasId : null,
      kitab_id: jenis.update_pantau_makna ? kitabId : kitabId || null,
      materi_teks: materiTeks,
      halaman_expr: halamanExpr,
      pengajar_id: pengajarId,
      hitung_absensi_rapot: hitungAbsensiRapot,
      catatan,
      created_by: staff.id
    })
    .select('*')
    .single();

  if (sesiErr || !createdSesi) {
    console.error('POST /api/sesi insert error:', sesiErr?.message);
    return NextResponse.json({ error: sesiErr?.message || 'Gagal menyimpan sesi.' }, { status: 500 });
  }

  // Build snapshot attendance rows
  const absRows = attendanceInput
    .filter((row: { santri_id?: string }) => Boolean(row?.santri_id))
    .map((row: { santri_id: string; status?: string; catatan?: string }) => ({
      sesi_id: createdSesi.id,
      santri_id: row.santri_id,
      status: (VALID_STATUS.has(String(row.status)) ? String(row.status) : 'hadir') as AbsenStatus,
      catatan: String(row.catatan || '').trim()
    }));

  if (absRows.length > 0) {
    const { error: absErr } = await supabase.from('absensi_sesi').insert(absRows);
    if (absErr) {
      console.error('POST /api/sesi absensi insert error:', absErr.message);
      await supabase.from('sesi_pengajian').delete().eq('id', createdSesi.id);
      return NextResponse.json({ error: `Gagal menyimpan absensi: ${absErr.message}` }, { status: 500 });
    }
  }

  // Auto-create tanggungan_nambal rows when activity updates Pantau Makna
  if (jenis.update_pantau_makna && kitabId && halamanExpr) {
    const nambalRows = absRows
      .filter((r: { status: AbsenStatus }) => r.status !== 'hadir')
      .map((r: { santri_id: string; status: AbsenStatus }) => ({
        santri_id: r.santri_id,
        sesi_id: createdSesi.id,
        kitab_id: kitabId,
        halaman_expr: halamanExpr,
        alasan_absen: r.status as Exclude<AbsenStatus, 'hadir'>,
        status: 'belum'
      }));

    if (nambalRows.length > 0) {
      const { error: nambalErr } = await supabase.from('tanggungan_nambal').insert(nambalRows);
      if (nambalErr) {
        console.error('POST /api/sesi nambal insert error:', nambalErr.message);
      }
    }
  }

  return NextResponse.json({ data: createdSesi }, { status: 201 });
}

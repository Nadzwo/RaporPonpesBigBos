import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStaff } from '@/lib/auth';
import type { AbsenStatus } from '@/types/db';

const VALID_STATUS: Set<string> = new Set(['hadir', 'alfa', 'pulang', 'sakit', 'izin']);

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { staff } = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });

  const { id } = await context.params;
  const body = await request.json();
  const supabase = await createClient();

  const { data: existing, error: exErr } = await supabase
    .from('sesi_pengajian')
    .select('*, jenis_kegiatan(update_pantau_makna, cakupan)')
    .eq('id', id)
    .single();

  if (exErr || !existing) {
    return NextResponse.json({ error: 'Sesi tidak ditemukan.' }, { status: 404 });
  }

  const jenisId = body.jenis_kegiatan_id ? String(body.jenis_kegiatan_id) : existing.jenis_kegiatan_id;
  const { data: jenis } = await supabase
    .from('jenis_kegiatan')
    .select('update_pantau_makna, cakupan')
    .eq('id', jenisId)
    .single();

  const kitabId = body.kitab_id !== undefined ? (body.kitab_id ? String(body.kitab_id) : null) : existing.kitab_id;
  const halamanExpr = body.halaman_expr !== undefined ? String(body.halaman_expr || '').trim() : existing.halaman_expr;

  const { data: updated, error: upErr } = await supabase
    .from('sesi_pengajian')
    .update({
      tanggal: body.tanggal || existing.tanggal,
      sesi_waktu: body.sesi_waktu || existing.sesi_waktu,
      is_hari_libur: body.is_hari_libur !== undefined ? Boolean(body.is_hari_libur) : existing.is_hari_libur,
      jenis_kegiatan_id: jenisId,
      kelas_id: jenis?.cakupan === 'per_kelas' ? (body.kelas_id ?? existing.kelas_id) : null,
      kitab_id: kitabId,
      materi_teks: body.materi_teks !== undefined ? String(body.materi_teks || '').trim() : existing.materi_teks,
      halaman_expr: halamanExpr,
      pengajar_id: body.pengajar_id !== undefined ? body.pengajar_id || null : existing.pengajar_id,
      hitung_absensi_rapot:
        body.hitung_absensi_rapot !== undefined ? Boolean(body.hitung_absensi_rapot) : existing.hitung_absensi_rapot,
      catatan: body.catatan !== undefined ? String(body.catatan || '').trim() : existing.catatan
    })
    .eq('id', id)
    .select('*')
    .single();

  if (upErr) {
    console.error('PUT /api/sesi/[id] error:', upErr.message);
    return NextResponse.json({ error: upErr.message }, { status: 500 });
  }

  let absList: Array<{ santri_id: string; status: AbsenStatus; catatan: string }> = [];
  if (Array.isArray(body.absensi)) {
    absList = body.absensi
      .filter((r: { santri_id?: string }) => Boolean(r?.santri_id))
      .map((r: { santri_id: string; status?: string; catatan?: string }) => ({
        santri_id: r.santri_id,
        status: (VALID_STATUS.has(String(r.status)) ? String(r.status) : 'hadir') as AbsenStatus,
        catatan: String(r.catatan || '').trim()
      }));

    if (absList.length > 0) {
      const { error: upAbsErr } = await supabase.from('absensi_sesi').upsert(
        absList.map((r) => ({ ...r, sesi_id: id })),
        { onConflict: 'sesi_id,santri_id' }
      );
      if (upAbsErr) {
        console.error('PUT /api/sesi/[id] absensi upsert error:', upAbsErr.message);
        return NextResponse.json({ error: upAbsErr.message }, { status: 500 });
      }
    }
  } else {
    const { data: currAbs } = await supabase.from('absensi_sesi').select('santri_id, status, catatan').eq('sesi_id', id);
    absList = (currAbs || []) as Array<{ santri_id: string; status: AbsenStatus; catatan: string }>;
  }

  // Sync tanggungan_nambal cleanly while preserving existing 'selesai' status
  const shouldHaveNambal = Boolean(jenis?.update_pantau_makna && kitabId && halamanExpr);
  const { data: existingNambal } = await supabase.from('tanggungan_nambal').select('*').eq('sesi_id', id);
  const existingMap = new Map((existingNambal || []).map((n) => [n.santri_id, n]));

  if (!shouldHaveNambal) {
    await supabase.from('tanggungan_nambal').delete().eq('sesi_id', id);
  } else {
    const absentNow = absList.filter((r) => r.status !== 'hadir');
    const absentIds = new Set(absentNow.map((r) => r.santri_id));

    for (const [santriId, oldRow] of existingMap.entries()) {
      if (!absentIds.has(santriId)) {
        await supabase.from('tanggungan_nambal').delete().eq('id', oldRow.id);
      }
    }

    const toUpsert = absentNow.map((r) => {
      const prev = existingMap.get(r.santri_id);
      return {
        santri_id: r.santri_id,
        sesi_id: id,
        kitab_id: kitabId!,
        halaman_expr: halamanExpr,
        alasan_absen: r.status as Exclude<AbsenStatus, 'hadir'>,
        status: prev?.status === 'selesai' ? 'selesai' : 'belum',
        diselesaikan_at: prev?.status === 'selesai' ? prev.diselesaikan_at : null,
        diselesaikan_by: prev?.status === 'selesai' ? prev.diselesaikan_by : null
      };
    });

    if (toUpsert.length > 0) {
      await supabase.from('tanggungan_nambal').upsert(toUpsert, { onConflict: 'santri_id,sesi_id' });
    }
  }

  return NextResponse.json({ data: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { staff } = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });

  const { id } = await context.params;
  const supabase = await createClient();
  const { error } = await supabase.from('sesi_pengajian').delete().eq('id', id);
  if (error) {
    console.error('DELETE /api/sesi/[id] error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 403 });
  }
  return NextResponse.json({ ok: true });
}

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStaff } from '@/lib/auth';
import { isAutoPantauMaknaMateri } from '@/lib/range-parser';

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { staff } = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });

  const { id } = await context.params;
  const body = await request.json();
  const supabase = await createClient();

  if (body.action === 'naik_kelas') {
    const { data: curr, error: currErr } = await supabase
      .from('santri')
      .select('id, kelas_aktif_id, wali_pamong_id')
      .eq('id', id)
      .single();
    if (currErr || !curr) {
      return NextResponse.json({ error: 'Santri tidak ditemukan.' }, { status: 404 });
    }
    const { data: kelasRows } = await supabase
      .from('kurikulum_kelas')
      .select('id, urutan')
      .order('urutan');
    const kelasOrder = (kelasRows || []).map((k) => k.id);
    const idx = kelasOrder.indexOf(curr.kelas_aktif_id);
    const nextKelas = body.target_kelas_id || (idx >= 0 ? kelasOrder[idx + 1] : undefined);
    if (!nextKelas || !kelasOrder.includes(nextKelas)) {
      return NextResponse.json({ error: 'Santri sudah di jenjang tertinggi atau kelas tujuan tidak valid.' }, { status: 400 });
    }
    const tglNaik =
      String(body.tgl_masuk || '').trim() ||
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
    const { error: upErr } = await supabase
      .from('santri')
      .update({ kelas_aktif_id: nextKelas })
      .eq('id', id);
    if (upErr) {
      return NextResponse.json({ error: upErr.message }, { status: 403 });
    }
    await supabase.from('santri_kelas_riwayat').upsert(
      {
        santri_id: id,
        kelas_id: nextKelas,
        aktif: true,
        tgl_masuk: tglNaik,
        wali_pamong_id: curr.wali_pamong_id
      },
      { onConflict: 'santri_id,kelas_id' }
    );
    return NextResponse.json({ ok: true, kelas_aktif_id: nextKelas });
  }

  // Standard profile / biodata update
  if (body.santri) {
    const s = body.santri;
    const patch: Record<string, unknown> = {};
    if (s.nama_lengkap !== undefined) patch.nama_lengkap = String(s.nama_lengkap).trim();
    if (s.nama_panggilan !== undefined) patch.nama_panggilan = String(s.nama_panggilan).trim();
    if (s.nis !== undefined) patch.nis = String(s.nis).trim();
    if (s.jenis_kelamin !== undefined) patch.jenis_kelamin = s.jenis_kelamin === 'P' ? 'P' : 'L';
    if (s.kelas_aktif_id !== undefined) patch.kelas_aktif_id = s.kelas_aktif_id;
    if (s.wali_pamong_id !== undefined) patch.wali_pamong_id = s.wali_pamong_id || null;
    if (s.tanggal_masuk !== undefined) patch.tanggal_masuk = String(s.tanggal_masuk).trim();
    if (s.status !== undefined) patch.status = s.status;
    if (s.biodata !== undefined) patch.biodata = s.biodata;
    if (s.catatan_khusus !== undefined) patch.catatan_khusus = String(s.catatan_khusus).trim();

    if (Object.keys(patch).length > 0) {
      const { error } = await supabase.from('santri').update(patch).eq('id', id);
      if (error) {
        console.error('PUT /api/santri/[id] update error:', error.message);
        return NextResponse.json({ error: error.message }, { status: 403 });
      }
    }
  }

  // Update kelas riwayat
  if (body.riwayat) {
    const r = body.riwayat;
    const { error } = await supabase.from('santri_kelas_riwayat').upsert(
      {
        santri_id: id,
        kelas_id: r.kelas_id,
        aktif: r.aktif !== false,
        tgl_masuk: String(r.tgl_masuk || '').trim(),
        wali_pamong_id: r.wali_pamong_id || null,
        catatan_wali: String(r.catatan_wali || '').trim()
      },
      { onConflict: 'santri_id,kelas_id' }
    );
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
  }

  // Upsert nilai batch (abaikan materi yang terhubung ke Pantau Makna agar tidak bisa diisi manual)
  if (Array.isArray(body.nilai) && body.nilai.length > 0) {
    const submittedIds = body.nilai
      .map((n: { materi_id?: string }) => String(n.materi_id || ''))
      .filter(Boolean);
    const { data: linkedMateri } = await supabase
      .from('kurikulum_materi')
      .select('id, kelas_id, kitab_id')
      .in('id', submittedIds)
      .not('kitab_id', 'is', null);
    const lockedIds = new Set(
      (linkedMateri || [])
        .filter((m) => isAutoPantauMaknaMateri(m.kelas_id, m.kitab_id))
        .map((m) => m.id)
    );

    const rows = body.nilai
      .filter((n: { materi_id?: string }) => !lockedIds.has(String(n.materi_id || '')))
      .map((n: { kelas_id: string; materi_id: string; nilai: string }) => ({
        santri_id: id,
        kelas_id: n.kelas_id,
        materi_id: n.materi_id,
        nilai: String(n.nilai || '').trim()
      }));
    if (rows.length > 0) {
      const { error } = await supabase.from('santri_nilai').upsert(rows, { onConflict: 'santri_id,materi_id' });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 403 });
      }
    }
  }

  // Upsert pantau makna manual/exclude
  if (body.pantau_makna) {
    const pm = body.pantau_makna;
    const { error } = await supabase.from('santri_pantau_makna').upsert(
      {
        santri_id: id,
        kitab_id: pm.kitab_id,
        manual_expr: String(pm.manual_expr || '').trim(),
        exclude_expr: String(pm.exclude_expr || '').trim()
      },
      { onConflict: 'santri_id,kitab_id' }
    );
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
  }

  // Upsert manual absensi bulanan batch
  if (Array.isArray(body.absensi_manual) && body.absensi_manual.length > 0) {
    const rows = body.absensi_manual.map(
      (a: { kelas_id: string; bulan: string; alfa: number; izin: number; sakit: number; sambang: number }) => ({
        santri_id: id,
        kelas_id: a.kelas_id,
        bulan: String(a.bulan).toUpperCase(),
        alfa: Math.max(0, Number.parseInt(String(a.alfa || 0), 10) || 0),
        izin: Math.max(0, Number.parseInt(String(a.izin || 0), 10) || 0),
        sakit: Math.max(0, Number.parseInt(String(a.sakit || 0), 10) || 0),
        sambang: Math.max(0, Number.parseInt(String(a.sambang || 0), 10) || 0)
      })
    );
    const { error } = await supabase
      .from('absensi_bulanan_manual')
      .upsert(rows, { onConflict: 'santri_id,kelas_id,bulan' });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { staff } = await getCurrentStaff();
  if (!staff || staff.role !== 'admin') {
    return NextResponse.json({ error: 'Hanya Admin yang dapat menghapus santri.' }, { status: 403 });
  }
  const { id } = await context.params;
  const supabase = await createClient();
  const { error } = await supabase.from('santri').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

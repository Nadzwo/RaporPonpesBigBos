import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStaff } from '@/lib/auth';

interface ImportRowInput {
  nama_lengkap: string;
  nama_panggilan?: string;
  jenis_kelamin?: string;
  kelas?: string;
  wali_pamong?: string;
  tanggal_masuk?: string;
  nis?: string;
}

const VALID_KELAS = new Set(['bacaan', 'pegon', 'lambatan', 'cepatan', 'hadits_besar', 'saringan']);

function normalizeKelas(raw?: string): string {
  const s = String(raw || '').trim().toLowerCase();
  if (VALID_KELAS.has(s)) return s;
  if (s.includes('saring')) return 'saringan';
  if (s.includes('hadit')) return 'hadits_besar';
  if (s.includes('cepat')) return 'cepatan';
  if (s.includes('lambat')) return 'lambatan';
  if (s.includes('pegon') || s.includes('pemula')) return 'pegon';
  return 'bacaan';
}

function normalizeGender(raw?: string): 'L' | 'P' {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'p' || s.includes('perempuan') || s.includes('wanita') || s.includes('putri') || s === 'f') {
    return 'P';
  }
  return 'L';
}

function derivePanggilan(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Santri';
  let pick = parts[0];
  if (
    ['muhammad', 'mohammad', 'moh', 'muh', 'm.', 'm', 'abdul', 'achmad', 'ahmad'].includes(
      pick.toLowerCase()
    ) &&
    parts.length > 1
  ) {
    pick = parts[1];
  }
  return pick.charAt(0).toUpperCase() + pick.slice(1).toLowerCase();
}

export async function POST(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff) {
    return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  }

  const body = await request.json();
  const rows: ImportRowInput[] = Array.isArray(body.rows) ? body.rows : [];
  if (rows.length === 0) {
    return NextResponse.json({ error: 'Tidak ada baris santri untuk diimpor.' }, { status: 400 });
  }

  const supabase = await createClient();
  const [staffRes, existingRes] = await Promise.all([
    supabase.from('staff').select('id, nama_singkat, nama_lengkap'),
    supabase.from('santri').select('id, nama_lengkap, nis')
  ]);

  const staffList = staffRes.data || [];
  const existingByName = new Map(
    (existingRes.data || []).map((s) => [s.nama_lengkap.trim().toUpperCase(), s.id])
  );

  function matchWali(raw?: string): string | null {
    const q = String(raw || '').trim().toLowerCase();
    if (!q) return null;
    const exact = staffList.find(
      (st) => st.nama_singkat.toLowerCase() === q || st.nama_lengkap.toLowerCase() === q
    );
    if (exact) return exact.id;
    const partial = staffList.find(
      (st) => q.includes(st.nama_singkat.toLowerCase()) || st.nama_lengkap.toLowerCase().includes(q)
    );
    return partial ? partial.id : null;
  }

  let inserted = 0;
  let updated = 0;
  const skipped: string[] = [];

  for (const row of rows) {
    const namaLengkap = String(row.nama_lengkap || '').trim();
    if (!namaLengkap) {
      skipped.push('(baris kosong)');
      continue;
    }
    const namaPanggilan = String(row.nama_panggilan || '').trim() || derivePanggilan(namaLengkap);
    const jk = normalizeGender(row.jenis_kelamin);
    const kelasId = normalizeKelas(row.kelas);
    const waliId = matchWali(row.wali_pamong);
    const tglMasuk = String(row.tanggal_masuk || '').trim();
    const nis = String(row.nis || '').trim();

    const existingId = existingByName.get(namaLengkap.toUpperCase());
    if (existingId) {
      const patch: Record<string, unknown> = {
        nama_panggilan: namaPanggilan,
        jenis_kelamin: jk,
        kelas_aktif_id: kelasId
      };
      if (waliId) patch.wali_pamong_id = waliId;
      if (tglMasuk) patch.tanggal_masuk = tglMasuk;
      if (nis) patch.nis = nis;
      const { error } = await supabase.from('santri').update(patch).eq('id', existingId);
      if (error) {
        skipped.push(`${namaLengkap}: ${error.message}`);
      } else {
        updated += 1;
      }
    } else {
      const { data: created, error } = await supabase
        .from('santri')
        .insert({
          nis,
          nama_lengkap: namaLengkap,
          nama_panggilan: namaPanggilan,
          jenis_kelamin: jk,
          kelas_aktif_id: kelasId,
          wali_pamong_id: waliId,
          tanggal_masuk: tglMasuk,
          status: 'aktif',
          biodata: {
            jenisKelamin: jk === 'P' ? 'Perempuan' : 'Laki-laki',
            ...(tglMasuk ? { tanggalMasuk: tglMasuk } : {})
          },
          catatan_khusus: ''
        })
        .select('id')
        .single();

      if (error || !created) {
        skipped.push(`${namaLengkap}: ${error?.message || 'gagal insert'}`);
      } else {
        inserted += 1;
        existingByName.set(namaLengkap.toUpperCase(), created.id);
        await supabase.from('santri_kelas_riwayat').upsert(
          {
            santri_id: created.id,
            kelas_id: kelasId,
            aktif: true,
            tgl_masuk: tglMasuk,
            wali_pamong_id: waliId,
            catatan_wali: ''
          },
          { onConflict: 'santri_id,kelas_id' }
        );
      }
    }
  }

  return NextResponse.json({ inserted, updated, skipped });
}

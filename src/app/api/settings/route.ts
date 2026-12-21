import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStaff } from '@/lib/auth';

export async function PUT(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff || staff.role !== 'admin') {
    return NextResponse.json({ error: 'Hanya Admin yang dapat mengubah pengaturan pondok.' }, { status: 403 });
  }

  const body = await request.json();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('ponpes_settings')
    .update({
      nama: String(body.nama || '').trim(),
      nama_singkat: String(body.nama_singkat || '').trim(),
      nsp: String(body.nsp || '').trim(),
      alamat_baris_1: String(body.alamat_baris_1 || '').trim(),
      alamat_baris_2: String(body.alamat_baris_2 || '').trim(),
      alamat_baris_3: String(body.alamat_baris_3 || '').trim(),
      kota: String(body.kota || 'Depok').trim(),
      ketua_pondok: String(body.ketua_pondok || '').trim(),
      filename_pattern: String(body.filename_pattern || '{WALI}_{NAMA_SANTRI}_{KELAS}').trim(),
      sertakan_halaman_pindah: body.sertakan_halaman_pindah !== false,
      preset_sesi_waktu: Array.isArray(body.preset_sesi_waktu) ? body.preset_sesi_waktu : [],
      wa_closing: String(body.wa_closing || 'الحمدلله جزاكم الله خيرا 🙏').trim()
    })
    .eq('id', 'default')
    .select('*')
    .single();

  if (error) {
    console.error('PUT /api/settings error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ data });
}

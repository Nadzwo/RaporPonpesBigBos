export type StaffRole = 'admin' | 'wali_pamong' | 'guru';
export type AbsenStatus = 'hadir' | 'alfa' | 'pulang' | 'sakit' | 'izin';
export type GenderCode = 'L' | 'P';
export type SantriStatus = 'aktif' | 'lulus' | 'pindah';

export interface PresetSesiWaktu {
  label: string;
  liburOnly: boolean;
}

export interface PonpesSettings {
  id: string;
  nama: string;
  nama_singkat: string;
  nsp: string;
  alamat_baris_1: string;
  alamat_baris_2: string;
  alamat_baris_3: string;
  kota: string;
  ketua_pondok: string;
  logo_url: string;
  ttd_ketua_url: string;
  filename_pattern: string;
  fallback_wali: string;
  sertakan_halaman_pindah: boolean;
  sertakan_catatan_khusus: boolean;
  preset_sesi_waktu: PresetSesiWaktu[];
  wa_closing: string;
}

export interface StaffMember {
  id: string;
  auth_user_id: string | null;
  email: string | null;
  nama_singkat: string;
  nama_lengkap: string;
  role: StaffRole;
  ttd_data_url: string;
  no_wa: string;
  aktif: boolean;
  onboarding_done: boolean;
}

export interface KurikulumKelas {
  id: string;
  nama: string;
  label_file: string;
  judul_laporan: string;
  urutan: number;
  bulan_absensi: string[];
  ada_catatan_wali: boolean;
}

export interface KurikulumKitab {
  id: string;
  kelas_id: string | null;
  nama: string;
  judul_lembar: string;
  total_halaman: number;
  is_alquran: boolean;
  urutan: number;
}

export interface KurikulumMateri {
  id: string;
  kelas_id: string;
  section_id: string;
  section_judul: string;
  section_tipe: 'khatam' | 'huruf';
  kolom_nilai: string;
  posisi_kanan: boolean;
  split_at: number | null;
  nama: string;
  kitab_id: string | null;
  page_start: number | null;
  page_end: number | null;
  urutan: number;
}

export interface JenisKegiatan {
  id: string;
  kode: string;
  nama: string;
  cakupan: 'per_kelas' | 'gabungan';
  update_pantau_makna: boolean;
  hitung_absensi_rapot: boolean;
  label_wa_prefix: string;
  urutan: number;
  aktif: boolean;
}

export interface SantriBiodata {
  jenisKelamin?: string;
  golonganDarah?: string;
  alamatRumah?: string;
  rtRw?: string;
  desaKelurahan?: string;
  kecamatan?: string;
  kabupatenKota?: string;
  provinsi?: string;
  tanggalMasuk?: string;
  diKelas?: string;
  namaAyah?: string;
  namaIbu?: string;
  alamatOrangTua?: string;
  namaWali?: string;
  alamatWali?: string;
  noWaWali?: string;
  tanggalPengesahan?: string;
  fotoDataUrl?: string;
  [key: string]: string | undefined;
}

export interface Santri {
  id: string;
  legacy_id: string | null;
  nis: string;
  nama_lengkap: string;
  nama_panggilan: string;
  jenis_kelamin: GenderCode;
  kelas_aktif_id: string;
  wali_pamong_id: string | null;
  tanggal_masuk: string;
  status: SantriStatus;
  biodata: SantriBiodata;
  catatan_khusus: string;
  created_at?: string;
  updated_at?: string;
}

export interface SantriKelasRiwayat {
  id?: string;
  santri_id: string;
  kelas_id: string;
  aktif: boolean;
  tgl_masuk: string;
  wali_pamong_id: string | null;
  catatan_wali: string;
}

export interface SantriNilai {
  santri_id: string;
  kelas_id: string;
  materi_id: string;
  nilai: string;
}

export interface SantriPantauMakna {
  santri_id: string;
  kitab_id: string;
  manual_expr: string;
  exclude_expr: string;
}

export interface SesiPengajian {
  id: string;
  tanggal: string;
  sesi_waktu: string;
  is_hari_libur: boolean;
  jenis_kegiatan_id: string;
  kelas_id: string | null;
  kitab_id: string | null;
  materi_teks: string;
  halaman_expr: string;
  pengajar_id: string | null;
  hitung_absensi_rapot: boolean;
  catatan: string;
  created_by: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface AbsensiSesi {
  id?: string;
  sesi_id: string;
  santri_id: string;
  status: AbsenStatus;
  catatan: string;
}

export interface TanggunganNambal {
  id: string;
  santri_id: string;
  sesi_id: string;
  kitab_id: string;
  halaman_expr: string;
  alasan_absen: Exclude<AbsenStatus, 'hadir'>;
  status: 'belum' | 'selesai';
  diselesaikan_at: string | null;
  diselesaikan_by: string | null;
}

export interface AbsensiBulananManual {
  santri_id: string;
  kelas_id: string;
  bulan: string;
  alfa: number;
  izin: number;
  sakit: number;
  sambang: number;
}

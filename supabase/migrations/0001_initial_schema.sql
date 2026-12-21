-- =========================================================================
-- Sistem Monitoring Pengajian & Rapot Ponpes Bina Indonesia Gemilang (BIG)
-- Migration 0001: Relational Schema, Private Auth Helpers, Triggers & RLS
-- =========================================================================

create extension if not exists pgcrypto;

-- -------------------------------------------------------------------------
-- Private schema for unexposed SECURITY DEFINER helpers
-- -------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- -------------------------------------------------------------------------
-- Utility trigger for updated_at
-- -------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := timezone('utc', now());
  return new;
end;
$$;

-- -------------------------------------------------------------------------
-- 1. ponpes_settings
-- -------------------------------------------------------------------------
create table if not exists public.ponpes_settings (
  id text primary key default 'default' check (id = 'default'),
  nama text not null,
  nama_singkat text not null,
  nsp text not null default '',
  alamat_baris_1 text not null default '',
  alamat_baris_2 text not null default '',
  alamat_baris_3 text not null default '',
  kota text not null default 'Depok',
  ketua_pondok text not null default '',
  logo_url text not null default '/assets/logo_ponpes.png',
  ttd_ketua_url text not null default '/assets/ttd_ketua.png',
  filename_pattern text not null default '{WALI}_{NAMA_SANTRI}_{KELAS}',
  fallback_wali text not null default 'TanpaWali',
  sertakan_halaman_pindah boolean not null default true,
  sertakan_catatan_khusus boolean not null default true,
  preset_sesi_waktu jsonb not null default '[]'::jsonb,
  wa_closing text not null default 'الحمدلله جزاكم الله خيرا 🙏',
  updated_at timestamptz not null default timezone('utc', now())
);

-- -------------------------------------------------------------------------
-- 2. staff (Wali Pamong, Guru, Admin + email whitelist + single TTD)
-- -------------------------------------------------------------------------
create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  email text unique,
  nama_singkat text not null unique,
  nama_lengkap text not null,
  role text not null default 'wali_pamong' check (role in ('admin', 'wali_pamong', 'guru')),
  ttd_data_url text not null default '',
  no_wa text not null default '',
  aktif boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint staff_email_lowercase check (email is null or email = lower(btrim(email)))
);

create index if not exists staff_auth_user_id_idx on public.staff (auth_user_id);
create index if not exists staff_role_aktif_idx on public.staff (role, aktif);

-- -------------------------------------------------------------------------
-- 3. kurikulum_kelas
-- -------------------------------------------------------------------------
create table if not exists public.kurikulum_kelas (
  id text primary key,
  nama text not null,
  label_file text not null,
  judul_laporan text not null default 'LAPORAN HASIL BELAJAR',
  urutan integer not null,
  bulan_absensi text[] not null default array[]::text[],
  ada_catatan_wali boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- -------------------------------------------------------------------------
-- 4. kurikulum_kitab (Al-Qur'an + 23 kitab hadits)
-- -------------------------------------------------------------------------
create table if not exists public.kurikulum_kitab (
  id text primary key,
  kelas_id text references public.kurikulum_kelas(id) on delete set null,
  nama text not null,
  judul_lembar text not null,
  total_halaman integer not null check (total_halaman > 0),
  is_alquran boolean not null default false,
  urutan integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists kurikulum_kitab_kelas_id_idx on public.kurikulum_kitab (kelas_id);

-- -------------------------------------------------------------------------
-- 5. kurikulum_materi
-- -------------------------------------------------------------------------
create table if not exists public.kurikulum_materi (
  id text primary key,
  kelas_id text not null references public.kurikulum_kelas(id) on delete cascade,
  section_id text not null,
  section_judul text not null,
  section_tipe text not null check (section_tipe in ('khatam', 'huruf')),
  kolom_nilai text not null default 'KETERANGAN',
  posisi_kanan boolean not null default false,
  split_at integer,
  nama text not null,
  kitab_id text references public.kurikulum_kitab(id) on delete set null,
  page_start integer,
  page_end integer,
  urutan integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists kurikulum_materi_kelas_id_idx on public.kurikulum_materi (kelas_id);
create index if not exists kurikulum_materi_kitab_id_idx on public.kurikulum_materi (kitab_id);

-- -------------------------------------------------------------------------
-- 6. jenis_kegiatan (Pengajian Makna, Bacaan, Nasehat, Silat, dst.)
-- -------------------------------------------------------------------------
create table if not exists public.jenis_kegiatan (
  id uuid primary key default gen_random_uuid(),
  kode text not null unique,
  nama text not null,
  cakupan text not null default 'per_kelas' check (cakupan in ('per_kelas', 'gabungan')),
  update_pantau_makna boolean not null default false,
  hitung_absensi_rapot boolean not null default true,
  label_wa_prefix text not null default 'Laporan',
  urutan integer not null default 0,
  aktif boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- -------------------------------------------------------------------------
-- 7. santri
-- -------------------------------------------------------------------------
create table if not exists public.santri (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  nis text not null default '',
  nama_lengkap text not null,
  nama_panggilan text not null,
  jenis_kelamin text not null default 'L' check (jenis_kelamin in ('L', 'P')),
  kelas_aktif_id text not null references public.kurikulum_kelas(id) on delete restrict,
  wali_pamong_id uuid references public.staff(id) on delete set null,
  tanggal_masuk text not null default '',
  status text not null default 'aktif' check (status in ('aktif', 'lulus', 'pindah')),
  biodata jsonb not null default '{}'::jsonb,
  catatan_khusus text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists santri_kelas_aktif_id_idx on public.santri (kelas_aktif_id);
create index if not exists santri_wali_pamong_id_idx on public.santri (wali_pamong_id);
create index if not exists santri_status_idx on public.santri (status);

-- -------------------------------------------------------------------------
-- 8. santri_kelas_riwayat
-- -------------------------------------------------------------------------
create table if not exists public.santri_kelas_riwayat (
  id uuid primary key default gen_random_uuid(),
  santri_id uuid not null references public.santri(id) on delete cascade,
  kelas_id text not null references public.kurikulum_kelas(id) on delete cascade,
  aktif boolean not null default true,
  tgl_masuk text not null default '',
  wali_pamong_id uuid references public.staff(id) on delete set null,
  catatan_wali text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (santri_id, kelas_id)
);

create index if not exists santri_kelas_riwayat_santri_id_idx on public.santri_kelas_riwayat (santri_id);
create index if not exists santri_kelas_riwayat_kelas_id_idx on public.santri_kelas_riwayat (kelas_id);
create index if not exists santri_kelas_riwayat_wali_pamong_id_idx on public.santri_kelas_riwayat (wali_pamong_id);

-- -------------------------------------------------------------------------
-- 9. santri_nilai
-- -------------------------------------------------------------------------
create table if not exists public.santri_nilai (
  id uuid primary key default gen_random_uuid(),
  santri_id uuid not null references public.santri(id) on delete cascade,
  kelas_id text not null references public.kurikulum_kelas(id) on delete cascade,
  materi_id text not null references public.kurikulum_materi(id) on delete cascade,
  nilai text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (santri_id, materi_id)
);

create index if not exists santri_nilai_santri_id_idx on public.santri_nilai (santri_id);
create index if not exists santri_nilai_kelas_id_idx on public.santri_nilai (kelas_id);
create index if not exists santri_nilai_materi_id_idx on public.santri_nilai (materi_id);

-- -------------------------------------------------------------------------
-- 10. santri_pantau_makna
-- -------------------------------------------------------------------------
create table if not exists public.santri_pantau_makna (
  id uuid primary key default gen_random_uuid(),
  santri_id uuid not null references public.santri(id) on delete cascade,
  kitab_id text not null references public.kurikulum_kitab(id) on delete cascade,
  manual_expr text not null default '',
  exclude_expr text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (santri_id, kitab_id)
);

create index if not exists santri_pantau_makna_santri_id_idx on public.santri_pantau_makna (santri_id);
create index if not exists santri_pantau_makna_kitab_id_idx on public.santri_pantau_makna (kitab_id);

-- -------------------------------------------------------------------------
-- 11. sesi_pengajian
-- -------------------------------------------------------------------------
create table if not exists public.sesi_pengajian (
  id uuid primary key default gen_random_uuid(),
  tanggal date not null,
  sesi_waktu text not null,
  is_hari_libur boolean not null default false,
  jenis_kegiatan_id uuid not null references public.jenis_kegiatan(id) on delete restrict,
  kelas_id text references public.kurikulum_kelas(id) on delete set null,
  kitab_id text references public.kurikulum_kitab(id) on delete set null,
  materi_teks text not null default '',
  halaman_expr text not null default '',
  pengajar_id uuid references public.staff(id) on delete set null,
  hitung_absensi_rapot boolean not null default true,
  catatan text not null default '',
  created_by uuid references public.staff(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists sesi_pengajian_tanggal_idx on public.sesi_pengajian (tanggal desc);
create index if not exists sesi_pengajian_jenis_kegiatan_id_idx on public.sesi_pengajian (jenis_kegiatan_id);
create index if not exists sesi_pengajian_kelas_id_idx on public.sesi_pengajian (kelas_id);
create index if not exists sesi_pengajian_kitab_id_idx on public.sesi_pengajian (kitab_id);
create index if not exists sesi_pengajian_pengajar_id_idx on public.sesi_pengajian (pengajar_id);
create index if not exists sesi_pengajian_created_by_idx on public.sesi_pengajian (created_by);

-- -------------------------------------------------------------------------
-- 12. absensi_sesi
-- -------------------------------------------------------------------------
create table if not exists public.absensi_sesi (
  id uuid primary key default gen_random_uuid(),
  sesi_id uuid not null references public.sesi_pengajian(id) on delete cascade,
  santri_id uuid not null references public.santri(id) on delete cascade,
  status text not null default 'hadir' check (status in ('hadir', 'alfa', 'pulang', 'sakit', 'izin')),
  catatan text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (sesi_id, santri_id)
);

create index if not exists absensi_sesi_sesi_id_idx on public.absensi_sesi (sesi_id);
create index if not exists absensi_sesi_santri_id_idx on public.absensi_sesi (santri_id);
create index if not exists absensi_sesi_status_idx on public.absensi_sesi (status);

-- -------------------------------------------------------------------------
-- 13. tanggungan_nambal
-- -------------------------------------------------------------------------
create table if not exists public.tanggungan_nambal (
  id uuid primary key default gen_random_uuid(),
  santri_id uuid not null references public.santri(id) on delete cascade,
  sesi_id uuid not null references public.sesi_pengajian(id) on delete cascade,
  kitab_id text not null references public.kurikulum_kitab(id) on delete cascade,
  halaman_expr text not null,
  alasan_absen text not null check (alasan_absen in ('alfa', 'pulang', 'sakit', 'izin')),
  status text not null default 'belum' check (status in ('belum', 'selesai')),
  diselesaikan_at timestamptz,
  diselesaikan_by uuid references public.staff(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (santri_id, sesi_id)
);

create index if not exists tanggungan_nambal_santri_id_idx on public.tanggungan_nambal (santri_id);
create index if not exists tanggungan_nambal_sesi_id_idx on public.tanggungan_nambal (sesi_id);
create index if not exists tanggungan_nambal_kitab_id_idx on public.tanggungan_nambal (kitab_id);
create index if not exists tanggungan_nambal_diselesaikan_by_idx on public.tanggungan_nambal (diselesaikan_by);
create index if not exists tanggungan_nambal_status_idx on public.tanggungan_nambal (status);

-- -------------------------------------------------------------------------
-- 14. absensi_bulanan_manual (rapelan/legacy override)
-- -------------------------------------------------------------------------
create table if not exists public.absensi_bulanan_manual (
  id uuid primary key default gen_random_uuid(),
  santri_id uuid not null references public.santri(id) on delete cascade,
  kelas_id text not null references public.kurikulum_kelas(id) on delete cascade,
  bulan text not null,
  alfa integer not null default 0 check (alfa >= 0),
  izin integer not null default 0 check (izin >= 0),
  sakit integer not null default 0 check (sakit >= 0),
  sambang integer not null default 0 check (sambang >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (santri_id, kelas_id, bulan)
);

create index if not exists absensi_bulanan_manual_santri_id_idx on public.absensi_bulanan_manual (santri_id);
create index if not exists absensi_bulanan_manual_kelas_id_idx on public.absensi_bulanan_manual (kelas_id);

-- -------------------------------------------------------------------------
-- Attach updated_at triggers
-- -------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'ponpes_settings',
    'staff',
    'kurikulum_kelas',
    'kurikulum_kitab',
    'kurikulum_materi',
    'jenis_kegiatan',
    'santri',
    'santri_kelas_riwayat',
    'santri_nilai',
    'santri_pantau_makna',
    'sesi_pengajian',
    'absensi_sesi',
    'tanggungan_nambal',
    'absensi_bulanan_manual'
  ] loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I;', t, t);
    execute format(
      'create trigger trg_%I_updated_at before update on public.%I for each row execute function private.set_updated_at();',
      t, t
    );
  end loop;
end;
$$;

-- -------------------------------------------------------------------------
-- Private Auth Helper Functions (SECURITY DEFINER in unexposed schema)
-- -------------------------------------------------------------------------
create or replace function private.current_staff_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id
  from public.staff s
  where s.auth_user_id = (select auth.uid())
    and s.aktif = true
  limit 1;
$$;

create or replace function private.current_staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.role
  from public.staff s
  where s.auth_user_id = (select auth.uid())
    and s.aktif = true
  limit 1;
$$;

create or replace function private.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.staff s
    where s.auth_user_id = (select auth.uid())
      and s.aktif = true
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.staff s
    where s.auth_user_id = (select auth.uid())
      and s.aktif = true
      and s.role = 'admin'
  );
$$;

create or replace function private.can_edit_santri(p_santri_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.staff me
    where me.auth_user_id = (select auth.uid())
      and me.aktif = true
      and (
        me.role = 'admin'
        or (
          me.role = 'wali_pamong'
          and exists (
            select 1
            from public.santri st
            where st.id = p_santri_id
              and st.wali_pamong_id = me.id
          )
        )
      )
  );
$$;

create or replace function private.can_delete_sesi(p_sesi_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.staff me
    where me.auth_user_id = (select auth.uid())
      and me.aktif = true
      and (
        me.role = 'admin'
        or exists (
          select 1
          from public.sesi_pengajian sp
          where sp.id = p_sesi_id
            and (sp.created_by = me.id or sp.pengajar_id = me.id)
        )
      )
  );
$$;

revoke execute on function private.current_staff_id() from public, anon;
revoke execute on function private.current_staff_role() from public, anon;
revoke execute on function private.is_active_staff() from public, anon;
revoke execute on function private.is_admin() from public, anon;
revoke execute on function private.can_edit_santri(uuid) from public, anon;
revoke execute on function private.can_delete_sesi(uuid) from public, anon;

grant execute on function private.current_staff_id() to authenticated;
grant execute on function private.current_staff_role() to authenticated;
grant execute on function private.is_active_staff() to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.can_edit_santri(uuid) to authenticated;
grant execute on function private.can_delete_sesi(uuid) to authenticated;

-- -------------------------------------------------------------------------
-- Trigger: prevent non-admins from changing sensitive staff columns
-- -------------------------------------------------------------------------
create or replace function private.protect_staff_sensitive_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;
  if not private.is_admin() then
    if new.role is distinct from old.role
      or new.aktif is distinct from old.aktif
      or new.email is distinct from old.email
      or new.auth_user_id is distinct from old.auth_user_id
    then
      raise exception 'Hanya Admin yang dapat mengubah role, status aktif, atau email staff.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_staff_protect_sensitive on public.staff;
create trigger trg_staff_protect_sensitive
  before update on public.staff
  for each row
  execute function private.protect_staff_sensitive_fields();

-- -------------------------------------------------------------------------
-- RPC: claim_staff_profile() for Google OAuth whitelist linking
-- -------------------------------------------------------------------------
create or replace function public.claim_staff_profile()
returns public.staff
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_email text;
  v_confirmed timestamptz;
  v_staff public.staff;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Harus login terlebih dahulu.';
  end if;

  -- Return already linked active staff row
  select * into v_staff
  from public.staff
  where auth_user_id = v_uid
    and aktif = true
  limit 1;

  if found then
    return v_staff;
  end if;

  -- Read authoritative email from auth.users (never user_metadata)
  select lower(btrim(u.email)), u.email_confirmed_at
    into v_email, v_confirmed
  from auth.users u
  where u.id = v_uid;

  if v_email is null or v_confirmed is null then
    return null;
  end if;

  -- Claim matching unlinked active whitelisted row
  update public.staff s
     set auth_user_id = v_uid,
         updated_at = timezone('utc', now())
   where lower(btrim(s.email)) = v_email
     and s.auth_user_id is null
     and s.aktif = true
  returning * into v_staff;

  return v_staff;
end;
$$;

revoke execute on function public.claim_staff_profile() from public, anon;
grant execute on function public.claim_staff_profile() to authenticated;

-- -------------------------------------------------------------------------
-- Explicit Grants for Data API (RLS enforced below)
-- -------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- -------------------------------------------------------------------------
-- Enable Row Level Security on ALL 14 tables
-- -------------------------------------------------------------------------
alter table public.ponpes_settings enable row level security;
alter table public.staff enable row level security;
alter table public.kurikulum_kelas enable row level security;
alter table public.kurikulum_kitab enable row level security;
alter table public.kurikulum_materi enable row level security;
alter table public.jenis_kegiatan enable row level security;
alter table public.santri enable row level security;
alter table public.santri_kelas_riwayat enable row level security;
alter table public.santri_nilai enable row level security;
alter table public.santri_pantau_makna enable row level security;
alter table public.sesi_pengajian enable row level security;
alter table public.absensi_sesi enable row level security;
alter table public.tanggungan_nambal enable row level security;
alter table public.absensi_bulanan_manual enable row level security;

-- 1. ponpes_settings
create policy ponpes_settings_select on public.ponpes_settings
  for select to authenticated using ((select private.is_active_staff()));
create policy ponpes_settings_admin_insert on public.ponpes_settings
  for insert to authenticated with check ((select private.is_admin()));
create policy ponpes_settings_admin_update on public.ponpes_settings
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy ponpes_settings_admin_delete on public.ponpes_settings
  for delete to authenticated using ((select private.is_admin()));

-- 2. staff
create policy staff_select on public.staff
  for select to authenticated using ((select private.is_active_staff()));
create policy staff_admin_insert on public.staff
  for insert to authenticated with check ((select private.is_admin()));
create policy staff_update on public.staff
  for update to authenticated
  using ((select private.is_admin()) or auth_user_id = (select auth.uid()))
  with check ((select private.is_admin()) or auth_user_id = (select auth.uid()));
create policy staff_admin_delete on public.staff
  for delete to authenticated using ((select private.is_admin()));

-- 3. kurikulum_kelas
create policy kurikulum_kelas_select on public.kurikulum_kelas
  for select to authenticated using ((select private.is_active_staff()));
create policy kurikulum_kelas_admin_insert on public.kurikulum_kelas
  for insert to authenticated with check ((select private.is_admin()));
create policy kurikulum_kelas_admin_update on public.kurikulum_kelas
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy kurikulum_kelas_admin_delete on public.kurikulum_kelas
  for delete to authenticated using ((select private.is_admin()));

-- 4. kurikulum_kitab
create policy kurikulum_kitab_select on public.kurikulum_kitab
  for select to authenticated using ((select private.is_active_staff()));
create policy kurikulum_kitab_admin_insert on public.kurikulum_kitab
  for insert to authenticated with check ((select private.is_admin()));
create policy kurikulum_kitab_admin_update on public.kurikulum_kitab
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy kurikulum_kitab_admin_delete on public.kurikulum_kitab
  for delete to authenticated using ((select private.is_admin()));

-- 5. kurikulum_materi
create policy kurikulum_materi_select on public.kurikulum_materi
  for select to authenticated using ((select private.is_active_staff()));
create policy kurikulum_materi_admin_insert on public.kurikulum_materi
  for insert to authenticated with check ((select private.is_admin()));
create policy kurikulum_materi_admin_update on public.kurikulum_materi
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy kurikulum_materi_admin_delete on public.kurikulum_materi
  for delete to authenticated using ((select private.is_admin()));

-- 6. jenis_kegiatan
create policy jenis_kegiatan_select on public.jenis_kegiatan
  for select to authenticated using ((select private.is_active_staff()));
create policy jenis_kegiatan_admin_insert on public.jenis_kegiatan
  for insert to authenticated with check ((select private.is_admin()));
create policy jenis_kegiatan_admin_update on public.jenis_kegiatan
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy jenis_kegiatan_admin_delete on public.jenis_kegiatan
  for delete to authenticated using ((select private.is_admin()));

-- 7. santri
create policy santri_select on public.santri
  for select to authenticated using ((select private.is_active_staff()));
create policy santri_admin_insert on public.santri
  for insert to authenticated with check ((select private.is_admin()));
create policy santri_update on public.santri
  for update to authenticated
  using ((select private.can_edit_santri(id)))
  with check ((select private.can_edit_santri(id)));
create policy santri_admin_delete on public.santri
  for delete to authenticated using ((select private.is_admin()));

-- 8. santri_kelas_riwayat
create policy santri_kelas_riwayat_select on public.santri_kelas_riwayat
  for select to authenticated using ((select private.is_active_staff()));
create policy santri_kelas_riwayat_insert on public.santri_kelas_riwayat
  for insert to authenticated with check ((select private.can_edit_santri(santri_id)));
create policy santri_kelas_riwayat_update on public.santri_kelas_riwayat
  for update to authenticated
  using ((select private.can_edit_santri(santri_id)))
  with check ((select private.can_edit_santri(santri_id)));
create policy santri_kelas_riwayat_delete on public.santri_kelas_riwayat
  for delete to authenticated using ((select private.can_edit_santri(santri_id)));

-- 9. santri_nilai
create policy santri_nilai_select on public.santri_nilai
  for select to authenticated using ((select private.is_active_staff()));
create policy santri_nilai_insert on public.santri_nilai
  for insert to authenticated with check ((select private.can_edit_santri(santri_id)));
create policy santri_nilai_update on public.santri_nilai
  for update to authenticated
  using ((select private.can_edit_santri(santri_id)))
  with check ((select private.can_edit_santri(santri_id)));
create policy santri_nilai_delete on public.santri_nilai
  for delete to authenticated using ((select private.can_edit_santri(santri_id)));

-- 10. santri_pantau_makna
create policy santri_pantau_makna_select on public.santri_pantau_makna
  for select to authenticated using ((select private.is_active_staff()));
create policy santri_pantau_makna_insert on public.santri_pantau_makna
  for insert to authenticated with check ((select private.can_edit_santri(santri_id)));
create policy santri_pantau_makna_update on public.santri_pantau_makna
  for update to authenticated
  using ((select private.can_edit_santri(santri_id)))
  with check ((select private.can_edit_santri(santri_id)));
create policy santri_pantau_makna_delete on public.santri_pantau_makna
  for delete to authenticated using ((select private.can_edit_santri(santri_id)));

-- 11. sesi_pengajian
create policy sesi_pengajian_select on public.sesi_pengajian
  for select to authenticated using ((select private.is_active_staff()));
create policy sesi_pengajian_insert on public.sesi_pengajian
  for insert to authenticated with check ((select private.is_active_staff()));
create policy sesi_pengajian_update on public.sesi_pengajian
  for update to authenticated
  using ((select private.is_active_staff()))
  with check ((select private.is_active_staff()));
create policy sesi_pengajian_delete on public.sesi_pengajian
  for delete to authenticated using ((select private.can_delete_sesi(id)));

-- 12. absensi_sesi
create policy absensi_sesi_select on public.absensi_sesi
  for select to authenticated using ((select private.is_active_staff()));
create policy absensi_sesi_insert on public.absensi_sesi
  for insert to authenticated with check ((select private.is_active_staff()));
create policy absensi_sesi_update on public.absensi_sesi
  for update to authenticated
  using ((select private.is_active_staff()))
  with check ((select private.is_active_staff()));
create policy absensi_sesi_delete on public.absensi_sesi
  for delete to authenticated using ((select private.can_delete_sesi(sesi_id)));

-- 13. tanggungan_nambal
create policy tanggungan_nambal_select on public.tanggungan_nambal
  for select to authenticated using ((select private.is_active_staff()));
create policy tanggungan_nambal_insert on public.tanggungan_nambal
  for insert to authenticated with check ((select private.is_active_staff()));
create policy tanggungan_nambal_update on public.tanggungan_nambal
  for update to authenticated
  using ((select private.is_active_staff()))
  with check ((select private.is_active_staff()));
create policy tanggungan_nambal_delete on public.tanggungan_nambal
  for delete to authenticated using ((select private.can_delete_sesi(sesi_id)));

-- 14. absensi_bulanan_manual
create policy absensi_bulanan_manual_select on public.absensi_bulanan_manual
  for select to authenticated using ((select private.is_active_staff()));
create policy absensi_bulanan_manual_insert on public.absensi_bulanan_manual
  for insert to authenticated with check ((select private.can_edit_santri(santri_id)));
create policy absensi_bulanan_manual_update on public.absensi_bulanan_manual
  for update to authenticated
  using ((select private.can_edit_santri(santri_id)))
  with check ((select private.can_edit_santri(santri_id)));
create policy absensi_bulanan_manual_delete on public.absensi_bulanan_manual
  for delete to authenticated using ((select private.can_edit_santri(santri_id)));

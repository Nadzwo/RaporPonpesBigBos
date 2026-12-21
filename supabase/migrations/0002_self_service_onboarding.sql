-- Self-service Google login for Wali Pamong & first-login santri binaan onboarding

alter table public.staff
  add column if not exists onboarding_done boolean not null default false;

update public.staff
   set onboarding_done = true
 where role = 'admin';

-- -------------------------------------------------------------------------
-- RPC: claim_staff_profile()
-- Auto-registers new Google accounts as active wali_pamong with
-- onboarding_done = false, while keeping Admin-deactivated accounts blocked.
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
  v_full_name text;
  v_nama_singkat text;
  v_staff public.staff;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Harus login terlebih dahulu.';
  end if;

  -- 1. Check already linked staff row regardless of aktif status
  select * into v_staff
    from public.staff
   where auth_user_id = v_uid
   limit 1;

  if found then
    if v_staff.aktif = true then
      return v_staff;
    end if;
    return null;
  end if;

  -- 2. Read authoritative email & display name from auth.users
  select
    lower(btrim(u.email)),
    u.email_confirmed_at,
    coalesce(
      nullif(btrim(u.raw_user_meta_data->>'full_name'), ''),
      nullif(btrim(u.raw_user_meta_data->>'name'), ''),
      split_part(lower(btrim(u.email)), '@', 1)
    )
    into v_email, v_confirmed, v_full_name
    from auth.users u
   where u.id = v_uid;

  if v_email is null or v_confirmed is null then
    return null;
  end if;

  -- 3. Check existing staff row by email regardless of aktif status
  select * into v_staff
    from public.staff
   where lower(btrim(email)) = v_email
   limit 1;

  if found then
    if v_staff.aktif = false then
      return null;
    end if;
    if v_staff.auth_user_id is null then
      update public.staff s
         set auth_user_id = v_uid,
             updated_at = timezone('utc', now())
       where s.id = v_staff.id
      returning * into v_staff;
      return v_staff;
    end if;
    return null;
  end if;

  -- 4. Auto-register brand-new active wali_pamong
  v_nama_singkat := case
    when v_full_name ~* '^(Muhammad|Muhamad|Mohammad|Muh|M\.|M)\s+\S+' then split_part(v_full_name, ' ', 2)
    else split_part(v_full_name, ' ', 1)
  end;
  if coalesce(btrim(v_nama_singkat), '') = '' then
    v_nama_singkat := split_part(v_email, '@', 1);
  end if;

  insert into public.staff (
    auth_user_id,
    email,
    nama_singkat,
    nama_lengkap,
    role,
    aktif,
    onboarding_done
  )
  values (
    v_uid,
    v_email,
    v_nama_singkat,
    coalesce(nullif(btrim(v_full_name), ''), v_nama_singkat),
    'wali_pamong',
    true,
    false
  )
  returning * into v_staff;

  return v_staff;
end;
$$;

revoke execute on function public.claim_staff_profile() from public, anon;
grant execute on function public.claim_staff_profile() to authenticated;

-- -------------------------------------------------------------------------
-- RPC: complete_wali_onboarding(...)
-- Allows active staff to finish/skip welcome setup, optionally claim an
-- unlinked legacy wali_pamong profile, and select their santri binaan.
-- -------------------------------------------------------------------------
create or replace function public.complete_wali_onboarding(
  p_nama_singkat text default null,
  p_nama_lengkap text default null,
  p_legacy_staff_id uuid default null,
  p_santri_ids uuid[] default null,
  p_skip boolean default false
)
returns public.staff
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_me public.staff;
  v_legacy public.staff;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Harus login terlebih dahulu.';
  end if;

  select * into v_me
    from public.staff
   where auth_user_id = v_uid
     and aktif = true
   limit 1;

  if not found then
    raise exception 'Profil staff aktif tidak ditemukan.';
  end if;

  if coalesce(p_skip, false) then
    update public.staff
       set onboarding_done = true,
           updated_at = timezone('utc', now())
     where id = v_me.id
    returning * into v_me;
    return v_me;
  end if;

  -- Optional profile name update
  if nullif(btrim(coalesce(p_nama_singkat, '')), '') is not null
     or nullif(btrim(coalesce(p_nama_lengkap, '')), '') is not null then
    update public.staff
       set nama_singkat = coalesce(nullif(btrim(p_nama_singkat), ''), nama_singkat),
           nama_lengkap = coalesce(nullif(btrim(p_nama_lengkap), ''), nama_lengkap),
           updated_at = timezone('utc', now())
     where id = v_me.id
    returning * into v_me;
  end if;

  -- Optional merge with an unlinked legacy wali_pamong profile
  if p_legacy_staff_id is not null and p_legacy_staff_id <> v_me.id then
    select * into v_legacy
      from public.staff
     where id = p_legacy_staff_id
       and auth_user_id is null
       and email is null
       and role = 'wali_pamong'
       and aktif = true
     limit 1;

    if not found then
      raise exception 'Profil wali lama sudah tertaut atau tidak valid.';
    end if;

    update public.santri
       set wali_pamong_id = v_me.id
     where wali_pamong_id = p_legacy_staff_id;

    update public.santri_kelas_riwayat
       set wali_pamong_id = v_me.id
     where wali_pamong_id = p_legacy_staff_id;

    update public.sesi_pengajian
       set pengajar_id = v_me.id
     where pengajar_id = p_legacy_staff_id;

    update public.sesi_pengajian
       set created_by = v_me.id
     where created_by = p_legacy_staff_id;

    update public.tanggungan_nambal
       set diselesaikan_by = v_me.id
     where diselesaikan_by = p_legacy_staff_id;

    if coalesce(btrim(v_me.ttd_data_url), '') = ''
       and coalesce(btrim(v_legacy.ttd_data_url), '') <> '' then
      update public.staff
         set ttd_data_url = v_legacy.ttd_data_url
       where id = v_me.id
      returning * into v_me;
    end if;

    delete from public.staff where id = p_legacy_staff_id;
  end if;

  -- Optional santri binaan assignment sync
  if p_santri_ids is not null then
    -- Release santri currently owned by v_me that are unchecked
    update public.santri
       set wali_pamong_id = null
     where wali_pamong_id = v_me.id
       and not (id = any(p_santri_ids));

    -- Claim requested santri that are unassigned, already owned by v_me, or admin override
    update public.santri
       set wali_pamong_id = v_me.id
     where id = any(p_santri_ids)
       and (
         wali_pamong_id is null
         or wali_pamong_id = v_me.id
         or v_me.role = 'admin'
       );

    -- Sync active class riwayat row if wali_pamong_id is still null
    update public.santri_kelas_riwayat r
       set wali_pamong_id = v_me.id
      from public.santri s
     where r.santri_id = s.id
       and r.kelas_id = s.kelas_aktif_id
       and s.wali_pamong_id = v_me.id
       and r.wali_pamong_id is null;
  end if;

  update public.staff
     set onboarding_done = true,
         updated_at = timezone('utc', now())
   where id = v_me.id
  returning * into v_me;

  return v_me;
end;
$$;

revoke execute on function public.complete_wali_onboarding(text, text, uuid, uuid[], boolean) from public, anon;
grant execute on function public.complete_wali_onboarding(text, text, uuid, uuid[], boolean) to authenticated;

-- Allow all active authenticated staff (Admin, Wali Pamong, Guru) to add and edit santri data.
-- Permanent santri deletion (santri_admin_delete) remains Admin-only.

create or replace function private.can_edit_santri(p_santri_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_active_staff();
$$;

drop policy if exists santri_admin_insert on public.santri;
drop policy if exists santri_staff_insert on public.santri;
create policy santri_staff_insert on public.santri
  for insert to authenticated with check ((select private.is_active_staff()));

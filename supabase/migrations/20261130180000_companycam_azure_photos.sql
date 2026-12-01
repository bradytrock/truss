-- CompanyCam photos are copied into Azure. The webhook looks up the linked job,
-- then records the stored object. It no longer saves a CompanyCam image URL.
-- The previous companycam_ingest_photo stays in place so an older webhook can
-- still call it until this app version is deployed.

create or replace function public.companycam_photo_target(
  p_token text,
  p_project_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conn public.companycam_connections%rowtype;
  v_link public.companycam_job_links%rowtype;
begin
  if coalesce(trim(p_token), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'missing_token');
  end if;
  if coalesce(trim(p_project_id), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'missing_photo');
  end if;

  select * into v_conn
  from public.companycam_connections
  where webhook_token = trim(p_token)
    and linked = true
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid_token');
  end if;

  select * into v_link
  from public.companycam_job_links
  where company_id = v_conn.company_id
    and companycam_project_id = trim(p_project_id)
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'project_not_linked');
  end if;

  return jsonb_build_object(
    'ok', true,
    'companyId', v_conn.company_id,
    'jobId', v_link.job_id
  );
end;
$$;

create or replace function public.companycam_store_photo(
  p_token text,
  p_project_id text,
  p_photo_id text,
  p_image_url text,
  p_storage_path text,
  p_caption text default '',
  p_taken_on date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conn public.companycam_connections%rowtype;
  v_link public.companycam_job_links%rowtype;
  v_photo public.job_photos%rowtype;
  v_caption text;
  v_taken date;
  v_path text;
  v_url text;
begin
  if coalesce(trim(p_token), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'missing_token');
  end if;
  if coalesce(trim(p_project_id), '') = '' or coalesce(trim(p_photo_id), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'missing_photo');
  end if;

  v_path := coalesce(trim(p_storage_path), '');
  v_url := coalesce(trim(p_image_url), '');
  if v_path = '' or v_path ~* '^https?://' or position('..' in v_path) > 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_storage_path');
  end if;
  if v_url !~ '^/api/storage/object\?' then
    return jsonb_build_object('ok', false, 'error', 'invalid_image_url');
  end if;

  select * into v_conn
  from public.companycam_connections
  where webhook_token = trim(p_token)
    and linked = true
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid_token');
  end if;

  if split_part(v_path, '/', 1) <> v_conn.company_id::text
     or split_part(v_path, '/', 2) <> 'job-photos'
     or position(replace(v_path, '/', '%2F') in v_url) = 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_storage_path');
  end if;

  select * into v_link
  from public.companycam_job_links
  where company_id = v_conn.company_id
    and companycam_project_id = trim(p_project_id)
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'project_not_linked');
  end if;

  v_caption := left(coalesce(trim(p_caption), ''), 500);
  v_taken := coalesce(p_taken_on, current_date);

  select * into v_photo
  from public.job_photos
  where company_id = v_conn.company_id
    and companycam_photo_id = trim(p_photo_id)
  limit 1;

  if found then
    if v_photo.deleted_at is null then
      update public.job_photos
      set
        image_url = v_url,
        storage_path = v_path,
        caption = case when v_caption <> '' then v_caption else caption end
      where id = v_photo.id;
    end if;
    update public.companycam_job_links
    set last_synced_at = now(), updated_at = now()
    where id = v_link.id;
    return jsonb_build_object(
      'ok', true,
      'updated', v_photo.deleted_at is null,
      'skipped', v_photo.deleted_at is not null,
      'photoId', v_photo.id
    );
  end if;

  insert into public.job_photos (
    company_id,
    job_id,
    caption,
    category,
    taken_at,
    image_url,
    storage_path,
    created_by,
    companycam_photo_id
  )
  values (
    v_conn.company_id,
    v_link.job_id,
    coalesce(nullif(v_caption, ''), 'CompanyCam'),
    'progress',
    v_taken,
    v_url,
    v_path,
    'CompanyCam',
    trim(p_photo_id)
  )
  returning * into v_photo;

  update public.companycam_job_links
  set last_synced_at = now(), updated_at = now()
  where id = v_link.id;

  return jsonb_build_object('ok', true, 'inserted', true, 'photoId', v_photo.id);
exception
  when unique_violation then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'duplicate');
end;
$$;

revoke all on function public.companycam_photo_target(text, text) from public;
grant execute on function public.companycam_photo_target(text, text) to anon, authenticated, service_role;

revoke all on function public.companycam_store_photo(text, text, text, text, text, text, date) from public;
grant execute on function public.companycam_store_photo(text, text, text, text, text, text, date) to anon, authenticated, service_role;

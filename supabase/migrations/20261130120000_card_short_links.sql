-- Digital cards live at /c/{short}. The short is the person's card slug
-- (first.last) and is unique across Truss, not just inside one company.
-- Older /{company}/card/{short} links still resolve and the app redirects them.
-- Safe to re-run.

alter table public.team_members
  add column if not exists card_slug_aliases text not null default '';

create or replace function public.next_person_card_slug(
  p_company uuid,
  p_desired text,
  p_exclude uuid default null
)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  base text;
  candidate text;
  n integer := 2;
begin
  -- p_company stays in the signature so existing callers keep working.
  -- The short link no longer includes the company, so the slug is global.
  base := public.normalize_person_card_slug(p_desired);
  candidate := base;
  loop
    if not exists (
      select 1
      from public.team_members tm
      where (p_exclude is null or tm.id is distinct from p_exclude)
        and (
          lower(tm.card_slug) = candidate
          or exists (
            select 1
            from unnest(string_to_array(coalesce(tm.card_slug_aliases, ''), ',')) as alias
            where btrim(alias) <> ''
              and lower(btrim(alias)) = candidate
          )
        )
    ) then
      return candidate;
    end if;
    candidate := left(base, 56) || '-' || n::text;
    n := n + 1;
  end loop;
end;
$$;

-- When two companies already share a first.last, keep the earliest
-- unlocked seat and suffix the rest. A locked seat does not hold the
-- public short. The old slug is saved as an alias so a printed
-- /{company}/card/{old} link still finds them.
do $$
declare
  r record;
  new_slug text;
  old_slug text;
  aliases text;
begin
  for r in
    select tm.id, tm.company_id, tm.card_slug, tm.card_slug_aliases
    from public.team_members tm
    join (
      select lower(card_slug) as slug
      from public.team_members
      where btrim(card_slug) <> ''
      group by lower(card_slug)
      having count(*) > 1
    ) dups on lower(tm.card_slug) = dups.slug
    where tm.id not in (
      select distinct on (lower(card_slug)) id
      from public.team_members
      where btrim(card_slug) <> ''
      order by lower(card_slug), locked, created_at, id
    )
    order by tm.created_at, tm.id
  loop
    new_slug := public.next_person_card_slug(r.company_id, r.card_slug, r.id);
    old_slug := lower(btrim(r.card_slug));
    aliases := btrim(coalesce(r.card_slug_aliases, ''));
    if old_slug <> '' and old_slug is distinct from new_slug and not exists (
      select 1
      from unnest(string_to_array(aliases, ',')) as alias
      where lower(btrim(alias)) = old_slug
    ) then
      aliases := case when aliases = '' then old_slug else aliases || ',' || old_slug end;
    end if;
    update public.team_members
    set card_slug = new_slug,
        card_slug_aliases = aliases
    where id = r.id;
  end loop;
end $$;

drop index if exists public.team_members_card_slug_uidx;
create unique index team_members_card_slug_uidx
  on public.team_members (lower(card_slug))
  where card_slug <> '';

create or replace function public.team_members_mint_card_slug()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  desired text;
begin
  desired := nullif(trim(coalesce(new.card_slug, '')), '');
  if desired is null then
    new.card_slug := public.next_person_card_slug(
      new.company_id,
      public.person_card_slug_from_name(new.name),
      new.id
    );
  else
    new.card_slug := public.normalize_person_card_slug(desired);
  end if;

  if exists (
    select 1
    from public.team_members tm
    where tm.id is distinct from new.id
      and (
        lower(tm.card_slug) = lower(new.card_slug)
        or exists (
          select 1
          from unnest(string_to_array(coalesce(tm.card_slug_aliases, ''), ',')) as alias
          where btrim(alias) <> ''
            and lower(btrim(alias)) = lower(new.card_slug)
        )
      )
  ) then
    raise exception 'card_slug already in use'
      using errcode = '23505';
  end if;

  return new;
end;
$$;

create or replace function public.shared_card_by_short(p_short text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company public.companies%rowtype;
  v_staff public.team_members%rowtype;
  v_short text;
  v_company_json jsonb;
  v_default_review text := '';
  v_review text := '';
  v_matches bigint;
begin
  v_short := lower(trim(coalesce(p_short, '')));
  if v_short = '' then
    return null;
  end if;

  select count(*) into v_matches
  from public.team_members
  where lower(card_slug) = v_short;
  if v_matches <> 1 then
    return null;
  end if;

  select * into v_staff
  from public.team_members
  where lower(card_slug) = v_short
  limit 1;

  select * into v_company
  from public.companies
  where id = v_staff.company_id
  limit 1;
  if not found then
    return null;
  end if;

  select coalesce(review_url, '') into v_default_review
  from public.google_locations
  where company_id = v_company.id and is_default
  limit 1;
  v_default_review := coalesce(v_default_review, '');

  v_company_json := jsonb_build_object(
    'name', v_company.name,
    'phone', coalesce(v_company.phone, ''),
    'email', coalesce(v_company.email, ''),
    'website', coalesce(v_company.website, ''),
    'street', coalesce(v_company.street, ''),
    'city', coalesce(v_company.city, ''),
    'state', coalesce(v_company.state, ''),
    'postalCode', coalesce(v_company.postal_code, ''),
    'logoUrl', coalesce(v_company.logo_url, ''),
    'logoStoragePath', coalesce(v_company.logo_storage_path, ''),
    'cardLogoUrl', coalesce(v_company.card_logo_url, ''),
    'cardLogoStoragePath', coalesce(v_company.card_logo_storage_path, ''),
    'cardHeaderUrl', coalesce(v_company.card_header_url, ''),
    'cardHeaderStoragePath', coalesce(v_company.card_header_storage_path, ''),
    'googleReviewUrl', v_default_review,
    'paymentVenmo', coalesce(v_company.payment_venmo, ''),
    'paymentZelle', coalesce(v_company.payment_zelle, ''),
    'paymentCashapp', coalesce(v_company.payment_cashapp, ''),
    'paymentPaypal', coalesce(v_company.payment_paypal, ''),
    'paymentNote', coalesce(v_company.payment_note, ''),
    'socialFacebook', coalesce(v_company.social_facebook, ''),
    'socialInstagram', coalesce(v_company.social_instagram, ''),
    'socialYoutube', coalesce(v_company.social_youtube, ''),
    'socialLinkedin', coalesce(v_company.social_linkedin, ''),
    'socialTiktok', coalesce(v_company.social_tiktok, ''),
    'slug', v_company.slug
  );

  if coalesce(v_staff.locked, false) then
    return jsonb_build_object(
      'available', false,
      'company', v_company_json,
      'person', null
    );
  end if;

  if v_staff.google_location_id is not null then
    select coalesce(review_url, '') into v_review
    from public.google_locations
    where id = v_staff.google_location_id
    limit 1;
  end if;
  v_review := coalesce(nullif(trim(coalesce(v_review, '')), ''), v_default_review);

  return jsonb_build_object(
    'available', true,
    'company', v_company_json,
    'person', jsonb_build_object(
      'name', v_staff.name,
      'title', coalesce(v_staff.title, ''),
      'initials', coalesce(
        nullif(v_staff.initials, ''),
        upper(left(v_staff.name, 2))
      ),
      'email', coalesce(v_staff.email, ''),
      'phone', coalesce(v_staff.phone, ''),
      'photoUrl', coalesce(v_staff.photo_url, ''),
      'photoStoragePath', coalesce(v_staff.photo_storage_path, ''),
      'cardHeaderUrl', coalesce(v_staff.card_header_url, ''),
      'cardHeaderStoragePath', coalesce(v_staff.card_header_storage_path, ''),
      'googleReviewUrl', v_review,
      'cardSlug', v_staff.card_slug
    )
  );
end;
$$;

alter function public.shared_card_by_short(text) owner to postgres;
revoke all on function public.shared_card_by_short(text) from public;
grant execute on function public.shared_card_by_short(text) to anon, authenticated;

create or replace function public.resolve_card_alias_by_short(p_short text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_short text;
  v_count bigint;
  v_slug text;
begin
  v_short := lower(btrim(coalesce(p_short, '')));
  if v_short = '' then
    return null;
  end if;

  -- A live slug owns /c/{short}, including a locked seat.
  if exists (
    select 1
    from public.team_members tm
    where lower(tm.card_slug) = v_short
  ) then
    return null;
  end if;

  select count(*), min(tm.card_slug)
    into v_count, v_slug
  from public.team_members tm
  where btrim(coalesce(tm.card_slug_aliases, '')) <> ''
    and exists (
      select 1
      from unnest(string_to_array(tm.card_slug_aliases, ',')) as alias
      where lower(btrim(alias)) = v_short
    );

  if v_count = 1 then
    return v_slug;
  end if;
  return null;
end;
$$;

alter function public.resolve_card_alias_by_short(text) owner to postgres;
revoke all on function public.resolve_card_alias_by_short(text) from public;
grant execute on function public.resolve_card_alias_by_short(text) to anon, authenticated;

create or replace function public.resolve_card_alias(p_company text, p_person text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select tm.card_slug
  from public.companies c
  join public.team_members tm on tm.company_id = c.id
  where lower(c.slug) = lower(btrim(p_company))
    and btrim(coalesce(tm.card_slug_aliases, '')) <> ''
    and exists (
      select 1
      from unnest(string_to_array(tm.card_slug_aliases, ',')) as alias
      where lower(btrim(alias)) = lower(btrim(p_person))
    )
  limit 1;
$$;

alter function public.resolve_card_alias(text, text) owner to postgres;
revoke all on function public.resolve_card_alias(text, text) from public;
grant execute on function public.resolve_card_alias(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- The parts of a Supabase project that the migrations expect, for a plain Postgres test database.
create schema auth; create schema storage; create schema extensions; create schema if not exists realtime;
do $$ begin create role anon; create role authenticated; create role service_role bypassrls; create role supabase_auth_admin; exception when duplicate_object then null; end $$;
create extension if not exists pgcrypto schema extensions;
create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}', encrypted_password text, email_confirmed_at timestamptz, phone text, created_at timestamptz default now(), updated_at timestamptz default now(), last_sign_in_at timestamptz, aud text, role text, instance_id uuid, confirmation_token text, recovery_token text, email_change_token_new text, email_change text);
create table auth.identities(id uuid default gen_random_uuid(), user_id uuid, provider text, provider_id text, identity_data jsonb, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_setting('request.jwt.claim.role',true) $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create table storage.buckets(id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb, created_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name,'/') $$;
create publication supabase_realtime;
grant usage on schema auth, public, storage, extensions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

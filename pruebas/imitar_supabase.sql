-- Lo mínimo de Supabase para probar en un Postgres local.
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; grant usage on schema auth, public to anon, authenticated;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, encrypted_password text, raw_app_meta_data jsonb not null default '{}');
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, provider text);
create table auth.sessions (id uuid primary key default gen_random_uuid(), ip inet, user_id uuid references auth.users(id) on delete cascade);
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub','')::uuid $$;
alter default privileges in schema public grant execute on functions to anon, authenticated;
create schema storage; grant usage on schema storage to authenticated, service_role;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner_id text, metadata jsonb, unique (bucket_id, name));
alter table storage.objects enable row level security; grant select, insert, delete on storage.objects to authenticated;

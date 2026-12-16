-- Empty disposable PostgreSQL instance only.
create role authenticated;
create role anon;
create schema auth;
create table auth.users (id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean default false);
create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub',true)::uuid$$;
create table public.player_settings(id uuid primary key,user_id uuid,is_approved boolean default true);
create table public.blocked_users(user_id uuid,is_active boolean);
create table public.feature_flags(flag_key text,is_enabled boolean,flag_value text);

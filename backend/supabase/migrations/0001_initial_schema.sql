-- ==============================================================================
-- hibla Initial PostgreSQL Schema, RLS Policies, and Private Storage Setup
-- Run in Supabase SQL Editor (idempotent; safe to re-run).
-- ==============================================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------------------
-- 1. Tables
-- ------------------------------------------------------------------------------

create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    anonymized_code text unique,
    sex text check (sex in ('male', 'female')),
    created_at timestamptz not null default now()
);

create table if not exists public.hair_scans (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    image_paths_json jsonb not null default '{}'::jsonb,
    scan_glb_path text,
    detected_face_shape text,
    detected_hair_type text,
    detected_hair_color_hex text,
    concern_scores_json jsonb not null default '{}'::jsonb,
    calibration_method text check (calibration_method in ('tape_measure', 'reference_card', 'both')),
    measured_length_cm numeric(6,2) check (measured_length_cm >= 0.5 and measured_length_cm <= 150.0),
    created_at timestamptz not null default now()
);

create table if not exists public.length_measurements (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    scan_id uuid references public.hair_scans(id) on delete set null,
    visit_date date not null,
    length_cm numeric(6,2) not null check (length_cm >= 0.5 and length_cm <= 150.0),
    length_inches numeric(5,2) not null check (length_inches >= 0.2 and length_inches <= 60.0),
    calibration_method text not null check (calibration_method in ('tape_measure', 'reference_card', 'both')),
    condition_notes text not null default 'healthy',
    trim_removed_cm numeric(5,2) not null default 0 check (trim_removed_cm >= 0 and trim_removed_cm <= 120.0),
    created_at timestamptz not null default now()
);

create table if not exists public.donation_plans (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null unique references auth.users(id) on delete cascade,
    mode text not null default 'none' check (mode in ('donation', 'selling', 'none')),
    organization text check (organization in ('hair_for_hope_ph', 'strand_up_for_cancer', 'custom')),
    target_length_inches numeric(5,2) check (target_length_inches >= 0 and target_length_inches <= 40.0),
    is_eligible boolean not null default false,
    predicted_months_remaining numeric(6,2) check (predicted_months_remaining >= 0),
    consent_acknowledged boolean not null default false,
    updated_at timestamptz not null default now()
);

create table if not exists public.visits (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    scan_id uuid references public.hair_scans(id) on delete set null,
    is_synthetic boolean not null default false,
    pre_cut_length_cm numeric(6,2) not null check (pre_cut_length_cm >= 1.0 and pre_cut_length_cm <= 150.0),
    hair_density_level text not null check (hair_density_level in ('low', 'medium', 'high')),
    hair_texture text not null check (hair_texture in ('straight', 'wavy', 'curly', 'kinky')),
    chosen_cut_type text not null check (chosen_cut_type in ('trim', 'layered', 'bob', 'fade', 'taper', 'full_cut')),
    length_removed_cm numeric(5,2) not null check (length_removed_cm >= 0.2 and length_removed_cm <= 120.0),
    wet_or_dry text not null default 'dry' check (wet_or_dry in ('dry', 'air_dried_post_cut')),
    predicted_weight_g numeric(7,2) check (predicted_weight_g >= 0),
    actual_weight_g numeric(7,2) check (actual_weight_g >= 0),
    visit_date timestamptz not null default now(),
    notes text
);

create table if not exists public.ml_evaluations (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users(id) on delete set null,
    module_name text not null,
    model_version text not null,
    dataset_split text not null,
    metrics_json jsonb not null default '{}'::jsonb,
    evaluated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------------------
-- 2. Indexes
-- ------------------------------------------------------------------------------

create index if not exists idx_hair_scans_user_created
    on public.hair_scans (user_id, created_at desc);

create index if not exists idx_length_measurements_user_visit_date
    on public.length_measurements (user_id, visit_date desc);

create index if not exists idx_visits_user_visit_date
    on public.visits (user_id, visit_date desc);

create index if not exists idx_ml_evaluations_module_evaluated
    on public.ml_evaluations (module_name, evaluated_at desc);

-- ------------------------------------------------------------------------------
-- 3. Auto-Provision Profile on Auth Signup
-- ------------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.profiles (id)
    values (new.id)
    on conflict (id) do nothing;
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row
    execute function public.handle_new_user();

-- ------------------------------------------------------------------------------
-- 4. Row Level Security (RLS) on All Application Tables
-- ------------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.hair_scans enable row level security;
alter table public.length_measurements enable row level security;
alter table public.donation_plans enable row level security;
alter table public.visits enable row level security;
alter table public.ml_evaluations enable row level security;

-- profiles (ownership by id)
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
    on public.profiles for select to authenticated
    using (auth.uid() = id);

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own
    on public.profiles for insert to authenticated
    with check (auth.uid() = id);

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own
    on public.profiles for update to authenticated
    using (auth.uid() = id)
    with check (auth.uid() = id);

drop policy if exists profiles_delete_own on public.profiles;
create policy profiles_delete_own
    on public.profiles for delete to authenticated
    using (auth.uid() = id);

-- hair_scans (ownership by user_id)
drop policy if exists hair_scans_select_own on public.hair_scans;
create policy hair_scans_select_own
    on public.hair_scans for select to authenticated
    using (auth.uid() = user_id);

drop policy if exists hair_scans_insert_own on public.hair_scans;
create policy hair_scans_insert_own
    on public.hair_scans for insert to authenticated
    with check (auth.uid() = user_id);

drop policy if exists hair_scans_update_own on public.hair_scans;
create policy hair_scans_update_own
    on public.hair_scans for update to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

drop policy if exists hair_scans_delete_own on public.hair_scans;
create policy hair_scans_delete_own
    on public.hair_scans for delete to authenticated
    using (auth.uid() = user_id);

-- length_measurements (ownership by user_id)
drop policy if exists length_measurements_select_own on public.length_measurements;
create policy length_measurements_select_own
    on public.length_measurements for select to authenticated
    using (auth.uid() = user_id);

drop policy if exists length_measurements_insert_own on public.length_measurements;
create policy length_measurements_insert_own
    on public.length_measurements for insert to authenticated
    with check (auth.uid() = user_id);

drop policy if exists length_measurements_update_own on public.length_measurements;
create policy length_measurements_update_own
    on public.length_measurements for update to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

drop policy if exists length_measurements_delete_own on public.length_measurements;
create policy length_measurements_delete_own
    on public.length_measurements for delete to authenticated
    using (auth.uid() = user_id);

-- donation_plans (ownership by user_id)
drop policy if exists donation_plans_select_own on public.donation_plans;
create policy donation_plans_select_own
    on public.donation_plans for select to authenticated
    using (auth.uid() = user_id);

drop policy if exists donation_plans_insert_own on public.donation_plans;
create policy donation_plans_insert_own
    on public.donation_plans for insert to authenticated
    with check (auth.uid() = user_id);

drop policy if exists donation_plans_update_own on public.donation_plans;
create policy donation_plans_update_own
    on public.donation_plans for update to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

drop policy if exists donation_plans_delete_own on public.donation_plans;
create policy donation_plans_delete_own
    on public.donation_plans for delete to authenticated
    using (auth.uid() = user_id);

-- visits (ownership by user_id)
drop policy if exists visits_select_own on public.visits;
create policy visits_select_own
    on public.visits for select to authenticated
    using (auth.uid() = user_id);

drop policy if exists visits_insert_own on public.visits;
create policy visits_insert_own
    on public.visits for insert to authenticated
    with check (auth.uid() = user_id);

drop policy if exists visits_update_own on public.visits;
create policy visits_update_own
    on public.visits for update to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

drop policy if exists visits_delete_own on public.visits;
create policy visits_delete_own
    on public.visits for delete to authenticated
    using (auth.uid() = user_id);

-- ml_evaluations (authenticated read; write via service_role or owning user)
drop policy if exists ml_evaluations_select_authenticated on public.ml_evaluations;
create policy ml_evaluations_select_authenticated
    on public.ml_evaluations for select to authenticated
    using (true);

drop policy if exists ml_evaluations_insert_own on public.ml_evaluations;
create policy ml_evaluations_insert_own
    on public.ml_evaluations for insert to authenticated
    with check (auth.uid() = user_id);

drop policy if exists ml_evaluations_update_own on public.ml_evaluations;
create policy ml_evaluations_update_own
    on public.ml_evaluations for update to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

drop policy if exists ml_evaluations_delete_own on public.ml_evaluations;
create policy ml_evaluations_delete_own
    on public.ml_evaluations for delete to authenticated
    using (auth.uid() = user_id);

-- ------------------------------------------------------------------------------
-- 5. Private Storage Bucket & Path-Scoped RLS (`hair-scans`)
-- ------------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('hair-scans', 'hair-scans', false)
on conflict (id) do nothing;

drop policy if exists hair_scans_storage_select_own on storage.objects;
create policy hair_scans_storage_select_own
    on storage.objects for select to authenticated
    using (
        bucket_id = 'hair-scans'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists hair_scans_storage_insert_own on storage.objects;
create policy hair_scans_storage_insert_own
    on storage.objects for insert to authenticated
    with check (
        bucket_id = 'hair-scans'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists hair_scans_storage_update_own on storage.objects;
create policy hair_scans_storage_update_own
    on storage.objects for update to authenticated
    using (
        bucket_id = 'hair-scans'
        and (storage.foldername(name))[1] = auth.uid()::text
    )
    with check (
        bucket_id = 'hair-scans'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists hair_scans_storage_delete_own on storage.objects;
create policy hair_scans_storage_delete_own
    on storage.objects for delete to authenticated
    using (
        bucket_id = 'hair-scans'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

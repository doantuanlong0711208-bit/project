-- ============================================================================
-- DỌC MIỀN ĐẤT NƯỚC — LƯỢC ĐỒ CƠ SỞ DỮ LIỆU SUPABASE (ĐA TÀI KHOẢN + ADMIN)
-- Hướng dẫn: Mở Supabase Dashboard -> SQL Editor -> New Query -> Dán & bấm Run
-- ============================================================================

-- 1. Bảng Tài khoản Đa người dùng & Phân quyền (member / admin)
create table if not exists public.user_accounts (
  id text primary key,
  username text unique not null,
  name text not null,
  city text default 'Việt Nam',
  vehicle text default 'Xe số đường đèo',
  avatar text default '🧭',
  role text not null default 'member' check (role in ('member', 'admin')),
  status text not null default 'active' check (status in ('active', 'locked')),
  salt text not null,
  password_hash text not null,
  conquered_routes jsonb not null default '[]'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_user_accounts_username on public.user_accounts (username);

-- 2. Bảng Đánh giá & Kinh nghiệm thực địa theo từng cung đường
create table if not exists public.route_reviews (
  id text primary key,
  route_id text not null,
  author text not null,
  rank text default 'Phượt Thủ Việt Nam',
  vehicle text default 'Xe máy',
  rating integer default 5 check (rating between 1 and 5),
  topic text default '⚠️ Kinh nghiệm đường đèo',
  note text not null,
  likes integer default 1,
  created_at timestamptz default now()
);

create index if not exists idx_route_reviews_route_id on public.route_reviews (route_id, created_at desc);

-- 3. Bảng Kênh Chat Cộng Đồng Phượt Thủ (4 kênh thời gian thực)
create table if not exists public.community_chat (
  id text primary key,
  channel_id text not null default 'toan-quoc',
  author text not null,
  rank text default 'Phượt Thủ Việt Nam',
  avatar text default '🏍️',
  tag text default '⚠️ Cảnh báo đèo',
  route_id text,
  route_name text,
  text text not null,
  likes integer default 1,
  created_at timestamptz default now()
);

create index if not exists idx_community_chat_channel on public.community_chat (channel_id, created_at desc);

-- 4. Bảng Hộ chiếu Phượt thủ
create table if not exists public.user_passports (
  passport_id text primary key,
  name text not null,
  city text default 'Việt Nam',
  vehicle text default 'Xe máy',
  avatar text default '🧭',
  conquered_routes jsonb not null default '[]'::jsonb,
  updated_at timestamptz default now()
);

-- Bật Row Level Security (RLS)
alter table public.user_accounts enable row level security;
alter table public.route_reviews enable row level security;
alter table public.community_chat enable row level security;
alter table public.user_passports enable row level security;

drop policy if exists "Public read user_accounts" on public.user_accounts;
create policy "Public read user_accounts" on public.user_accounts for select using (true);
drop policy if exists "Public insert user_accounts" on public.user_accounts;
create policy "Public insert user_accounts" on public.user_accounts for insert with check (true);
drop policy if exists "Public update user_accounts" on public.user_accounts;
create policy "Public update user_accounts" on public.user_accounts for update using (true);
drop policy if exists "Public delete user_accounts" on public.user_accounts;
create policy "Public delete user_accounts" on public.user_accounts for delete using (true);

drop policy if exists "Public read route_reviews" on public.route_reviews;
create policy "Public read route_reviews" on public.route_reviews for select using (true);
drop policy if exists "Public insert route_reviews" on public.route_reviews;
create policy "Public insert route_reviews" on public.route_reviews for insert with check (true);
drop policy if exists "Public delete route_reviews" on public.route_reviews;
create policy "Public delete route_reviews" on public.route_reviews for delete using (true);

drop policy if exists "Public read community_chat" on public.community_chat;
create policy "Public read community_chat" on public.community_chat for select using (true);
drop policy if exists "Public insert community_chat" on public.community_chat;
create policy "Public insert community_chat" on public.community_chat for insert with check (true);
drop policy if exists "Public delete community_chat" on public.community_chat;
create policy "Public delete community_chat" on public.community_chat for delete using (true);

drop policy if exists "Public read user_passports" on public.user_passports;
create policy "Public read user_passports" on public.user_passports for select using (true);
drop policy if exists "Public upsert user_passports" on public.user_passports;
create policy "Public upsert user_passports" on public.user_passports for insert with check (true);
drop policy if exists "Public update user_passports" on public.user_passports;
create policy "Public update user_passports" on public.user_passports for update using (true);

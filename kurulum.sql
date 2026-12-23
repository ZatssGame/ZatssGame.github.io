-- =========================================================
--  ZatssGame — Supabase veritabanı kurulumu
--  ---------------------------------------------------------
--  NASIL ÇALIŞTIRILIR:
--  Supabase panelinde  SQL Editor  →  New query  →
--  bu dosyanın tamamını yapıştır  →  Run.
--  Tek seferde tüm tablolar ve güvenlik kuralları kurulur.
--  Tekrar çalıştırmak zararsızdır.
-- =========================================================

-- ---------------------------------------------------------
-- 1) PROFİLLER
-- Kullanıcı adı, avatar rengi ve oyun süresi burada tutulur.
-- ---------------------------------------------------------
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  display_name  text not null default 'Oyuncu',
  color         text default '#8b7bff',
  total_seconds integer not null default 0,
  created_at    timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles okunabilir" on public.profiles;
create policy "profiles okunabilir"
  on public.profiles for select using (true);

drop policy if exists "profil sahibi guncelleyebilir" on public.profiles;
create policy "profil sahibi guncelleyebilir"
  on public.profiles for update using (auth.uid() = id);

drop policy if exists "profil sahibi ekleyebilir" on public.profiles;
create policy "profil sahibi ekleyebilir"
  on public.profiles for insert with check (auth.uid() = id);

-- Yeni üye kaydolduğunda otomatik profil oluştur
create or replace function public.zg_yeni_profil()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1), 'Oyuncu')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists zg_profil_olustur on auth.users;
create trigger zg_profil_olustur
  after insert on auth.users
  for each row execute function public.zg_yeni_profil();

-- ---------------------------------------------------------
-- 2) SKORLAR
-- Her oyun turu: skor, ulaşılan dalga ve oynanan süre.
-- ---------------------------------------------------------
create table if not exists public.scores (
  id               bigserial primary key,
  user_id          uuid not null references auth.users(id) on delete cascade,
  game_slug        text not null default 'son-kale',
  score            integer not null default 0,
  wave             integer not null default 0,
  duration_seconds integer not null default 0,
  created_at       timestamptz not null default now()
);

create index if not exists scores_created_idx on public.scores (created_at desc);
create index if not exists scores_user_idx    on public.scores (user_id);

alter table public.scores enable row level security;

drop policy if exists "skorlar herkese acik" on public.scores;
create policy "skorlar herkese acik"
  on public.scores for select using (true);

drop policy if exists "kendi skorunu ekleyebilir" on public.scores;
create policy "kendi skorunu ekleyebilir"
  on public.scores for insert with check (auth.uid() = user_id);

-- ---------------------------------------------------------
-- 3) SOHBET MESAJLARI
-- ---------------------------------------------------------
create table if not exists public.chat_messages (
  id           bigserial primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  display_name text not null,
  body         text not null check (char_length(body) between 1 and 300),
  created_at   timestamptz not null default now()
);

create index if not exists chat_messages_created_idx on public.chat_messages (created_at desc);

alter table public.chat_messages enable row level security;

drop policy if exists "mesajlar okunabilir" on public.chat_messages;
create policy "mesajlar okunabilir"
  on public.chat_messages for select using (true);

drop policy if exists "uye mesaj yazabilir" on public.chat_messages;
create policy "uye mesaj yazabilir"
  on public.chat_messages for insert with check (auth.uid() = user_id);

-- ---------------------------------------------------------
-- 4) ODADAKİ OYUNCU KONUMLARI
-- Her üyenin tek satırı olur; konum değiştikçe güncellenir.
-- ---------------------------------------------------------
create table if not exists public.chat_presence (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Oyuncu',
  x            integer not null default 0,
  y            integer not null default 0,
  color        text default '#8b7bff',
  updated_at   timestamptz not null default now()
);

alter table public.chat_presence enable row level security;

drop policy if exists "konumlar okunabilir" on public.chat_presence;
create policy "konumlar okunabilir"
  on public.chat_presence for select using (true);

drop policy if exists "kendi konumunu yazabilir" on public.chat_presence;
create policy "kendi konumunu yazabilir"
  on public.chat_presence for insert with check (auth.uid() = user_id);

drop policy if exists "kendi konumunu guncelleyebilir" on public.chat_presence;
create policy "kendi konumunu guncelleyebilir"
  on public.chat_presence for update using (auth.uid() = user_id);

drop policy if exists "kendi konumunu silebilir" on public.chat_presence;
create policy "kendi konumunu silebilir"
  on public.chat_presence for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------
-- 5) HABERLER
-- Anasayfadaki Haberler ve Gündem bölümü buradan beslenir.
-- ---------------------------------------------------------
create table if not exists public.news (
  id         bigserial primary key,
  title      text not null,
  body       text not null,
  tag        text default 'Haber',
  pinned     boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.news enable row level security;

drop policy if exists "haberler okunabilir" on public.news;
create policy "haberler okunabilir"
  on public.news for select using (true);

-- ---------------------------------------------------------
-- 6) OYUNLAR
-- Oyun kütüphanesi: yeni oyun eklemek için buraya bir satır.
-- ---------------------------------------------------------
create table if not exists public.games (
  slug       text primary key,
  title      text not null,
  tagline    text default '',
  badge      text default '',
  status     text not null default 'soon',   -- 'playable' veya 'soon'
  cover      text default '',
  url        text default '',
  sort_order integer not null default 100,
  created_at timestamptz not null default now()
);

alter table public.games enable row level security;

drop policy if exists "oyunlar okunabilir" on public.games;
create policy "oyunlar okunabilir"
  on public.games for select using (true);

-- ---------------------------------------------------------
-- 7) BAŞLANGIÇ İÇERİĞİ
-- ---------------------------------------------------------
insert into public.games (slug, title, tagline, badge, status, url, sort_order) values
  ('son-kale', 'Son Kale: Zombi Savunma',
   'Ormanın ortasında bir sığınak. Dalgalar halinde gelen sürüyü durdur, savunmanı kur, ayakta kal.',
   'Yeni', 'playable', 'oyun/son-kale.html', 10),
  ('kule-hatti', 'Kule Hattı',
   'Kaynak topla, hattını kur, düşman konvoyunu geçirmeden durdur. Kış temasıyla geliyor.',
   'Yapımda', 'soon', '', 20),
  ('kizil-vadi', 'Kızıl Vadi',
   'Hızlı tempolu hayatta kalma. Kısıtlı cephane, sınırlı ışık, tek çıkış yolu.',
   'Fikir', 'soon', '', 30)
on conflict (slug) do nothing;

insert into public.news (title, body, tag, pinned) values
  ('Son Kale: Zombi Savunma yayında',
   'İlk oyunumuz tarayıcıdan oynanabilir durumda. Orman temalı harita, altı zombi türü, altı yapı ve komutan saldırıları ile geldi. Geri bildirimlerinizi Discord üzerinden bekliyoruz.',
   'Duyuru', true),
  ('Canlı sohbet odası açıldı',
   'Üyeler artık aynı alanda buluşup WASD ile gezinebiliyor. Yakınlık sohbeti sayesinde sadece yanındakiler mesajını görüyor.',
   'Topluluk', false),
  ('Haftalık turnuva başlıyor',
   'Cumartesi 21:00''de Discord''da buluşuyoruz. En yüksek dalgaya ulaşan oyuncu sıralama tablosunun zirvesine yazılıyor.',
   'Etkinlik', false)
on conflict do nothing;

-- ---------------------------------------------------------
-- 8) GERÇEK ZAMANLI YAYIN
-- Sohbetin ve konumların canlı akması için gerekli.
-- ---------------------------------------------------------
alter publication supabase_realtime add table public.chat_messages;
alter publication supabase_realtime add table public.chat_presence;

-- =========================================================
--  KURULUM TAMAM.
--  Kontrol: Table Editor'de profiles, scores, chat_messages,
--  chat_presence, news ve games tablolarını görmelisin.
-- =========================================================

-- =========================================================
--  ZatssGame — EK KURULUM: forum, yönetici yetkisi, dosya yükleme
--  ---------------------------------------------------------
--  NASIL ÇALIŞTIRILIR:
--  Supabase panelinde  SQL Editor  →  New query  →
--  bu dosyanın tamamını yapıştır  →  Run.
--  Tekrar çalıştırmak zararsızdır.
--
--  ÖNEMLİ: Çalıştırdıktan sonra en altta "YÖNETİCİ YAPMA" bölümünde
--  kendi e-posta adresini yazıp o sorguyu ayrıca çalıştır.
-- =========================================================

-- ---------------------------------------------------------
-- 1) YÖNETİCİ ALANI
-- profiles tablosuna is_admin sütunu eklenir.
-- ---------------------------------------------------------
alter table public.profiles
  add column if not exists is_admin boolean not null default false;

-- ---------------------------------------------------------
-- 2) YÖNETİCİ Mİ? yardımcı fonksiyonu
-- Güvenlik kurallarında kullanılır.
-- ---------------------------------------------------------
create or replace function public.zg_is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

-- ---------------------------------------------------------
-- 3) İÇERİK TABLOLARINA YAZMA YETKİSİ (yöneticiye özel)
-- ---------------------------------------------------------
-- HABERLER
drop policy if exists "haberleri yonetici ekler"   on public.news;
create policy "haberleri yonetici ekler"
  on public.news for insert with check (public.zg_is_admin());

drop policy if exists "haberleri yonetici gunceller" on public.news;
create policy "haberleri yonetici gunceller"
  on public.news for update using (public.zg_is_admin());

drop policy if exists "haberleri yonetici siler" on public.news;
create policy "haberleri yonetici siler"
  on public.news for delete using (public.zg_is_admin());

-- OYUNLAR
drop policy if exists "oyunlari yonetici ekler" on public.games;
create policy "oyunlari yonetici ekler"
  on public.games for insert with check (public.zg_is_admin());

drop policy if exists "oyunlari yonetici gunceller" on public.games;
create policy "oyunlari yonetici gunceller"
  on public.games for update using (public.zg_is_admin());

drop policy if exists "oyunlari yonetici siler" on public.games;
create policy "oyunlari yonetici siler"
  on public.games for delete using (public.zg_is_admin());

-- SKORLAR: yönetici silebilir
drop policy if exists "skorlari yonetici siler" on public.scores;
create policy "skorlari yonetici siler"
  on public.scores for delete using (public.zg_is_admin());

-- SOHBET MESAJLARI: yönetici silebilir
drop policy if exists "mesajlari yonetici siler" on public.chat_messages;
create policy "mesajlari yonetici siler"
  on public.chat_messages for delete using (public.zg_is_admin());

-- PROFİLLER: yönetici tüm profilleri görebilir ve düzenleyebilir
drop policy if exists "profilleri yonetici gunceller" on public.profiles;
create policy "profilleri yonetici gunceller"
  on public.profiles for update using (public.zg_is_admin() or auth.uid() = id);

-- ---------------------------------------------------------
-- 4) FORUM — KONULAR
-- ---------------------------------------------------------
create table if not exists public.forum_threads (
  id          bigserial primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  title       text not null check (char_length(title) between 3 and 140),
  body        text not null check (char_length(body) between 1 and 5000),
  category    text not null default 'Genel',
  pinned      boolean not null default false,
  locked      boolean not null default false,
  reply_count integer not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists forum_threads_created_idx on public.forum_threads (created_at desc);
create index if not exists forum_threads_pinned_idx  on public.forum_threads (pinned desc, created_at desc);

alter table public.forum_threads enable row level security;

drop policy if exists "konular okunabilir" on public.forum_threads;
create policy "konular okunabilir"
  on public.forum_threads for select using (true);

drop policy if exists "uye konu acabilir" on public.forum_threads;
create policy "uye konu acabilir"
  on public.forum_threads for insert with check (auth.uid() = user_id);

drop policy if exists "konu sahibi guncelleyebilir" on public.forum_threads;
create policy "konu sahibi guncelleyebilir"
  on public.forum_threads for update using (auth.uid() = user_id or public.zg_is_admin());

drop policy if exists "konu sahibi silebilir" on public.forum_threads;
create policy "konu sahibi silebilir"
  on public.forum_threads for delete using (auth.uid() = user_id or public.zg_is_admin());

-- ---------------------------------------------------------
-- 5) FORUM — CEVAPLAR
-- ---------------------------------------------------------
create table if not exists public.forum_replies (
  id           bigserial primary key,
  thread_id    bigint not null references public.forum_threads(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  display_name text not null default 'Oyuncu',
  body         text not null check (char_length(body) between 1 and 5000),
  created_at   timestamptz not null default now()
);

create index if not exists forum_replies_thread_idx on public.forum_replies (thread_id, created_at);

alter table public.forum_replies enable row level security;

drop policy if exists "cevaplar okunabilir" on public.forum_replies;
create policy "cevaplar okunabilir"
  on public.forum_replies for select using (true);

drop policy if exists "uye cevap yazabilir" on public.forum_replies;
create policy "uye cevap yazabilir"
  on public.forum_replies for insert with check (auth.uid() = user_id);

drop policy if exists "cevabi sahibi silebilir" on public.forum_replies;
create policy "cevabi sahibi silebilir"
  on public.forum_replies for delete using (auth.uid() = user_id or public.zg_is_admin());

-- Konuya cevap gelince reply_count otomatik artsın
create or replace function public.zg_cevap_sayisi()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (tg_op = 'INSERT') then
    update public.forum_threads
       set reply_count = reply_count + 1
     where id = new.thread_id;
  elsif (tg_op = 'DELETE') then
    update public.forum_threads
       set reply_count = greatest(0, reply_count - 1)
     where id = old.thread_id;
  end if;
  return null;
end;
$$;

drop trigger if exists zg_cevap_sayaci on public.forum_replies;
create trigger zg_cevap_sayaci
  after insert or delete on public.forum_replies
  for each row execute function public.zg_cevap_sayisi();

-- ---------------------------------------------------------
-- 6) OYUN KAPAK RESİMLERİ (depolama alanı)
-- ---------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('kapaklar', 'kapaklar', true)
on conflict (id) do nothing;

drop policy if exists "kapaklar okunabilir" on storage.objects;
create policy "kapaklar okunabilir"
  on storage.objects for select
  using (bucket_id = 'kapaklar');

drop policy if exists "kapaklari yonetici yukler" on storage.objects;
create policy "kapaklari yonetici yukler"
  on storage.objects for insert
  with check (bucket_id = 'kapaklar' and public.zg_is_admin());

drop policy if exists "kapaklari yonetici siler" on storage.objects;
create policy "kapaklari yonetici siler"
  on storage.objects for delete
  using (bucket_id = 'kapaklar' and public.zg_is_admin());

-- ---------------------------------------------------------
-- 7) GERÇEK ZAMANLI YAYIN — forum için de aç
-- ---------------------------------------------------------
alter publication supabase_realtime add table public.forum_threads;
alter publication supabase_realtime add table public.forum_replies;

-- =========================================================
--  YÖNETİCİ YAPMA
--  ---------------------------------------------------------
--  Aşağıdaki satırda kendi e-posta adresini yaz, tek başına
--  seç ve Run et. Böylece yönetim paneline girebilirsin.
--  (Önce siteden normal bir kayıt oluşturmuş olman gerekir.)
-- =========================================================

-- update public.profiles
--    set is_admin = true
--  where id = (select id from auth.users where email = 'SENIN-EPOSTAN@ornek.com');

-- Kontrol: aşağıdaki satırı çalıştırınca listende kendini görmelisin
-- select id, display_name, is_admin from public.profiles order by created_at desc;

-- =========================================================
--  EK KURULUM TAMAM.
-- =========================================================

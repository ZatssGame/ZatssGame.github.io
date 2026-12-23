-- =========================================================
--  ZatssGame — SADAKAT, UNVAN ve PROFİL FOTOĞRAFI
--  ---------------------------------------------------------
--  NASIL ÇALIŞTIRILIR:
--  Supabase panelinde  SQL Editor  →  New query  →
--  bu dosyanın tamamını yapıştır  →  Run.
--  Tekrar çalıştırmak zararsızdır.
-- =========================================================

-- ---------------------------------------------------------
-- 1) PROFİL ALANLARI
-- Sadakat puanı, unvan ve profil fotoğrafı
-- ---------------------------------------------------------
alter table public.profiles
  add column if not exists loyalty integer not null default 0;

alter table public.profiles
  add column if not exists avatar_url text;

-- Kullanıcı hazır portrelerden birini seçtiyse dosya adı burada tutulur
alter table public.profiles
  add column if not exists avatar_preset text;

-- Unvan, puandan otomatik hesaplanır. Elle değiştirilemez.
create or replace function public.zg_unvan(puan integer)
returns text
language sql
immutable
as $$
  select case
    when puan >= 60000 then 'Efsane'
    when puan >= 35000 then 'Destan'
    when puan >= 20000 then 'Şampiyon'
    when puan >= 11000 then 'Usta'
    when puan >= 6000  then 'Kıdemli'
    when puan >= 3200  then 'Tecrübeli'
    when puan >= 1600  then 'Deneyimli'
    when puan >= 700   then 'Çırak'
    when puan >= 250   then 'Acemi'
    else 'Yeni'
  end;
$$;

-- ---------------------------------------------------------
-- 2) PUAN KURALLARI
-- Konu açmak: 25 puan · Cevap yazmak: 10 puan · Beğeni almak: 5 puan
-- Puan yalnızca sunucu tarafında eklenir, istemciden değiştirilemez.
-- ---------------------------------------------------------
create or replace function public.zg_puan_ekle(kullanici uuid, miktar integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
     set loyalty = greatest(0, loyalty + miktar)
   where id = kullanici;
end;
$$;

-- Forum konusu açılınca puan ver
create or replace function public.zg_konu_puani()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.zg_puan_ekle(new.user_id, 60);
  return new;
end;
$$;

drop trigger if exists zg_konu_puan on public.forum_threads;
create trigger zg_konu_puan
  after insert on public.forum_threads
  for each row execute function public.zg_konu_puani();

-- Forum cevabı yazılınca puan ver
create or replace function public.zg_cevap_puani()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.zg_puan_ekle(new.user_id, 25);
  return new;
end;
$$;

drop trigger if exists zg_cevap_puan on public.forum_replies;
create trigger zg_cevap_puan
  after insert on public.forum_replies
  for each row execute function public.zg_cevap_puani();

-- Sohbette mesaj yazınca puan ver (günde en fazla 30 mesaj puanı sayılır)
create table if not exists public.chat_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  gun     date not null default current_date,
  adet    integer not null default 0,
  primary key (user_id, gun)
);

alter table public.chat_daily enable row level security;

drop policy if exists "gunluk kayit sahibi" on public.chat_daily;
create policy "gunluk kayit sahibi"
  on public.chat_daily for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.zg_sohbet_puani()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  mevcut integer;
begin
  insert into public.chat_daily (user_id, gun, adet)
  values (new.user_id, current_date, 1)
  on conflict (user_id, gun) do update set adet = public.chat_daily.adet + 1;

  select adet into mevcut from public.chat_daily
   where user_id = new.user_id and gun = current_date;

  -- ilk 30 mesaj puan kazandırır, sonrası sohbet sayılır ama puan vermez
  if mevcut <= 30 then
    perform public.zg_puan_ekle(new.user_id, 5);
  end if;
  return new;
end;
$$;

drop trigger if exists zg_sohbet_puan on public.chat_messages;
create trigger zg_sohbet_puan
  after insert on public.chat_messages
  for each row execute function public.zg_sohbet_puani();

-- ---------------------------------------------------------
-- 3) BEĞENİ SİSTEMİ
-- Forum cevaplarını beğenme; beğenilen kişi puan kazanır.
-- ---------------------------------------------------------
create table if not exists public.forum_likes (
  id        bigserial primary key,
  reply_id  bigint not null references public.forum_replies(id) on delete cascade,
  user_id   uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (reply_id, user_id)
);

alter table public.forum_likes enable row level security;

drop policy if exists "begeniler okunabilir" on public.forum_likes;
create policy "begeniler okunabilir"
  on public.forum_likes for select using (true);

drop policy if exists "uye begenebilir" on public.forum_likes;
create policy "uye begenebilir"
  on public.forum_likes for insert with check (auth.uid() = user_id);

drop policy if exists "begeni geri alinabilir" on public.forum_likes;
create policy "begeni geri alinabilir"
  on public.forum_likes for delete using (auth.uid() = user_id);

-- Beğeni gelince cevap sahibine puan ver, geri alınınca düş
create or replace function public.zg_begeni_puani()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  sahip uuid;
begin
  if (tg_op = 'INSERT') then
    select user_id into sahip from public.forum_replies where id = new.reply_id;
    if sahip is not null and sahip <> new.user_id then
      perform public.zg_puan_ekle(sahip, 12);
    end if;
  elsif (tg_op = 'DELETE') then
    select user_id into sahip from public.forum_replies where id = old.reply_id;
    if sahip is not null and sahip <> old.user_id then
      perform public.zg_puan_ekle(sahip, -12);
    end if;
  end if;
  return null;
end;
$$;

drop trigger if exists zg_begeni_puan on public.forum_likes;
create trigger zg_begeni_puan
  after insert or delete on public.forum_likes
  for each row execute function public.zg_begeni_puani();

-- ---------------------------------------------------------
-- 4) SOHBET MESAJLARINA BEĞENİ (kalp)
-- ---------------------------------------------------------
alter table public.chat_messages
  add column if not exists likes integer not null default 0;

create table if not exists public.chat_likes (
  id         bigserial primary key,
  message_id bigint not null references public.chat_messages(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (message_id, user_id)
);

alter table public.chat_likes enable row level security;

drop policy if exists "sohbet begenileri okunabilir" on public.chat_likes;
create policy "sohbet begenileri okunabilir"
  on public.chat_likes for select using (true);

drop policy if exists "sohbet mesaji begenilebilir" on public.chat_likes;
create policy "sohbet mesaji begenilebilir"
  on public.chat_likes for insert with check (auth.uid() = user_id);

drop policy if exists "sohbet begenisi geri alinabilir" on public.chat_likes;
create policy "sohbet begenisi geri alinabilir"
  on public.chat_likes for delete using (auth.uid() = user_id);

create or replace function public.zg_sohbet_begeni_sayaci()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (tg_op = 'INSERT') then
    update public.chat_messages set likes = likes + 1 where id = new.message_id;
  elsif (tg_op = 'DELETE') then
    update public.chat_messages set likes = greatest(0, likes - 1) where id = old.message_id;
  end if;
  return null;
end;
$$;

drop trigger if exists zg_sohbet_begeni_sayac on public.chat_likes;
create trigger zg_sohbet_begeni_sayac
  after insert or delete on public.chat_likes
  for each row execute function public.zg_sohbet_begeni_sayaci();

-- ---------------------------------------------------------
-- 5) PROFİL FOTOĞRAFI DEPOSU
-- Üyelerin kendi yüklediği resimler burada saklanır.
-- ---------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('avatarlar', 'avatarlar', true)
on conflict (id) do nothing;

drop policy if exists "avatarlar okunabilir" on storage.objects;
create policy "avatarlar okunabilir"
  on storage.objects for select
  using (bucket_id = 'avatarlar');

-- Her üye yalnızca kendi klasörüne yükler: avatarlar/<kullanici-id>/dosya
drop policy if exists "kendi avatarini yukler" on storage.objects;
create policy "kendi avatarini yukler"
  on storage.objects for insert
  with check (
    bucket_id = 'avatarlar'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "kendi avatarini degistirir" on storage.objects;
create policy "kendi avatarini degistirir"
  on storage.objects for update
  using (bucket_id = 'avatarlar' and auth.uid()::text = (storage.foldername(name))[1]);

drop policy if exists "kendi avatarini siler" on storage.objects;
create policy "kendi avatarini siler"
  on storage.objects for delete
  using (bucket_id = 'avatarlar' and auth.uid()::text = (storage.foldername(name))[1]);

-- ---------------------------------------------------------
-- 6) LİDERLİK: sadakat sıralaması için yardımcı görünüm
-- ---------------------------------------------------------
create or replace view public.zg_sadakat_siralamasi as
  select id, display_name, loyalty, public.zg_unvan(loyalty) as unvan, avatar_url, avatar_preset
    from public.profiles
   order by loyalty desc;

-- =========================================================
--  SADAKAT KURULUMU TAMAM.
--
--  Puan kuralları:
--    Konu açmak        : +60
--    Cevap yazmak      : +25
--    Beğeni almak      : +12  (beğeni geri alınırsa düşer)
--    Sohbet mesajı     : +5   (günde ilk 30 mesaj puan sayılır)
--
--  Unvanlar (10 kademe) — yüksek rütbeler için uzun süre emek gerekir:
--    250+      Acemi
--    700+      Çırak
--    1.600+    Deneyimli
--    3.200+    Tecrübeli
--    6.000+    Kıdemli
--    11.000+   Usta
--    20.000+   Şampiyon
--    35.000+   Destan
--    60.000+   Efsane
--
--  Mevcut üyelerin puanlarını hesaplamak istersen:
--
--  update public.profiles p set loyalty = (
--    (select count(*)*60 from public.forum_threads where user_id = p.id) +
--    (select count(*)*25 from public.forum_replies where user_id = p.id)
--  );
-- =========================================================

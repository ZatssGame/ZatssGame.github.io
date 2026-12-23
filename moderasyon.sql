-- =========================================================
--  ZatssGame — MODERASYON KURULUMU
--  Susturma (mute), şikâyet (rapor) ve kelime filtresi altyapısı
--  ---------------------------------------------------------
--  NASIL ÇALIŞTIRILIR:
--  Supabase panelinde  SQL Editor  →  New query  →
--  bu dosyanın tamamını yapıştır  →  Run.
--  Tekrar çalıştırmak zararsızdır.
-- =========================================================


-- ---------------------------------------------------------
-- 0) ROL SİSTEMİ
-- 'owner' = sunucu sahibi (sen), 'admin' = yönetici, 'mod' = moderatör, 'user' = normal üye
-- ---------------------------------------------------------
alter table public.profiles
  add column if not exists role text not null default 'user';

-- is_admin alanını rol ile uyumlu tut (eski kayıtlar için)
update public.profiles
   set role = 'owner'
 where is_admin = true and (role is null or role = 'user');

-- Rol yardımcıları
create or replace function public.zg_rol()
returns text
language sql
security definer
set search_path = public
stable
as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'user');
$$;

-- Sunucu sahibi mi?
create or replace function public.zg_sahip()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.zg_rol() = 'owner';
$$;

-- Yetkili kadro mu? (owner, admin, mod)
create or replace function public.zg_kadro()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.zg_rol() in ('owner','admin','mod');
$$;

-- Yönetici yetkisi olanlar (owner, admin)
create or replace function public.zg_yonetici()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.zg_rol() in ('owner','admin');
$$;

-- eski fonksiyon adını da yeni sisteme bağla (geriye dönük uyum)
create or replace function public.zg_is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.zg_yonetici();
$$;

-- Profil güncelleme: kişi kendi profilini düzenler,
-- kadro moderasyon alanlarını, yalnızca sahip rol atar.
drop policy if exists "profilleri yonetici gunceller" on public.profiles;
drop policy if exists "profil sahibi guncelleyebilir" on public.profiles;

create policy "profil sahibi guncelleyebilir"
  on public.profiles for update
  using (auth.uid() = id or public.zg_kadro());

-- Rol değişikliğini yalnızca sahip yapabilir
create or replace function public.zg_rol_koru()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.role is distinct from old.role) and not public.zg_sahip() then
    raise exception 'Rol değiştirme yetkisi yalnızca sunucu sahibinde.';
  end if;
  if (new.role = 'owner' and old.role is distinct from 'owner') and not public.zg_sahip() then
    raise exception 'Sahip rolü verilemez.';
  end if;
  return new;
end;
$$;

drop trigger if exists zg_rol_koruyucu on public.profiles;
create trigger zg_rol_koruyucu
  before update on public.profiles
  for each row execute function public.zg_rol_koru();

-- ---------------------------------------------------------
-- 1) SUSTURMA ALANI
-- profiles tablosuna bittiği tarih ve sebep eklenir.
-- banned_until null ise üye susturulmamış demektir.
-- ---------------------------------------------------------
alter table public.profiles
  add column if not exists banned_until timestamptz;

alter table public.profiles
  add column if not exists ban_reason text;

-- Susturulmuş mu? Yardımcı fonksiyon (sohbet ve forum kurallarında kullanılır)
create or replace function public.zg_susturuldu()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(
    (select banned_until is not null and banned_until > now()
       from public.profiles where id = auth.uid()),
    false);
$$;

-- ---------------------------------------------------------
-- 2) YAZMA KURALLARINI GÜNCELLE
-- Susturulmuş üye sohbete ve foruma yazamaz.
-- ---------------------------------------------------------

-- SOHBET MESAJLARI
drop policy if exists "uye mesaj yazabilir" on public.chat_messages;
create policy "uye mesaj yazabilir"
  on public.chat_messages for insert
  with check (auth.uid() = user_id and not public.zg_susturuldu());

-- FORUM KONULARI
drop policy if exists "uye konu acabilir" on public.forum_threads;
create policy "uye konu acabilir"
  on public.forum_threads for insert
  with check (auth.uid() = user_id and not public.zg_susturuldu());

-- FORUM CEVAPLARI
drop policy if exists "uye cevap yazabilir" on public.forum_replies;
create policy "uye cevap yazabilir"
  on public.forum_replies for insert
  with check (auth.uid() = user_id and not public.zg_susturuldu());

-- SOHBET KONUMU: susturulan üye odada görünmeye devam eder, ama yazamaz.

-- ---------------------------------------------------------
-- 3) ŞİKÂYET (RAPOR) TABLOSU
-- ---------------------------------------------------------
create table if not exists public.reports (
  id           bigserial primary key,
  reporter_id  uuid not null references auth.users(id) on delete cascade,
  target_id    uuid references auth.users(id) on delete set null,
  target_name  text not null default 'Oyuncu',
  source       text not null default 'sohbet',   -- 'sohbet' veya 'forum'
  content      text not null default '',
  reason       text not null default '',
  status       text not null default 'bekliyor', -- 'bekliyor', 'incelendi', 'reddedildi'
  created_at   timestamptz not null default now()
);

create index if not exists reports_status_idx on public.reports (status, created_at desc);

alter table public.reports enable row level security;

-- Yönetici tüm şikâyetleri görür
drop policy if exists "sikayetleri yonetici gorur" on public.reports;
create policy "sikayetleri yonetici gorur"
  on public.reports for select using (public.zg_is_admin());

-- Üye şikâyet oluşturabilir
drop policy if exists "uye sikayet edebilir" on public.reports;
create policy "uye sikayet edebilir"
  on public.reports for insert with check (auth.uid() = reporter_id);

-- Yönetici şikâyeti güncelleyebilir (durum değiştirme) ve silebilir
drop policy if exists "sikayeti yonetici gunceller" on public.reports;
create policy "sikayeti yonetici gunceller"
  on public.reports for update using (public.zg_is_admin());

drop policy if exists "sikayeti yonetici siler" on public.reports;
create policy "sikayeti yonetici siler"
  on public.reports for delete using (public.zg_is_admin());

-- ---------------------------------------------------------
-- 4) YASAKLI KELİME LİSTESİ
-- Panelden ekleyip çıkarabilirsin.
-- ---------------------------------------------------------
create table if not exists public.banned_words (
  id         bigserial primary key,
  word       text not null unique,
  created_at timestamptz not null default now()
);

alter table public.banned_words enable row level security;

drop policy if exists "kelimeler yoneticiye acik" on public.banned_words;
create policy "kelimeler yoneticiye acik"
  on public.banned_words for select using (public.zg_is_admin());

drop policy if exists "kelime yonetici ekler" on public.banned_words;
create policy "kelime yonetici ekler"
  on public.banned_words for insert with check (public.zg_is_admin());

drop policy if exists "kelime yonetici siler" on public.banned_words;
create policy "kelime yonetici siler"
  on public.banned_words for delete using (public.zg_is_admin());

-- Başlangıç listesi (istediğini panelden sil, yenilerini ekle)
insert into public.banned_words (word) values
  ('orospu'), ('oç'), ('sik'), ('siktir'), ('amk'), ('aq'), ('yavşak'),
  ('şerefsiz'), ('pic'), ('piç'), ('göt'), ('yarrak'), ('amına'),
  ('salak'), ('aptal'), ('gerizekalı'), ('embesil'), ('hain')
on conflict (word) do nothing;

-- ---------------------------------------------------------
-- 5) SUSTURMA GEÇMİŞİ (kim, kimi, ne zaman, neden)
-- ---------------------------------------------------------
create table if not exists public.mod_log (
  id          bigserial primary key,
  admin_id    uuid references auth.users(id) on delete set null,
  admin_name  text not null default 'Yönetici',
  target_id   uuid references auth.users(id) on delete set null,
  target_name text not null default 'Oyuncu',
  action      text not null,                 -- 'sustur', 'susturma_kaldir', 'sil'
  detail      text default '',
  created_at  timestamptz not null default now()
);

create index if not exists mod_log_created_idx on public.mod_log (created_at desc);

alter table public.mod_log enable row level security;

drop policy if exists "kayitlari yonetici gorur" on public.mod_log;
create policy "kayitlari yonetici gorur"
  on public.mod_log for select using (public.zg_is_admin());

drop policy if exists "kayit yonetici ekler" on public.mod_log;
create policy "kayit yonetici ekler"
  on public.mod_log for insert with check (public.zg_is_admin());

-- ---------------------------------------------------------
--  ROL VERME
--  ---------------------------------------------------------
--  Kurulumdan sonra kendini sahip yapmak için (tek sefer):
--
--  update public.profiles
--     set role = 'owner', is_admin = true
--   where id = (select id from auth.users where email = 'SENIN-EPOSTAN@ornek.com');
--
--  Sonra rol verme işini panelden yapabilirsin:
--  Yönetim → Üyeler → kişinin yanındaki listeden rol seç → "Rol ver".
--  Moderatör yalnızca Forum, Üyeler ve Moderasyon sekmelerini görür.
--  Yönetici bunlara ek olarak Haberler, Oyunlar ve Skorlar'ı görür.
--  Üye ve rol atama ekranı yalnızca sunucu sahibine açıktır.
-- =========================================================
--  MODERASYON KURULUMU TAMAM.
--  Test için kendini 1 dakika susturabilirsin:
--
--  update public.profiles
--     set banned_until = now() + interval '1 minute',
--         ban_reason = 'test'
--   where id = (select id from auth.users where email = 'SENIN-EPOSTAN@ornek.com');
--
--  Susturmayı kaldırmak için:
--  update public.profiles set banned_until = null, ban_reason = null
--   where id = (select id from auth.users where email = 'SENIN-EPOSTAN@ornek.com');
-- =========================================================

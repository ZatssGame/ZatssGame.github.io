-- =========================================================
--  ZatssNetwork — SİTE AYARLARI
--  ---------------------------------------------------------
--  NASIL ÇALIŞTIRILIR:
--  Supabase panelinde  SQL Editor  →  New query  →
--  bu dosyanın tamamını yapıştır  →  Run.
--  Tekrar çalıştırmak zararsızdır.
-- =========================================================

create table if not exists public.site_settings (
  anahtar    text primary key,
  deger      text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.site_settings enable row level security;

-- Herkes okuyabilir (site açılırken ayarları çeker)
drop policy if exists "ayarlar okunabilir" on public.site_settings;
create policy "ayarlar okunabilir"
  on public.site_settings for select using (true);

-- Yalnızca yönetici ve sahip yazabilir
drop policy if exists "ayarlari yonetici yazar" on public.site_settings;
create policy "ayarlari yonetici yazar"
  on public.site_settings for insert with check (public.zg_yonetici());

drop policy if exists "ayarlari yonetici gunceller" on public.site_settings;
create policy "ayarlari yonetici gunceller"
  on public.site_settings for update using (public.zg_yonetici());

drop policy if exists "ayarlari yonetici siler" on public.site_settings;
create policy "ayarlari yonetici siler"
  on public.site_settings for delete using (public.zg_yonetici());

-- ---------------------------------------------------------
--  Başlangıç değerleri
-- ---------------------------------------------------------
insert into public.site_settings (anahtar, deger) values
  ('site_adi',        'ZatssNetwork'),
  ('sekme_basligi',   'ZatssNetwork — Bağımsız Oyun Ağı'),
  ('anasayfa_baslik', 'Oyna, tırman, zirveye çık.'),
  ('anasayfa_aciklama','El yapımı tarayıcı oyunları, haftalık sıralamalar, oyuncu forumu ve üyelere özel canlı sohbet odası. Kayıt ol, skorlarını kaydet, tabloda adını yukarı taşı.'),
  ('one_cikan_baslik','Son Kale: Zombi Savunma'),
  ('one_cikan_aciklama','Ormanın ortasında bir sığınak. Dalgalar halinde gelen sürüyü durdur, savunmanı kur, ayakta kal.'),
  ('discord_link',    'https://discord.gg/VfzpZtW'),
  ('alt_bilgi',       'Oyun ağı ve stüdyo · Türkiye'),
  ('duyuru_metni',    ''),
  ('duyuru_acik',     'kapali')
on conflict (anahtar) do nothing;

-- =========================================================
--  AYARLAR KURULUMU TAMAM.
-- =========================================================

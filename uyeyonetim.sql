-- =========================================================
--  ZatssNetwork — ÜYE YÖNETİMİ (yalnızca sunucu sahibi)
--  ---------------------------------------------------------
--  NASIL ÇALIŞTIRILIR:
--  Supabase panelinde  SQL Editor  →  New query  →
--  bu dosyanın tamamını yapıştır  →  Run.
--  Tekrar çalıştırmak zararsızdır.
-- =========================================================

-- ---------------------------------------------------------
-- 1) SAHİP, ÜYELERİN PROFİLİNİ DEĞİŞTİREBİLSİN
-- Görünen ad düzeltme, profil temizleme gibi işlemler.
-- ---------------------------------------------------------
drop policy if exists "sahip profilleri duzenler" on public.profiles;
create policy "sahip profilleri duzenler"
  on public.profiles for update using (public.zg_sahip());

-- ---------------------------------------------------------
-- 2) SAHİP, HESAP SİLEBİLSİN
-- Not: auth.users tablosundaki kaydı silmek yalnızca
-- sunucu tarafından yapılabilir. Burada profil ve içerik
-- temizlenir; hesabın kendisi Supabase panelinden silinir.
-- Aşağıdaki fonksiyon yönetici işlemini güvenli biçimde yapar.
-- ---------------------------------------------------------
create or replace function public.zg_uye_sil(hedef uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.zg_sahip() then
    raise exception 'Bu işlem yalnızca sunucu sahibine açıktır.';
  end if;

  -- kişinin içeriğini temizle
  delete from public.chat_messages where user_id = hedef;
  delete from public.chat_presence where user_id = hedef;
  delete from public.chat_likes    where user_id = hedef;
  delete from public.forum_replies where user_id = hedef;
  delete from public.forum_threads where user_id = hedef;
  delete from public.forum_likes   where user_id = hedef;
  delete from public.reports       where reporter_id = hedef;
  delete from public.scores        where user_id = hedef;

  -- profil kaydını sil
  delete from public.profiles where id = hedef;
end;
$$;

-- ---------------------------------------------------------
-- 3) SAHİP, GÖRÜNEN ADI DEĞİŞTİREBİLSİN (yardımcı)
-- ---------------------------------------------------------
create or replace function public.zg_ad_degistir(hedef uuid, yeni_ad text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.zg_sahip() then
    raise exception 'Bu işlem yalnızca sunucu sahibine açıktır.';
  end if;
  if char_length(trim(yeni_ad)) < 2 then
    raise exception 'Ad en az 2 karakter olmalı.';
  end if;
  update public.profiles
     set display_name = trim(yeni_ad)
   where id = hedef;
end;
$$;

-- =========================================================
--  ÜYE YÖNETİMİ KURULUMU TAMAM.
--
--  Şifre hakkında:
--  Supabase şifreleri geri döndürülemez şekilde şifreler.
--  Kimse bir üyenin şifresini okuyamaz veya doğrudan
--  değiştiremez. Bunun yerine panelden sıfırlama
--  bağlantısı gönderilir; üye kendi şifresini belirler.
-- =========================================================

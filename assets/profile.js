/* =========================================================
   ZatssNetwork — profil sayfası (FIREBASE)
   Sadakat puanı, rütbe, avatar seçimi ve kendi fotoğrafını yükleme
   ========================================================= */
(async function(){
  "use strict";
  ZG.setTheme(ZG.currentTheme());
  var $ = function(id){ return document.getElementById(id); };
  var K = ZG.K;

  function msg(t, tone){
    var el = $("msg");
    el.className = "msg show " + (tone||"info");
    el.textContent = t;
    clearTimeout(el._t);
    el._t = setTimeout(function(){ el.className = "msg"; }, 4000);
  }

  var db = ZG.initFirebase();
  var chip = $("userChip"), chipName = $("chipName"), authBtn = $("authBtn");

  if (!db){
    $("needLogin").style.display = "block";
    $("needLogin").querySelector("h2").textContent = "Bağlantı kurulamadı";
    return;
  }

  var user = await ZG.getUser();
  if (!user){
    $("needLogin").style.display = "block";
    authBtn.onclick = function(){ location.href = "giris.html?don=profile.html"; };
    return;
  }

  chip.style.display = "inline-flex";
  chipName.textContent = ZG.displayName(user);
  authBtn.textContent = "Çıkış Yap";
  authBtn.onclick = async function(){ await ZG.auth.signOut(); location.href = "index.html"; };
  $("content").style.display = "block";

  var profil = await ZG.profil(user);
  if (!profil) profil = await ZG.profilOlustur(user);
  if (!profil){
    profil = { display_name: ZG.displayName(user), loyalty: 0, total_seconds: 0,
               avatar_url: "", avatar_preset: "" };
    msg("Profil kaydın oluşturulamadı, varsayılan değerlerle gösteriliyor.", "bad");
  }

  /* ---------- çizim ---------- */
  function ciz(){
    var puan = profil.loyalty || 0;
    var u = ZG.unvan(puan);
    var il = ZG.unvanIlerleme(puan);

    $("pName").textContent = profil.display_name || ZG.displayName(user);
    $("pUnvan").innerHTML = ZG.unvanHtml(puan);
    $("sLoyalty").textContent = puan;
    $("pBar").style.width = il.yuzde + "%";
    $("pNext").textContent = il.sonraki
      ? (u.ad + " → " + il.sonraki.ad + " · " + il.kalan + " puan kaldı")
      : "En yüksek unvana ulaştın.";

    var yol = ZG.avatarYolu(profil);
    $("bigAv").innerHTML = yol
      ? '<img class="big" src="' + yol + '" alt="">'
      : '<span class="big" style="display:grid;place-items:center;background:var(--surface-2);font-size:2rem;font-weight:800">' +
        ZG.escapeHtml(String(profil.display_name||"?").slice(0,1).toUpperCase()) + '</span>';

    var grid = $("presetGrid");
    grid.innerHTML = "";
    (window.ZG_PRESETS || []).forEach(function(ad){
      var el = document.createElement("div");
      el.className = "av" + (profil.avatar_preset === ad && !profil.avatar_url ? " on" : "");
      el.innerHTML = '<img src="assets/avatars/' + ad + '.jpg" alt="">' +
        '<span class="tick">✓</span>';
      el.title = ad;
      el.onclick = async function(){
        try {
          await db.collection(K.profiles).doc(ZG.uidAl(user)).update({ avatar_preset: ad, avatar_url: "" });
          profil.avatar_preset = ad; profil.avatar_url = "";
          msg("Profil fotoğrafın güncellendi.", "ok");
          ciz();
        } catch(e){ msg("Seçilemedi: " + e.message, "bad"); }
      };
      grid.appendChild(el);
    });
  }

  async function sayilar(){
    try {
      var th = await db.collection(K.threads).where("uid","==",ZG.uidAl(user)).get();
      $("sThreads").textContent = th.size;
    } catch(e){ $("sThreads").textContent = "—"; }
    try {
      var rp = await db.collection(K.replies).where("uid","==",ZG.uidAl(user)).get();
      $("sReplies").textContent = rp.size;
    } catch(e){ $("sReplies").textContent = "—"; }
    $("sTime").textContent = ZG.fmtDuration(profil.total_seconds || 0);
  }

  /* ---------- kendi fotoğrafını yükle ---------- */
  $("fileInput").onchange = function(e){
    var f = e.target.files && e.target.files[0];
    if (!f) return;
    if (f.size > 2 * 1024 * 1024){ msg("Resim 2 MB'tan büyük olamaz.", "bad"); e.target.value = ""; return; }
    if (f.type !== "image/png" && f.type !== "image/jpeg"){ msg("Yalnızca JPG veya PNG yükleyebilirsin.", "bad"); return; }

    msg("Resim hazırlanıyor…", "info");
    var img = new Image();
    var url = URL.createObjectURL(f);
    img.onload = function(){
      var s = Math.min(img.width, img.height);
      var cv = document.createElement("canvas");
      cv.width = 256; cv.height = 256;
      cv.getContext("2d").drawImage(img, (img.width-s)/2, (img.height-s)/2, s, s, 0, 0, 256, 256);
      URL.revokeObjectURL(url);
      var kucuk = cv.toDataURL("image/jpeg", 0.72);
      if (kucuk.length > 700000){
        msg("Resim çok büyük, daha küçük bir fotoğraf dene.", "bad");
        return;
      }
      db.collection(K.profiles).doc(ZG.uidAl(user))
        .update({ avatar_url: kucuk, avatar_preset: "" })
        .then(function(){
          profil.avatar_url = kucuk; profil.avatar_preset = "";
          msg("Fotoğrafın yüklendi.", "ok");
          ciz();
        })
        .catch(function(err){ msg("Kaydedilemedi: " + err.message, "bad"); });
    };
    img.onerror = function(){ msg("Resim açılamadı, başka bir dosya dene.", "bad"); };
    img.src = url;
  };

  ciz();
  await sayilar();
})();

/* =========================================================
   ZatssNetwork — giriş, kayıt ve şifre sıfırlama (FIREBASE)
   E-posta doğrulaması atlanır: kayıt olan hemen giriş yapar.
   ========================================================= */
(async function(){
  "use strict";
  ZG.setTheme(ZG.currentTheme());

  var $ = function(id){ return document.getElementById(id); };
  function show(el, msg, tone){
    el.className = "form-msg show " + (tone || "info");
    el.textContent = msg;
  }
  function hide(el){ el.className = "form-msg"; }

  /* ---------- sekmeler ---------- */
  function paintTabs(which){
    $("tabLogin").setAttribute("aria-pressed", String(which === "login"));
    $("tabRegister").setAttribute("aria-pressed", String(which === "register"));
    $("paneLogin").style.display = which === "login" ? "block" : "none";
    $("paneRegister").style.display = which === "register" ? "block" : "none";
    $("paneForgot").style.display = which === "forgot" ? "block" : "none";
  }
  $("tabLogin").onclick = function(){ paintTabs("login"); };
  $("tabRegister").onclick = function(){ paintTabs("register"); };
  $("forgotLink").onclick = function(e){ e.preventDefault(); paintTabs("forgot"); };
  $("backToLogin").onclick = function(e){ e.preventDefault(); paintTabs("login"); };

  if (location.hash === "#kayit") paintTabs("register");
  if (location.hash === "#sifirla") paintTabs("forgot");

  /* ---------- Firebase ---------- */
  var db = ZG.initFirebase();
  if (!db){
    var n = $("setupNote");
    if (n){
      n.style.display = "block";
      n.textContent = "Sunucu bağlantısı kurulamadı. assets/config.js dosyasındaki Firebase bilgilerini kontrol et.";
    }
    ["doLogin","doRegister","doForgot"].forEach(function(id){
      var b = $(id); if (b){ b.disabled = true; b.style.opacity = ".5"; }
    });
    return;
  }

  // zaten girişliyse profili garantile ve hedefe gönder
  var mevcut = await ZG.getUser();
  if (mevcut){
    await ZG.profilHazirla(mevcut);
    var hedef0 = new URLSearchParams(location.search).get("don");
    show($("msgLogin"), "Zaten giriş yapmışsın (" + ZG.displayName(mevcut) + "). Yönlendiriliyorsun…", "ok");
    setTimeout(function(){ location.href = hedef0 || "index.html"; }, 1000);
  }

  function hedef(){
    var b = new URLSearchParams(location.search).get("don");
    return b || "index.html";
  }

  /* ---------- giriş ---------- */
  $("doLogin").onclick = async function(){
    hide($("msgLogin"));
    var mail = $("loginMail").value.trim();
    var pw = $("loginPw").value;
    if (!mail || !pw){ show($("msgLogin"), "E-posta ve şifre gerekli.", "bad"); return; }
    var btn = $("doLogin"); btn.disabled = true; btn.textContent = "Giriş yapılıyor…";
    try {
      await ZG.auth.signInWithEmailAndPassword(mail, pw);
      // profili garanti altına al: yoksa oluştur
      var u = await ZG.getUser();
      var pr = await ZG.profilHazirla(u);
      if (!pr){
        // bir kez daha dene
        await new Promise(function(r){ setTimeout(r, 500); });
        pr = await ZG.profilHazirla(u);
      }
      // profil olmasa da giris devam etsin; sayfa acilisinda tekrar denenecek
      show($("msgLogin"), "Giriş başarılı! Yönlendiriliyorsun…", "ok");
      show($("msgLogin"), "Giriş başarılı! Yönlendiriliyorsun…", "ok");
      setTimeout(function(){ location.href = hedef(); }, 600);
    } catch(e){
      btn.disabled = false; btn.textContent = "Giriş Yap";
      show($("msgLogin"), hata(e), "bad");
    }
  };

  /* ---------- kayıt ---------- */
  $("doRegister").onclick = async function(){
    hide($("msgRegister"));
    var ad = $("regName").value.trim();
    var mail = $("regMail").value.trim();
    var pw = $("regPw").value;
    if (!ad){ show($("msgRegister"), "Görünen ad gerekli.", "bad"); return; }
    if (!mail){ show($("msgRegister"), "E-posta gerekli.", "bad"); return; }
    if (pw.length < 6){ show($("msgRegister"), "Şifre en az 6 karakter olmalı.", "bad"); return; }

    var btn = $("doRegister"); btn.disabled = true; btn.textContent = "Kayıt oluşturuluyor…";
    try {
      var res = await ZG.auth.createUserWithEmailAndPassword(mail, pw);
      var u = res.user;
      // görünen adı Firebase hesabına yaz
      try { await u.updateProfile({ displayName: ad }); } catch(e){}
      // profil belgesini oluştur: 3 kez dene
      var yeni = null, sonHata = "";
      for (var deneme = 0; deneme < 3; deneme++){
        yeni = await ZG.profilOlustur(u, ad);
        if (yeni && !yeni.hata) break;
        sonHata = (yeni && yeni.hata) || "bilinmeyen hata";
        await new Promise(function(r){ setTimeout(r, 400); });
      }
      if (!yeni || yeni.hata){
        show($("msgRegister"),
          "Hesabın açıldı ama profil kaydın yazılamadı. Sebep: " + sonHata +
          " — Giriş yapmayı dene, profil otomatik oluşturulacak.", "bad");
        btn.disabled = false; btn.textContent = "Kayıt Ol";
        return;
      }
      // mod kaydı: yeni üye
      try {
        await ZG.db.collection(ZG.K.modLog).add({
          admin_id: "", admin_name: "sistem",
          target_id: ZG.uidAl(u), target_name: ad,
          action: "uye_kaydi", detail: mail,
          created_at: ZG.F.serverTimestamp()
        });
      } catch(e){}
      show($("msgRegister"), "Hesabın hazır! Yönlendiriliyorsun…", "ok");
      setTimeout(function(){ location.href = hedef(); }, 700);
    } catch(e){
      btn.disabled = false; btn.textContent = "Kayıt Ol";
      show($("msgRegister"), hata(e), "bad");
    }
  };

  /* ---------- şifre sıfırlama ---------- */
  $("doForgot").onclick = async function(){
    hide($("msgForgot"));
    var mail = $("forgotMail").value.trim();
    if (!mail){ show($("msgForgot"), "E-posta gerekli.", "bad"); return; }
    var btn = $("doForgot"); btn.disabled = true; btn.textContent = "Gönderiliyor…";
    try {
      var ayar = {
        url: location.origin + location.pathname.replace(/giris\.html$/, "") + "sifre-yenile.html",
        handleCodeInApp: false
      };
      await ZG.auth.sendPasswordResetEmail(mail, ayar);
      btn.disabled = false; btn.textContent = "Sıfırlama Bağlantısı Gönder";
      show($("msgForgot"),
        "Sıfırlama bağlantısı " + mail + " adresine gönderildi. Gelen kutunu (ve spam klasörünü) kontrol et.",
        "ok");
    } catch(e){
      btn.disabled = false; btn.textContent = "Sıfırlama Bağlantısı Gönder";
      show($("msgForgot"), hata(e), "bad");
    }
  };

  /* Firebase hata mesajlarını Türkçeleştir */
  function hata(e){
    var k = (e && e.code) || "";
    if (k.indexOf("email-already-in-use") >= 0) return "Bu e-posta ile bir hesap zaten var. Giriş yapmayı dene.";
    if (k.indexOf("invalid-email") >= 0) return "E-posta adresi geçersiz görünüyor.";
    if (k.indexOf("weak-password") >= 0) return "Şifre çok zayıf, en az 6 karakter kullan.";
    if (k.indexOf("user-not-found") >= 0) return "Bu e-posta ile kayıtlı hesap bulunamadı.";
    if (k.indexOf("wrong-password") >= 0) return "Şifre hatalı.";
    if (k.indexOf("invalid-credential") >= 0) return "E-posta veya şifre hatalı.";
    if (k.indexOf("too-many-requests") >= 0) return "Çok fazla deneme yapıldı. Birkaç dakika sonra tekrar dene.";
    if (k.indexOf("network") >= 0) return "Bağlantı kurulamadı. İnternetini kontrol et.";
    if (k.indexOf("operation-not-allowed") >= 0) return "E-posta ile giriş kapalı. Firebase konsolunda Email/Password sağlayıcısını açman gerekiyor.";
    if (k.indexOf("unauthorized-domain") >= 0) return "Bu alan adı Firebase'de yetkili değil. Authentication → Settings → Authorized domains kısmına zatssgame.github.io eklenmeli.";
    return "İşlem tamamlanamadı: " + ((e && e.message) || "bilinmeyen hata");
  }

  /* Enter ile gönder */
  document.addEventListener("keydown", function(e){
    if (e.key !== "Enter") return;
    var a = document.activeElement;
    if (a === $("loginPw") || a === $("loginMail")) $("doLogin").click();
    else if (a === $("regPw") || a === $("regMail") || a === $("regName")) $("doRegister").click();
    else if (a === $("forgotMail")) $("doForgot").click();
  });
})();

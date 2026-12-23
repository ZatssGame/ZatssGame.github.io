/* =========================================================
   ZatssNetwork — ortak yardımcılar (FIREBASE sürümü)
   Tema, fare ışığı, Firebase bağlantısı, kullanıcı, unvan, avatar,
   küfür filtresi, susturma, şikâyet.
   ========================================================= */
(function(){
  "use strict";

  /* ---------- tema ---------- */
  var R = document.documentElement;
  var savedTheme = "dark";
  try { savedTheme = localStorage.getItem("zg_theme") || "dark"; } catch(e){}
  R.setAttribute("data-theme", savedTheme);

  window.ZG = window.ZG || {};

  ZG.setTheme = function(t){
    R.setAttribute("data-theme", t);
    try { localStorage.setItem("zg_theme", t); } catch(e){}
    document.querySelectorAll("[data-theme-icon]").forEach(function(el){
      el.textContent = (t === "dark") ? "☾" : "☀";
    });
  };
  ZG.currentTheme = function(){ return R.getAttribute("data-theme"); };
  ZG.toggleTheme = function(){ ZG.setTheme(ZG.currentTheme()==="dark" ? "light" : "dark"); };

  /* ---------- fare ışığı ---------- */
  ZG.initCursorGlow = function(){
    var gx = innerWidth/2, gy = innerHeight/2, tx = gx, ty = gy, raf = 0;
    addEventListener("mousemove", function(e){ tx = e.clientX; ty = e.clientY; });
    (function tick(){
      gx += (tx-gx)*0.14; gy += (ty-gy)*0.14;
      R.style.setProperty("--mx", gx+"px");
      R.style.setProperty("--my", gy+"px");
      raf = requestAnimationFrame(tick);
    })();
  };

  /* =========================================================
     FIREBASE BAĞLANTISI
     Firebase SDK'ları CDN'den yüklenir. Yüklenmezse site açılır,
     yalnızca üyelik/skor/sohbet gibi özellikler devre dışı kalır.
     ========================================================= */
  ZG.auth = null;      // firebase.auth()
  ZG.db   = null;      // firestore
  ZG.F    = null;      // firebase fonksiyonları
  ZG.ready = false;

  ZG.initFirebase = function(){
    try {
      var cfg = window.ZG_FIREBASE;
      if (!cfg || !window.firebase) return null;
      if (!firebase.apps.length) firebase.initializeApp(cfg);
      ZG.auth = firebase.auth();
      ZG.db   = firebase.firestore();
      ZG.F    = {
        // firestore
        collection: firebase.firestore.FieldValue ? null : null,
        serverTimestamp: firebase.firestore.FieldValue.serverTimestamp,
        increment: function(n){ return firebase.firestore.FieldValue.increment(n); },
        arrayUnion: firebase.firestore.FieldValue.arrayUnion,
        arrayRemove: firebase.firestore.FieldValue.arrayRemove
      };
      ZG.ready = true;
      return ZG.db;
    } catch(e){
      ZG.ready = false;
      return null;
    }
  };

  ZG.K = window.ZG_KOLEKSIYON || {};

  /* ---------- kullanıcı ---------- */
  // firebase.auth().currentUser hazır olana kadar bekler
  ZG.bekle = function(){
    return new Promise(function(resolve){
      if (!ZG.auth) { resolve(null); return; }
      var un = ZG.auth.onAuthStateChanged(function(u){
        un();
        resolve(u || null);
      });
    });
  };

  ZG.getUser = function(){ return ZG.bekle(); };

  // Firebase uzerindeki kullaniciyi sade bir nesneye cevirir.
  // Boylece her yerde u.uid kullanilir, u.id diye bir sey aranmaz.
  ZG.kullanici = function(u){
    if (!u) return null;
    return { uid: u.uid, email: u.email || "", displayName: u.displayName || "" };
  };

  // Her cagride sade nesneyi doner
  ZG.aktifKullanici = async function(){
    var u = await ZG.bekle();
    return ZG.kullanici(u);
  };

  ZG.displayName = function(u){
    if (!u) return "";
    if (u.displayName) return u.displayName;
    if (u.email) return u.email.split("@")[0];
    return "Oyuncu";
  };

  // profilOlustur ve profil fonksiyonlari uid bekler
  ZG.uidAl = function(u){
    if (!u) return null;
    return u.uid || u.id || null;
  };

  /* Profil belgesi (Firestore'da profiles/<uid>) */
  ZG.profil = async function(u){
    if (!ZG.db) return null;
    u = u || await ZG.getUser();
    if (!u) return null;
    try {
      var uid = ZG.uidAl(u); if (!uid) return null;
      var d = await ZG.db.collection(ZG.K.profiles).doc(uid).get();
      return d.exists ? d.data() : null;
    } catch(e){ return null; }
  };

  /* Profil yoksa oluştur. Var olanı döndürür, yoksa yazar.
     Basarisiz olursa { hata: "..." } dondurur; cagiran taraf bilgilendirebilir. */
  ZG.profilOlustur = async function(u, ad){
    if (!ZG.db || !u) return { hata: "Sunucu bağlantısı yok." };
    var uid = ZG.uidAl(u);
    if (!uid) return { hata: "Kullanıcı kimliği okunamadı." };
    try {
      var ref = ZG.db.collection(ZG.K.profiles).doc(uid);
      var r = await ref.get();
      if (r.exists) return r.data();
      var kayit = {
        uid: uid,
        display_name: ad || ZG.displayName(u),
        email: u.email || "",
        role: "user",
        loyalty: 0,
        total_seconds: 0,
        avatar_url: "",
        avatar_preset: "",
        banned_until: null,
        ban_reason: "",
        created_at: ZG.F.serverTimestamp()
      };
      await ref.set(kayit);
      return kayit;
    } catch(e){
      return { hata: (e && e.message) ? e.message : "Profil yazılamadı." };
    }
  };

  /* Profil VAR MI diye bakar, yoksa olusturur. Her sayfa acilisinda cagrilir. */
  ZG.profilHazirla = async function(u, ad){
    if (!ZG.db) return null;
    u = u || await ZG.bekle();
    if (!u) return null;
    var uid = ZG.uidAl(u);
    if (!uid) return null;
    try {
      var ref = ZG.db.collection(ZG.K.profiles).doc(uid);
      var r = await ref.get();
      if (r.exists) return r.data();
    } catch(e){
      return null;
    }
    var sonuc = await ZG.profilOlustur(u, ad);
    return (sonuc && sonuc.hata) ? null : sonuc;
  };

  /* ---------- biçimleme ---------- */
  ZG.fmtDuration = function(sec){
    var s = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(s/3600), m = Math.floor((s%3600)/60);
    if (h > 0) return h + "s " + (m<10?"0":"") + m + "d";
    return m + "d " + ((s%60)<10?"0":"") + (s%60) + "sn";
  };

  ZG.fmtDate = function(ts){
    if (!ts) return "";
    var d = (typeof ts.toDate === "function") ? ts.toDate() : new Date(ts);
    if (isNaN(d.getTime())) return "";
    var aylar = ["Ocak","Şubat","Mart","Nisan","Mayıs","Haziran","Temmuz",
                 "Ağustos","Eylül","Ekim","Kasım","Aralık"];
    return d.getDate() + " " + aylar[d.getMonth()] + " " + d.getFullYear();
  };

  ZG.fmtSaat = function(ts){
    var d = (ts && typeof ts.toDate === "function") ? ts.toDate() : new Date(ts || Date.now());
    return ("0"+d.getHours()).slice(-2) + ":" + ("0"+d.getMinutes()).slice(-2);
  };

  ZG.escapeHtml = function(s){
    return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){
      return ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c];
    });
  };

  /* ---------- bildirim ---------- */
  ZG.toast = function(msg, tone){
    var el = document.getElementById("zgToast");
    if (!el){
      el = document.createElement("div");
      el.id = "zgToast";
      el.style.cssText = "position:fixed;left:50%;bottom:26px;transform:translateX(-50%);"+
        "padding:12px 20px;border-radius:11px;background:#121820;border:1px solid #2a3646;"+
        "color:#eef2f7;font:600 .84rem system-ui,sans-serif;z-index:200;opacity:0;"+
        "transition:opacity .25s;box-shadow:0 14px 40px rgba(0,0,0,.5);max-width:90vw;text-align:center";
      document.body.appendChild(el);
    }
    if (tone === "bad") el.style.borderColor = "#7a2e28";
    else if (tone === "good") el.style.borderColor = "#2c6b4a";
    else el.style.borderColor = "#2a3646";
    el.textContent = msg;
    el.style.opacity = "1";
    clearTimeout(el._t);
    el._t = setTimeout(function(){ el.style.opacity = "0"; }, 2600);
  };

  /* =========================================================
     RÜTBE
     ========================================================= */
  ZG.UNVANLAR = [
    { ad:"Yeni",       min:0,     renk:"#8b98a8", zemin:"rgba(139,152,168,.08)", cizgi:"rgba(139,152,168,.30)", isik:0 },
    { ad:"Acemi",      min:250,   renk:"#9db08c", zemin:"rgba(157,176,140,.10)", cizgi:"rgba(157,176,140,.38)", isik:0 },
    { ad:"Çırak",      min:700,   renk:"#7fb069", zemin:"rgba(127,176,105,.13)", cizgi:"rgba(127,176,105,.45)", isik:0 },
    { ad:"Deneyimli",  min:1600,  renk:"#45c9a0", zemin:"rgba(69,201,160,.15)",  cizgi:"rgba(69,201,160,.55)", isik:4 },
    { ad:"Tecrübeli",  min:3200,  renk:"#3ea8e0", zemin:"rgba(62,168,224,.16)",  cizgi:"rgba(62,168,224,.58)", isik:6 },
    { ad:"Kıdemli",    min:6000,  renk:"#6f8cf5", zemin:"rgba(111,140,245,.18)", cizgi:"rgba(111,140,245,.62)", isik:8 },
    { ad:"Usta",       min:11000, renk:"#a855f7", zemin:"rgba(168,85,247,.20)",  cizgi:"rgba(168,85,247,.68)", isik:10 },
    { ad:"Şampiyon",   min:20000, renk:"#d95fd0", zemin:"rgba(217,95,208,.22)",  cizgi:"rgba(217,95,208,.72)", isik:12 },
    { ad:"Destan",     min:35000, renk:"#f0a848", zemin:"rgba(240,168,72,.24)",  cizgi:"rgba(240,168,72,.78)", isik:14 },
    { ad:"Efsane",     min:60000, renk:"#ff5c4d", zemin:"rgba(255,92,77,.26)",   cizgi:"rgba(255,92,77,.85)", isik:18 }
  ];

  ZG.unvan = function(puan){
    var u = ZG.UNVANLAR[0];
    for (var i=0;i<ZG.UNVANLAR.length;i++) if ((puan||0) >= ZG.UNVANLAR[i].min) u = ZG.UNVANLAR[i];
    return u;
  };

  ZG.unvanIlerleme = function(puan){
    var u = ZG.unvan(puan);
    var idx = ZG.UNVANLAR.indexOf(u);
    var sonraki = ZG.UNVANLAR[idx+1];
    if (!sonraki) return { yuzde:100, kalan:0, sonraki:null };
    var oran = ((puan||0) - u.min) / (sonraki.min - u.min);
    return { yuzde: Math.max(0, Math.min(100, Math.round(oran*100))), kalan: sonraki.min - (puan||0), sonraki: sonraki };
  };

  ZG.unvanHtml = function(puan, kucuk){
    var u = ZG.unvan(puan);
    var boy = kucuk ? ".6rem" : ".66rem";
    var pad = kucuk ? "2px 7px" : "3px 10px";
    var golge = u.isik ? "box-shadow:0 0 "+u.isik+"px "+u.cizgi+";text-shadow:0 0 8px "+u.cizgi+";" : "";
    return '<span class="rutbe" style="color:'+u.renk+';background:'+u.zemin+
      ';border:1px solid '+u.cizgi+';font-size:'+boy+';padding:'+pad+';'+golge+'">'+
      u.ad.toUpperCase()+'</span>';
  };

  /* ---------- avatar ---------- */
  ZG.avatarYolu = function(p){
    if (!p) return null;
    if (p.avatar_url) return p.avatar_url;
    if (p.avatar_preset) return "assets/avatars/" + p.avatar_preset + ".jpg";
    return null;
  };

  ZG.avatarHtml = function(p, boyut, sinif){
    var yol = ZG.avatarYolu(p);
    var b = boyut || 32;
    var ad = (p && p.display_name) || "?";
    var st = "width:"+b+"px;height:"+b+"px;border-radius:9px;object-fit:cover;flex:0 0 auto;border:1px solid var(--border)";
    if (yol) return '<img src="'+yol+'" alt="" class="'+(sinif||"")+'" style="'+st+'">';
    return '<span class="'+(sinif||"")+'" style="'+st+';display:grid;place-items:center;'+
      'background:var(--surface-2);font-size:'+Math.round(b*0.4)+'px;font-weight:800">'+
      ZG.escapeHtml(String(ad).slice(0,1).toUpperCase())+'</span>';
  };

  /* =========================================================
     KÜFÜR FİLTRESİ
     ========================================================= */
  ZG.banned = (window.ZG_YEDEK_YASAKLI || []).slice();

  ZG.loadBanned = async function(){
    if (!ZG.db) return ZG.banned;
    try {
      var s = await ZG.db.collection(ZG.K.bannedWords).get();
      var liste = [];
      s.forEach(function(d){ var w = d.data().word; if (w) liste.push(String(w).toLowerCase()); });
      if (liste.length) ZG.banned = liste;
    } catch(e){}
    return ZG.banned;
  };

  function sade(s){
    return String(s||"").toLowerCase()
      .replace(/ı/g,"i").replace(/İ/g,"i").replace(/ş/g,"s").replace(/ğ/g,"g")
      .replace(/ü/g,"u").replace(/ö/g,"o").replace(/ç/g,"c")
      .replace(/[^a-z0-9 ]/g," ");
  }

  ZG.findBanned = function(text){
    var norm = sade(text);
    for (var i=0;i<ZG.banned.length;i++){
      var w = sade(ZG.banned[i]).trim();
      if (w.length >= 2 && norm.indexOf(w) >= 0) return ZG.banned[i];
    }
    return null;
  };

  /* =========================================================
     SUSTURMA
     ========================================================= */
  ZG.susturmaDurumu = async function(){
    var p = await ZG.profil();
    if (!p || !p.banned_until) return null;
    var d = (typeof p.banned_until.toDate === "function") ? p.banned_until.toDate() : new Date(p.banned_until);
    if (isNaN(d.getTime()) || d <= new Date()) return null;
    return { until: d, reason: p.ban_reason || "" };
  };

  ZG.susturmaMetni = function(s){
    if (!s) return "";
    var kalan = Math.ceil((s.until.getTime() - Date.now())/1000);
    var sure = kalan > 86400 ? Math.ceil(kalan/86400)+" gün"
             : kalan > 3600 ? Math.ceil(kalan/3600)+" saat"
             : Math.max(1,Math.ceil(kalan/60))+" dakika";
    return "Susturulmuşsun. Kalan süre: " + sure + (s.reason ? " · Sebep: " + s.reason : "");
  };

  /* =========================================================
     ŞİKÂYET
     ========================================================= */
  ZG.sikayetEt = async function(targetId, targetName, source, content, reason){
    if (!ZG.db) return { error: { message: "Bağlantı yok" } };
    var u = await ZG.getUser();
    if (!u) return { error: { message: "Giriş yapmalısın" } };
    try {
      await ZG.db.collection(ZG.K.reports).add({
        reporter_id: ZG.uidAl(u),
        reporter_name: ZG.displayName(u),
        target_id: targetId || "",
        target_name: targetName || "Oyuncu",
        source: source || "sohbet",
        content: String(content||"").slice(0,1000),
        reason: reason || "",
        status: "bekliyor",
        created_at: ZG.F.serverTimestamp()
      });
      return { error: null };
    } catch(e){ return { error: { message: e.message } }; }
  };

  /* =========================================================
     SİTE AYARLARI
     ========================================================= */
  ZG.VARSAYILAN = {
    site_adi: "ZatssNetwork",
    sekme_basligi: "ZatssNetwork — Bağımsız Oyun Ağı",
    anasayfa_baslik: "Oyna, tırman, zirveye çık.",
    anasayfa_aciklama: "El yapımı tarayıcı oyunları, haftalık sıralamalar, oyuncu forumu ve üyelere özel canlı sohbet odası.",
    one_cikan_baslik: "Son Kale: Zombi Savunma",
    one_cikan_aciklama: "Ormanın ortasında bir sığınak. Dalgalar halinde gelen sürüyü durdur, savunmanı kur, ayakta kal.",
    discord_link: "https://discord.gg/VfzpZtW",
    alt_bilgi: "Oyun ağı ve stüdyo · Türkiye",
    duyuru_metni: "",
    duyuru_acik: "kapali"
  };
  ZG.ayarlar = Object.assign({}, ZG.VARSAYILAN);

  ZG.ayar = function(k){
    return (ZG.ayarlar[k] != null && ZG.ayarlar[k] !== "") ? ZG.ayarlar[k] : ZG.VARSAYILAN[k];
  };

  ZG.ayarlariYukle = async function(){
    if (!ZG.db) { ZG.ayarlariUygula(); return ZG.ayarlar; }
    try {
      var s = await ZG.db.collection(ZG.K.settings).get();
      s.forEach(function(d){ var v = d.data(); if (v && v.deger != null) ZG.ayarlar[d.id] = v.deger; });
    } catch(e){}
    ZG.ayarlariUygula();
    return ZG.ayarlar;
  };

  ZG.ayarlariUygula = function(){
    try { document.title = ZG.ayar("sekme_basligi"); } catch(e){}
    document.querySelectorAll("[data-zg]").forEach(function(el){
      var v = ZG.ayar(el.getAttribute("data-zg"));
      if (v != null && v !== "") el.textContent = v;
    });
    var d = ZG.ayar("discord_link");
    document.querySelectorAll("[data-zg-discord]").forEach(function(el){ el.href = d; });
    document.querySelectorAll(".brandname").forEach(function(el){ el.textContent = ZG.ayar("site_adi"); });

    var bar = document.getElementById("duyuruBar");
    if (bar){
      var acik = ZG.ayar("duyuru_acik") === "acik", metin = ZG.ayar("duyuru_metni");
      if (acik && metin){ bar.style.display = "block"; bar.textContent = metin; }
      else bar.style.display = "none";
    }
  };

  /* ---------- yönetim kaydı ---------- */
  ZG.modKaydet = async function(targetId, targetName, action, detail){
    if (!ZG.db) return;
    try {
      var u = await ZG.getUser();
      await ZG.db.collection(ZG.K.modLog).add({
        admin_id: u ? ZG.uidAl(u) : "",
        admin_name: u ? ZG.displayName(u) : "Yönetici",
        target_id: targetId || "",
        target_name: targetName || "Oyuncu",
        action: action,
        detail: detail || "",
        created_at: ZG.F.serverTimestamp()
      });
    } catch(e){}
  };


  /* Sayfa açılışında bir kez çalışır: girişli kullanıcı varsa profilini garantiler.
     Böylece hangi sayfa açılırsa açılsın eksik profil kendiliğinden oluşur. */
  ZG.otomatikProfil = function(){
    if (!ZG.db || !ZG.auth) return;
    ZG.auth.onAuthStateChanged(async function(u){
      if (!u) return;
      var uid = ZG.uidAl(u);
      if (!uid) return;
      try {
        var r = await ZG.db.collection(ZG.K.profiles).doc(uid).get();
        if (!r.exists) await ZG.profilOlustur(u);
      } catch(e){}
    });
  };

  ZG.initCursorGlow();
})();

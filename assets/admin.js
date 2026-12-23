/* =========================================================
   ZatssNetwork — yönetim paneli (FIREBASE)
   Roller: owner (sen), admin, mod. Üye Yönetimi yalnızca sahip.
   ========================================================= */
(async function(){
  "use strict";
  ZG.setTheme(ZG.currentTheme());

  var $ = function(id){ return document.getElementById(id); };
  var K = ZG.K;
  function esc(s){ return ZG.escapeHtml(s); }

  function msg(t, tone){
    var el = $("msg");
    el.className = "form-msg show " + (tone || "info");
    el.style.display = "block";
    el.textContent = t;
    clearTimeout(el._t);
    el._t = setTimeout(function(){ el.className = "form-msg"; el.style.display = "none"; }, 4000);
  }

  var db = ZG.initFirebase();
  var chip = $("userChip"), chipName = $("chipName"), authBtn = $("authBtn");

  function deny(text){
    $("gate").style.display = "block";
    $("adminWrap").style.display = "none";
    if (text) $("gateMsg").textContent = text;
  }

  if (!db){ deny("Sunucu bağlantısı kurulamadı. assets/config.js dosyasını kontrol et."); return; }

  var user = await ZG.getUser();
  if (!user){ deny(); authBtn.onclick = function(){ location.href = "giris.html?don=yonetim.html"; }; return; }

  chip.style.display = "inline-flex";
  chipName.textContent = ZG.displayName(user);
  authBtn.textContent = "Çıkış Yap";
  authBtn.onclick = async function(){ await ZG.auth.signOut(); location.href = "index.html"; };

  // rolüm ne?
  var profil = await ZG.profil(user);
  if (!profil) profil = await ZG.profilOlustur(user);
  var myRole = (profil && profil.role) || "user";
  if (myRole !== "owner" && myRole !== "admin" && myRole !== "mod"){
    deny("Bu hesabın yönetim yetkisi yok. Firestore'da profiles/" + ZG.uidAl(user) + " belgesindeki 'role' alanını 'owner' yapman gerekiyor.");
    return;
  }
  var isOwner = myRole === "owner";
  var isStaff = true;
  var ROL_ADI = { owner:"Sahip", admin:"Yönetici", mod:"Moderatör", user:"Üye" };
  var ROL_RENK = { owner:"#8b7bff", admin:"#22d3ee", mod:"#facc15" };

  $("gate").style.display = "none";
  $("adminWrap").style.display = "block";
  var rb = $("roleBadge");
  if (rb) rb.textContent = ROL_ADI[myRole];

  /* ---------- sekmeler ---------- */
  var IZIN = {
    owner: ["news","games","forum","users","mod","roles","scores","settings","members"],
    admin: ["news","games","forum","users","mod","scores","settings"],
    mod:   ["forum","users","mod"]
  };
  var allowed = IZIN[myRole] || [];

  document.querySelectorAll(".tabs-line button").forEach(function(b){
    var pane = b.getAttribute("data-pane");
    if (allowed.indexOf(pane) < 0){ b.style.display = "none"; return; }
    b.addEventListener("click", function(){
      document.querySelectorAll(".tabs-line button").forEach(function(o){ o.setAttribute("aria-pressed","false"); });
      b.setAttribute("aria-pressed","true");
      ["news","games","forum","users","scores","mod","settings","members"].forEach(function(p){
        var el = $("pane-" + p);
        if (el) el.style.display = (p === pane) ? "block" : "none";
      });
    });
  });
  (function(){
    var bt = document.querySelector('.tabs-line button[data-pane="'+allowed[0]+'"]');
    if (bt) bt.click();
  })();

  /* ---------- puan yardımcıları ---------- */
  async function puanDegistir(p, miktar){
    var yeni = Math.max(0, (p.loyalty || 0) + miktar);
    try {
      await db.collection(K.profiles).doc(p.uid).update({ loyalty: yeni });
      await ZG.modKaydet(p.uid, p.display_name, "puan",
        (miktar>0?"+":"") + miktar + " puan → " + yeni + " (" + ZG.unvan(yeni).ad + ")");
      msg(p.display_name + " · " + (miktar>0?"+":"") + miktar + " puan → " + yeni + " (" + ZG.unvan(yeni).ad + ")", "ok");
      loadUsers();
    } catch(e){ msg("Puan değiştirilemedi: " + e.message, "bad"); }
  }

  async function puanSabitle(p, deger){
    var y = Math.max(0, parseInt(deger,10) || 0);
    try {
      await db.collection(K.profiles).doc(p.uid).update({ loyalty: y });
      await ZG.modKaydet(p.uid, p.display_name, "puan", "Sabitlendi: " + y + " (" + ZG.unvan(y).ad + ")");
      msg(p.display_name + " puanı " + y + " olarak ayarlandı (" + ZG.unvan(y).ad + ")", "ok");
      loadUsers();
    } catch(e){ msg("Ayarlanamadı: " + e.message, "bad"); }
  }

  async function sustur(p, saat){
    var bitis = new Date(Date.now() + saat*3600*1000);
    try {
      await db.collection(K.profiles).doc(p.uid).update({
        banned_until: bitis, ban_reason: ($("modReason") ? $("modReason").value.trim() : "") || "Kural ihlali"
      });
      await ZG.modKaydet(p.uid, p.display_name, "sustur",
        (saat>=24*365?"kalıcı":saat+" saat") + " · " + (($("modReason")||{}).value || "Kural ihlali"));
      msg(p.display_name + " susturuldu (" + (saat>=24*365?"kalıcı":saat+" saat") + ").", "ok");
      loadUsers();
    } catch(e){ msg("Susturulamadı: " + e.message, "bad"); }
  }

  async function susturmaKaldir(p){
    try {
      await db.collection(K.profiles).doc(p.uid).update({ banned_until: null, ban_reason: "" });
      await ZG.modKaydet(p.uid, p.display_name, "susturma_kaldir", "");
      msg(p.display_name + " için susturma kaldırıldı.", "ok");
      loadUsers();
    } catch(e){ msg("Kaldırılamadı: " + e.message, "bad"); }
  }

  function sureMetni(u){
    if (!u) return "";
    var d = (typeof u.toDate === "function") ? u.toDate() : new Date(u);
    var kalan = Math.ceil((d.getTime() - Date.now())/1000);
    if (kalan <= 0) return "";
    if (kalan > 86400) return Math.ceil(kalan/86400) + " gün";
    if (kalan > 3600) return Math.ceil(kalan/3600) + " saat";
    return Math.max(1, Math.ceil(kalan/60)) + " dakika";
  }

  async function rolAta(p, yeniRol){
    if (!isOwner){ msg("Rol atama yetkisi yalnızca sunucu sahibinde.", "bad"); return; }
    if (p.role === "owner"){ msg("Sunucu sahibinin rolü değiştirilemez.", "bad"); return; }
    try {
      await db.collection(K.profiles).doc(p.uid).update({ role: yeniRol });
      await ZG.modKaydet(p.uid, p.display_name, "rol", "Yeni rol: " + ROL_ADI[yeniRol]);
      msg(p.display_name + " artık " + ROL_ADI[yeniRol] + ".", "ok");
      loadUsers();
    } catch(e){ msg("Rol değiştirilemedi: " + e.message, "bad"); }
  }

  /* ---------- üyeler ---------- */
  async function loadUsers(){
    var L = $("usersList");
    var s = await db.collection(K.profiles).orderBy("created_at","desc").limit(100).get();
    if (s.empty){ L.innerHTML = '<p class="muted">Henüz üye yok.</p>'; return; }
    L.innerHTML = "";
    s.forEach(function(d){
      var p = Object.assign({ uid: d.id }, d.data());
      var rol = p.role || "user";
      var aktif = p.banned_until && ((typeof p.banned_until.toDate==="function") ? p.banned_until.toDate() : new Date(p.banned_until)) > new Date();
      var puan = p.loyalty || 0;
      var d2 = document.createElement("div");
      d2.className = "list-item";
      d2.style.flexWrap = "wrap";
      d2.innerHTML = '<div class="grow"><b>'+esc(p.display_name||"Oyuncu")+
        (rol!=="user" ? ' <span style="color:'+(ROL_RENK[rol]||"var(--muted)")+';font-size:.68rem;font-weight:800">'+(ROL_ADI[rol]||rol).toUpperCase()+'</span>' : '')+
        (aktif ? ' <span style="color:#e08a83;font-size:.7rem">SUSTURULMUŞ · '+sureMetni(p.banned_until)+'</span>' : '')+'</b>'+
        '<div class="sm">'+ZgU(puan)+' <span style="color:var(--muted)">'+puan+' P</span> · Kayıt: '+ZG.fmtDate(p.created_at)+
        ' · Süre: '+ZG.fmtDuration(p.total_seconds||0)+'</div></div>';

      function ZgU(x){ return ZG.unvanHtml(x, true); }

      // puan araçları
      var pb = document.createElement("button");
      pb.className="del"; pb.textContent="+100"; pb.style.borderColor="#2c6b4a"; pb.style.color="#6ee0a8";
      pb.onclick=function(){ puanDegistir(p, 100); };
      var mb = document.createElement("button");
      mb.className="del"; mb.textContent="−100"; mb.style.borderColor="#5a4a26"; mb.style.color="#e0bb83";
      mb.onclick=function(){ puanDegistir(p, -100); };
      var pi = document.createElement("input");
      pi.type="number"; pi.min="0"; pi.value=puan;
      pi.style.cssText="width:80px;padding:6px 8px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font:inherit;font-size:.72rem";
      var ps = document.createElement("button");
      ps.className="del"; ps.textContent="Ayarla"; ps.style.borderColor="var(--border)"; ps.style.color="var(--accent)";
      ps.onclick=function(){ puanSabitle(p, pi.value); };
      d2.appendChild(pb); d2.appendChild(mb); d2.appendChild(pi); d2.appendChild(ps);

      // rol atama (yalnızca sahip)
      if (isOwner && rol !== "owner"){
        var rs = document.createElement("select");
        rs.style.cssText="padding:6px 9px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font:inherit;font-size:.72rem";
        [["user","Üye"],["mod","Moderatör"],["admin","Yönetici"]].forEach(function(o){
          var op=document.createElement("option"); op.value=o[0]; op.textContent=o[1];
          if (o[0]===rol) op.selected=true; rs.appendChild(op);
        });
        var rob = document.createElement("button");
        rob.className="del"; rob.textContent = rol==="user" ? "Rol ver" : "Rolü değiştir";
        rob.style.borderColor="var(--border)"; rob.style.color="#a8b4ff";
        rob.onclick=function(){ rolAta(p, rs.value); };
        d2.appendChild(rs); d2.appendChild(rob);
      }

      // susturma
      if (rol !== "owner"){
        var ss = document.createElement("select");
        ss.style.cssText="padding:6px 9px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font:inherit;font-size:.72rem";
        [["1","1 saat"],["6","6 saat"],["24","1 gün"],["168","7 gün"],["8760","kalıcı"]].forEach(function(o){
          var op=document.createElement("option"); op.value=o[0]; op.textContent=o[1]; ss.appendChild(op);
        });
        var sb = document.createElement("button");
        sb.className="del"; sb.textContent="Sustur"; sb.style.borderColor="#5a4a26"; sb.style.color="#e0bb83";
        sb.onclick=function(){ sustur(p, parseInt(ss.value,10)); };
        d2.appendChild(ss); d2.appendChild(sb);
        if (aktif){
          var kb = document.createElement("button");
          kb.className="del"; kb.textContent="Kaldır"; kb.style.borderColor="var(--border)"; kb.style.color="#3ecf8e";
          kb.onclick=function(){ susturmaKaldir(p); };
          d2.appendChild(kb);
        }
      }
      L.appendChild(d2);
    });
  }

  /* ---------- haberler ---------- */
  async function loadNews(){
    var L = $("newsList");
    var s = await db.collection(K.news).orderBy("created_at","desc").get();
    if (s.empty){ L.innerHTML = '<p class="muted">Henüz haber yok.</p>'; return; }
    L.innerHTML = "";
    s.forEach(function(d){
      var n = Object.assign({ id:d.id }, d.data());
      var el = document.createElement("div");
      el.className = "list-item";
      el.innerHTML = '<div class="grow"><b>'+esc(n.title)+
        (n.pinned ? ' <span style="color:var(--accent);font-size:.7rem">SABİT</span>' : '')+'</b>'+
        '<div class="sm">'+esc(n.tag||"Haber")+' · '+ZG.fmtDate(n.created_at)+'</div></div>';
      var b = document.createElement("button");
      b.className="del"; b.textContent="Sil";
      b.onclick=async function(){
        try { await db.collection(K.news).doc(n.id).delete(); msg("Haber silindi.","ok"); loadNews(); loadStats(); }
        catch(e){ msg("Silinemedi: "+e.message,"bad"); }
      };
      el.appendChild(b); L.appendChild(el);
    });
  }

  $("nAdd").onclick = async function(){
    var title = $("nTitle").value.trim(), body = $("nBody").value.trim();
    if (title.length < 3){ msg("Başlık en az 3 karakter olmalı.","bad"); return; }
    if (!body){ msg("İçerik boş olamaz.","bad"); return; }
    var b = $("nAdd"); b.disabled=true; b.textContent="Yayınlanıyor…";
    try {
      await db.collection(K.news).add({
        title: title, body: body, tag: $("nTag").value,
        pinned: $("nPinned").value === "true",
        created_at: ZG.F.serverTimestamp()
      });
      msg("Haber yayınlandı, anasayfada görünüyor.","ok");
      $("nTitle").value=""; $("nBody").value="";
      loadNews(); loadStats();
    } catch(e){ msg("Yayınlanamadı: "+e.message,"bad"); }
    b.disabled=false; b.textContent="Haberi Yayınla";
  };

  /* ---------- oyunlar ---------- */
  async function loadGames(){
    var L = $("gamesList");
    var s = await db.collection(K.games).orderBy("sort_order","asc").get();
    if (s.empty){ L.innerHTML = '<p class="muted">Henüz oyun yok.</p>'; return; }
    L.innerHTML = "";
    s.forEach(function(d){
      var g = Object.assign({ id:d.id }, d.data());
      var el = document.createElement("div");
      el.className = "list-item";
      el.innerHTML = '<div class="grow"><b>'+esc(g.title)+'</b>'+
        '<div class="sm">'+esc(g.id)+' · '+(g.status==="playable"?"Oynanabilir":"Yakında")+' · sıra '+(g.sort_order||100)+'</div></div>';
      var ed = document.createElement("button");
      ed.className="del"; ed.textContent="Düzenle"; ed.style.borderColor="var(--border)"; ed.style.color="var(--accent)";
      ed.onclick=function(){
        $("gSlug").value=g.id; $("gTitle").value=g.title||"";
        $("gTag").value=g.tagline||""; $("gStatus").value=g.status||"soon";
        $("gBadge").value=g.badge||""; $("gUrl").value=g.url||""; $("gOrder").value=g.sort_order||100;
        window.scrollTo({ top:0, behavior:"smooth" });
      };
      var dl = document.createElement("button");
      dl.className="del"; dl.textContent="Sil";
      dl.onclick=async function(){
        try { await db.collection(K.games).doc(g.id).delete(); msg("Oyun silindi.","ok"); loadGames(); }
        catch(e){ msg("Silinemedi: "+e.message,"bad"); }
      };
      el.appendChild(ed); el.appendChild(dl); L.appendChild(el);
    });
  }

  $("gSave").onclick = async function(){
    var slug = $("gSlug").value.trim().toLowerCase().replace(/[^a-z0-9-]/g,"-");
    var title = $("gTitle").value.trim();
    if (!slug){ msg("Kısa ad (slug) gerekli.","bad"); return; }
    if (!title){ msg("Görünen ad gerekli.","bad"); return; }
    var b = $("gSave"); b.disabled=true; b.textContent="Kaydediliyor…";
    try {
      await db.collection(K.games).doc(slug).set({
        title: title, tagline: $("gTag").value.trim(),
        status: $("gStatus").value, badge: $("gBadge").value.trim(),
        url: $("gUrl").value.trim(), sort_order: parseInt($("gOrder").value,10) || 100,
        created_at: ZG.F.serverTimestamp()
      }, { merge: true });
      msg("Oyun kaydedildi, kütüphanede güncel.","ok");
      loadGames();
    } catch(e){ msg("Kaydedilemedi: "+e.message,"bad"); }
    b.disabled=false; b.textContent="Kaydet";
  };

  /* ---------- forum ---------- */
  async function loadForum(){
    var L = $("forumList");
    var s = await db.collection(K.threads).orderBy("created_at","desc").limit(100).get();
    if (s.empty){ L.innerHTML = '<p class="muted">Henüz konu açılmamış.</p>'; return; }
    var rows = [];
    s.forEach(function(d){ rows.push(Object.assign({ id:d.id }, d.data())); });
    rows.sort(function(a,b){ return (b.pinned?1:0)-(a.pinned?1:0); });
    L.innerHTML = "";
    rows.forEach(function(t){
      var el = document.createElement("div");
      el.className = "list-item"; el.style.flexWrap="wrap";
      el.innerHTML = '<div class="grow"><b>'+esc(t.title)+'</b>'+
        '<div class="sm">'+esc(t.category||"Genel")+' · '+(t.reply_count||0)+' cevap · '+ZG.fmtDate(t.created_at)+
        (t.locked?' · KİLİTLİ':'')+'</div></div>';
      var pin = document.createElement("button");
      pin.className="del"; pin.textContent = t.pinned ? "Sabitten kaldır" : "Sabitle";
      pin.style.borderColor="var(--border)"; pin.style.color="var(--accent)";
      pin.onclick=async function(){
        try { await db.collection(K.threads).doc(t.id).update({ pinned: !t.pinned }); loadForum(); }
        catch(e){ msg("Değiştirilemedi: "+e.message,"bad"); }
      };
      var lk = document.createElement("button");
      lk.className="del"; lk.textContent = t.locked ? "Kilidi aç" : "Kilitle";
      lk.style.borderColor="var(--border)"; lk.style.color="var(--muted)";
      lk.onclick=async function(){
        try { await db.collection(K.threads).doc(t.id).update({ locked: !t.locked }); loadForum(); }
        catch(e){ msg("Değiştirilemedi: "+e.message,"bad"); }
      };
      var dl = document.createElement("button");
      dl.className="del"; dl.textContent="Sil";
      dl.onclick=async function(){
        try { await db.collection(K.threads).doc(t.id).delete(); msg("Konu silindi.","ok"); loadForum(); }
        catch(e){ msg("Silinemedi: "+e.message,"bad"); }
      };
      el.appendChild(pin); el.appendChild(lk); el.appendChild(dl); L.appendChild(el);
    });
  }

  /* ---------- moderasyon ---------- */
  async function loadReports(){
    var L = $("reportList");
    var s = await db.collection(K.reports).orderBy("created_at","desc").limit(80).get();
    if (s.empty){ L.innerHTML = '<p class="muted">Bekleyen şikâyet yok.</p>'; return; }
    L.innerHTML = "";
    s.forEach(function(d){
      var r = Object.assign({ id:d.id }, d.data());
      var renk = r.status==="bekliyor" ? "#e0bb83" : r.status==="incelendi" ? "#3ecf8e" : "var(--muted)";
      var el = document.createElement("div");
      el.className="list-item"; el.style.flexWrap="wrap";
      el.innerHTML = '<div class="grow"><b>'+esc(r.target_name||"Oyuncu")+
        ' <span style="color:'+renk+';font-size:.68rem">'+esc(r.status||"bekliyor")+'</span></b>'+
        '<div class="sm">'+esc(r.source||"sohbet")+' · '+ZG.fmtDate(r.created_at)+
        (r.reason?' · Sebep: '+esc(r.reason):'')+'<br>“'+esc(String(r.content||"").slice(0,220))+'”</div></div>';
      var inc = document.createElement("button");
      inc.className="del"; inc.textContent="İncelendi"; inc.style.borderColor="var(--border)"; inc.style.color="#3ecf8e";
      inc.onclick=async function(){
        try { await db.collection(K.reports).doc(r.id).update({ status:"incelendi" }); msg("İşaretlendi.","ok"); loadReports(); }
        catch(e){ msg("Güncellenemedi: "+e.message,"bad"); }
      };
      var dl = document.createElement("button");
      dl.className="del"; dl.textContent="Sil";
      dl.onclick=async function(){
        try { await db.collection(K.reports).doc(r.id).delete(); loadReports(); }
        catch(e){ msg("Silinemedi: "+e.message,"bad"); }
      };
      el.appendChild(inc); el.appendChild(dl); L.appendChild(el);
    });
  }

  async function loadWords(){
    var L = $("wordList");
    var s = await db.collection(K.bannedWords).get();
    if (s.empty){ L.innerHTML = '<p class="muted">Liste boş. Aşağıdan kelime ekle.</p>'; return; }
    L.innerHTML = "";
    var wrap = document.createElement("div");
    wrap.style.cssText = "display:flex;flex-wrap:wrap;gap:7px";
    s.forEach(function(d){
      var w = d.data().word;
      var chip = document.createElement("span");
      chip.style.cssText = "display:inline-flex;align-items:center;gap:7px;padding:6px 11px;border-radius:999px;border:1px solid var(--border);background:var(--chip);font-size:.76rem";
      chip.innerHTML = esc(w) + ' <b style="cursor:pointer;color:#e08a83">×</b>';
      chip.querySelector("b").onclick = async function(){
        try { await db.collection(K.bannedWords).doc(d.id).delete(); loadWords(); }
        catch(e){ msg("Silinemedi: "+e.message,"bad"); }
      };
      wrap.appendChild(chip);
    });
    L.appendChild(wrap);
  }

  $("wAdd").onclick = async function(){
    var w = $("wInput").value.trim().toLowerCase();
    if (w.length < 2){ msg("En az 2 karakter olmalı.","bad"); return; }
    try {
      await db.collection(K.bannedWords).add({ word: w, created_at: ZG.F.serverTimestamp() });
      $("wInput").value=""; msg("Kelime listeye eklendi.","ok"); loadWords();
      await ZG.loadBanned();
    } catch(e){ msg("Eklenemedi: "+e.message,"bad"); }
  };

  async function loadLog(){
    var L = $("logList");
    var s = await db.collection(K.modLog).orderBy("created_at","desc").limit(60).get();
    if (s.empty){ L.innerHTML = '<p class="muted">Henüz işlem kaydı yok.</p>'; return; }
    L.innerHTML = "";
    s.forEach(function(d){
      var g = d.data();
      var etiket = g.action==="sustur" ? "Susturma" : g.action==="susturma_kaldir" ? "Susturma kaldırıldı"
        : g.action==="puan" ? "Puan" : g.action==="rol" ? "Rol" : g.action==="uye_kaydi" ? "Yeni üye" : g.action;
      var el = document.createElement("div");
      el.className="list-item";
      el.innerHTML = '<div class="grow"><b>'+esc(g.target_name||"")+' · '+esc(etiket)+'</b>'+
        '<div class="sm">'+esc(g.admin_name||"")+' · '+ZG.fmtDate(g.created_at)+(g.detail?' · '+esc(g.detail):'')+'</div></div>';
      L.appendChild(el);
    });
  }

  /* ---------- skorlar ---------- */
  async function loadScores(){
    var L = $("scoresList");
    var s = await db.collection(K.scores).orderBy("created_at","desc").limit(60).get();
    if (s.empty){ L.innerHTML = '<p class="muted">Henüz skor kaydı yok.</p>'; return; }
    L.innerHTML = "";
    s.forEach(function(d){
      var sc = Object.assign({ id:d.id }, d.data());
      var el = document.createElement("div");
      el.className="list-item";
      el.innerHTML = '<div class="grow"><b>'+(sc.score||0)+' puan · dalga '+(sc.wave||0)+'</b>'+
        '<div class="sm">'+esc(sc.display_name||"")+' · '+esc(sc.game_slug||"son-kale")+' · '+
        ZG.fmtDuration(sc.duration_seconds||0)+' · '+ZG.fmtDate(sc.created_at)+'</div></div>';
      var b = document.createElement("button");
      b.className="del"; b.textContent="Sil";
      b.onclick=async function(){
        try { await db.collection(K.scores).doc(sc.id).delete(); loadScores(); loadStats(); }
        catch(e){ msg("Silinemedi: "+e.message,"bad"); }
      };
      el.appendChild(b); L.appendChild(el);
    });
  }

  /* ---------- ayarlar ---------- */
  var AYAR_ALANLARI = [
    { k:"site_adi",           et:"Site adı",            tur:"text" },
    { k:"sekme_basligi",      et:"Sekme başlığı",       tur:"text" },
    { k:"anasayfa_baslik",    et:"Anasayfa başlığı",    tur:"text" },
    { k:"anasayfa_aciklama",  et:"Anasayfa açıklaması", tur:"area" },
    { k:"one_cikan_baslik",   et:"Öne çıkan oyun adı",  tur:"text" },
    { k:"one_cikan_aciklama", et:"Öne çıkan açıklama",  tur:"area" },
    { k:"discord_link",       et:"Discord davet linki", tur:"text" },
    { k:"alt_bilgi",          et:"Alt bilgi yazısı",    tur:"text" },
    { k:"duyuru_metni",       et:"Duyuru şeridi metni", tur:"text" },
    { k:"duyuru_acik",        et:"Duyuru şeridi",       tur:"sec", secenekler:[["kapali","Kapalı"],["acik","Açık"]] }
  ];

  async function ayarlariYukle(){
    var L = $("settingsList");
    var m = {};
    try {
      var s = await db.collection(K.settings).get();
      s.forEach(function(d){ var v = d.data(); if (v && v.deger != null) m[d.id] = v.deger; });
    } catch(e){}
    L.innerHTML = "";
    AYAR_ALANLARI.forEach(function(a){
      var deger = (m[a.k] != null) ? m[a.k] : (ZG.VARSAYILAN[a.k] || "");
      var icerik;
      if (a.tur === "area")
        icerik = '<textarea data-ayar="'+a.k+'" style="width:100%;min-height:74px;padding:10px 12px;border-radius:9px;border:1px solid var(--border);background:var(--bg);color:var(--text);font:inherit;font-size:.86rem;resize:vertical">'+esc(deger)+'</textarea>';
      else if (a.tur === "sec"){
        icerik = '<select data-ayar="'+a.k+'" style="padding:10px 12px;border-radius:9px;border:1px solid var(--border);background:var(--bg);color:var(--text);font:inherit;font-size:.86rem">';
        a.secenekler.forEach(function(o){
          icerik += '<option value="'+o[0]+'"'+(deger===o[0]?' selected':'')+'>'+o[1]+'</option>';
        });
        icerik += '</select>';
      } else
        icerik = '<input data-ayar="'+a.k+'" value="'+esc(deger)+'" style="width:100%;padding:10px 12px;border-radius:9px;border:1px solid var(--border);background:var(--bg);color:var(--text);font:inherit;font-size:.86rem">';
      var d = document.createElement("div");
      d.style.marginBottom = "14px";
      d.innerHTML = '<label style="display:block"><span style="display:block;font-size:.68rem;color:var(--muted);margin-bottom:5px;font-weight:700;text-transform:uppercase;letter-spacing:1px">'+a.et+'</span>'+icerik+'</label>';
      L.appendChild(d);
    });
  }

  $("ayarKaydet").onclick = async function(){
    var alanlar = document.querySelectorAll("[data-ayar]");
    var b = $("ayarKaydet"); b.disabled=true; b.textContent="Kaydediliyor…";
    try {
      for (var i=0;i<alanlar.length;i++){
        var el = alanlar[i];
        await db.collection(K.settings).doc(el.getAttribute("data-ayar")).set({
          deger: el.value.trim(), updated_at: ZG.F.serverTimestamp()
        }, { merge: true });
      }
      msg("Ayarlar kaydedildi. Site birkaç saniye içinde yeni hâlini gösterecek.","ok");
      await ZG.ayarlariYukle();
    } catch(e){ msg("Kaydedilemedi: "+e.message,"bad"); }
    b.disabled=false; b.textContent="Ayarları Kaydet";
  };

  /* ---------- üye yönetimi (yalnızca sahip) ---------- */
  async function loadMembers(){
    var L = $("memberList");
    if (!isOwner){ L.innerHTML = '<p class="muted">Bu bölüm yalnızca sunucu sahibine açıktır.</p>'; return; }
    var s = await db.collection(K.profiles).orderBy("created_at","desc").limit(200).get();
    if (s.empty){ L.innerHTML = '<p class="muted">Henüz üye yok.</p>'; return; }
    L.innerHTML = "";
    s.forEach(function(d){
      var p = Object.assign({ uid:d.id }, d.data());
      var rol = p.role || "user";
      var el = document.createElement("div");
      el.className="list-item"; el.style.flexWrap="wrap";
      el.innerHTML = '<div class="grow"><b>'+esc(p.display_name||"Oyuncu")+
        (rol!=="user" ? ' <span style="color:'+(ROL_RENK[rol]||"var(--muted)")+';font-size:.66rem;font-weight:800">'+(ROL_ADI[rol]||rol).toUpperCase()+'</span>' : '')+'</b>'+
        '<div class="sm">Kimlik: '+esc(String(p.uid).slice(0,10))+'… · '+esc(p.email||"e-posta yok")+
        ' · Kayıt: '+ZG.fmtDate(p.created_at)+'</div></div>';

      var ad = document.createElement("input");
      ad.value = p.display_name || ""; ad.maxLength = 20;
      ad.style.cssText="width:150px;padding:6px 9px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font:inherit;font-size:.74rem";

      var ab = document.createElement("button");
      ab.className="del"; ab.textContent="Adı değiştir"; ab.style.borderColor="var(--border)"; ab.style.color="#a8b4ff";
      ab.onclick = async function(){
        var yeni = ad.value.trim();
        if (yeni.length < 2){ msg("Ad en az 2 karakter olmalı.","bad"); return; }
        try {
          await db.collection(K.profiles).doc(p.uid).update({ display_name: yeni });
          await ZG.modKaydet(p.uid, yeni, "ad_degistir", "Eski ad: " + p.display_name);
          msg((p.display_name||"") + " → " + yeni, "ok");
          loadMembers(); loadUsers();
        } catch(e){ msg("Değiştirilemedi: "+e.message,"bad"); }
      };

      var sb = document.createElement("button");
      sb.className="del"; sb.textContent="Şifre bağlantısı gönder"; sb.style.borderColor="var(--border)"; sb.style.color="#6ee0a8";
      sb.title = "Üye kendi şifresini belirlesin diye sıfırlama postası yollar";
      sb.onclick = function(){
        var mail = prompt("Şifre sıfırlama bağlantısı gönderilecek e-posta:", p.email || "");
        if (mail === null) return;
        mail = mail.trim();
        if (!mail){ msg("E-posta gerekli.","bad"); return; }
        ZG.auth.sendPasswordResetEmail(mail, {
          url: location.origin + location.pathname.replace(/yonetim\.html$/,"") + "sifre-yenile.html"
        }).then(function(){
          msg("Sıfırlama bağlantısı " + mail + " adresine gönderildi.","ok");
          ZG.modKaydet(p.uid, p.display_name, "sifre_baglantisi", mail);
        }).catch(function(err){ msg("Gönderilemedi: " + err.message, "bad"); });
      };

      el.appendChild(ad); el.appendChild(ab); el.appendChild(sb);
      L.appendChild(el);
    });
  }

  /* ---------- özet ---------- */
  async function loadStats(){
    var box = $("statRow");
    var out = [];
    try {
      var nw = await db.collection(K.news).get();
      var gm = await db.collection(K.games).get();
      var pr = await db.collection(K.profiles).get();
      var sc = await db.collection(K.scores).get();
      var th = await db.collection(K.threads).get();
      var toplam = 0;
      sc.forEach(function(d){ toplam += (d.data().duration_seconds || 0); });
      out.push(["Haber", nw.size]);
      out.push(["Oyun", gm.size]);
      out.push(["Üye", pr.size]);
      out.push(["Skor kaydı", sc.size]);
      out.push(["Forum konusu", th.size]);
      out.push(["Toplam oyun süresi", ZG.fmtDuration(toplam)]);
    } catch(e){
      out.push(["Durum", "okunamadı"]);
    }
    box.innerHTML = "";
    out.forEach(function(p){
      var el = document.createElement("div");
      el.className = "stat-box";
      el.innerHTML = '<b>'+p[1]+'</b><span>'+p[0]+'</span>';
      box.appendChild(el);
    });
  }

  /* ---------- çalıştır ---------- */
  await loadStats();
  await loadNews();
  await loadGames();
  await loadForum();
  await loadUsers();
  await loadScores();
  await loadReports();
  await loadWords();
  await loadLog();
  if (allowed.indexOf("settings") >= 0) await ayarlariYukle();
  if (allowed.indexOf("members") >= 0) await loadMembers();
})();

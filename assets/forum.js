/* =========================================================
   ZatssNetwork — oyuncu forumu (FIREBASE)
   forum.html            → konu listesi + yeni konu
   forum.html?konu=ID    → konu ve cevapları
   ========================================================= */
(async function(){
  "use strict";
  ZG.setTheme(ZG.currentTheme());

  var $ = function(id){ return document.getElementById(id); };
  var K = ZG.K;
  function esc(s){ return ZG.escapeHtml(s); }

  var db = ZG.initFirebase();
  var user = null, susturma = null, profiller = {};

  var chip = $("userChip"), chipName = $("chipName"), authBtn = $("authBtn");

  if (db){
    user = await ZG.getUser();
    if (user){
      if (chip) chip.style.display = "inline-flex";
      if (chipName) chipName.textContent = ZG.displayName(user);
      authBtn.textContent = "Çıkış Yap";
      authBtn.onclick = async function(){ await ZG.auth.signOut(); location.reload(); };
      $("newBox").style.display = "block";
      $("loginNote").style.display = "none";
      var pv = await ZG.profil(user);
      if (!pv) pv = await ZG.profilOlustur(user);
      if (pv){
        profiller[ZG.uidAl(user)] = pv;
        var av = $("chipAv");
        if (av) av.innerHTML = ZG.avatarHtml(pv, 22);
      }
    } else {
      authBtn.onclick = function(){ location.href = "giris.html?don=forum.html"; };
    }
  } else {
    authBtn.onclick = function(){ location.href = "giris.html"; };
  }

  await ZG.loadBanned();
  susturma = await ZG.susturmaDurumu();

  var threadId = new URLSearchParams(location.search).get("konu");

  /* =========================================================
     KONU SAYFASI
     ========================================================= */
  if (threadId){
    $("newBox").style.display = "none";
    $("loginNote").style.display = "none";
    var f = document.querySelector(".filter");
    if (f) f.style.display = "none";

    var t = null;
    try {
      var d = await db.collection(K.threads).doc(threadId).get();
      if (d.exists) t = Object.assign({ id: d.id }, d.data());
    } catch(e){}

    if (!t){
      $("threadList").innerHTML = '<p class="muted">Konu bulunamadı. <a href="forum.html" style="color:var(--accent)">Foruma dön</a></p>';
      return;
    }

    // yazar profili
    if (t.uid && !profiller[t.uid]){
      try {
        var pd = await db.collection(K.profiles).doc(t.uid).get();
        if (pd.exists) profiller[t.uid] = pd.data();
      } catch(e){}
    }
    var yazar = profiller[t.uid] || { display_name: t.display_name };
    var uv = ZG.unvan(yazar.loyalty || 0);

    var head = document.createElement("div");
    head.style.cssText = "border:1px solid var(--border);border-radius:16px;background:var(--surface);padding:clamp(18px,3vw,26px);margin-bottom:14px";
    head.innerHTML =
      '<div style="display:flex;gap:12px;align-items:center;margin-bottom:12px">'+
        ZG.avatarHtml(yazar, 44)+
        '<div><div style="font-weight:800">'+esc(yazar.display_name || "Oyuncu")+'</div>'+
        '<div style="font-size:.72rem;color:var(--muted);margin-top:2px">'+
          '<span class="cat">'+esc(t.category||"Genel")+'</span> · '+ZG.fmtDate(t.created_at)+'</div></div>'+
        '<div style="margin-left:auto">'+ZG.unvanHtml(yazar.loyalty||0, true)+'</div>'+
      '</div>'+
      '<h1 style="font-size:clamp(1.25rem,2.6vw,1.7rem);margin:0 0 12px">'+
        esc(ZG.findBanned(t.title) ? "[uygunsuz başlık gizlendi]" : t.title)+'</h1>'+
      '<p style="margin:0;white-space:pre-line;line-height:1.7">'+
        esc(ZG.findBanned(t.body) ? "[uygunsuz içerik gizlendi]" : t.body)+'</p>'+
      (t.locked ? '<p style="color:#e08a83;font-size:.8rem;margin:14px 0 0">Bu konu kilitli.</p>' : '')+
      '<div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border)">'+
        '<a href="forum.html" style="color:var(--accent);font-size:.8rem;font-weight:700;text-decoration:none">← Foruma dön</a></div>';
    $("threadList").innerHTML = "";
    $("threadList").appendChild(head);

    // cevaplar
    var cevaplar = [];
    try {
      var rs = await db.collection(K.replies).where("thread_id","==",threadId)
        .orderBy("created_at","asc").limit(200).get();
      rs.forEach(function(d2){ cevaplar.push(Object.assign({ id: d2.id }, d2.data())); });
    } catch(e){}

    // cevap yazarı profilleri
    var uidler = [];
    cevaplar.forEach(function(r){ if (r.uid && uidler.indexOf(r.uid) < 0) uidler.push(r.uid); });
    for (var i=0;i<uidler.length;i++){
      if (profiller[uidler[i]]) continue;
      try {
        var q = await db.collection(K.profiles).doc(uidler[i]).get();
        if (q.exists) profiller[uidler[i]] = q.data();
      } catch(e){}
    }

    var rb = document.createElement("div");
    rb.innerHTML = '<h2 style="font-size:1rem;margin:22px 0 12px">Cevaplar ('+cevaplar.length+')</h2>';
    if (!cevaplar.length){
      rb.innerHTML += '<p class="muted">Henüz cevap yok. İlk cevabı sen yaz.</p>';
    } else {
      cevaplar.forEach(function(r){
        var pr = profiller[r.uid] || { display_name: r.display_name };
        var el = document.createElement("div");
        el.style.cssText = "border:1px solid var(--border);border-radius:13px;background:var(--surface);padding:14px 16px;margin-bottom:10px;display:flex;gap:12px";
        el.title = "Şikâyet etmek için sağ tıkla";
        el.style.cursor = "context-menu";
        el.innerHTML =
          '<div style="flex:0 0 auto">'+ZG.avatarHtml(pr, 36)+'</div>'+
          '<div style="flex:1;min-width:0">'+
            '<div style="font-size:.74rem;color:var(--muted);margin-bottom:7px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">'+
              '<b style="color:var(--accent)">'+esc(pr.display_name||"Oyuncu")+'</b>'+
              ZG.unvanHtml(pr.loyalty||0, true)+
              '<span>'+ZG.fmtDate(r.created_at)+'</span></div>'+
            '<div style="white-space:pre-line;line-height:1.65;font-size:.88rem">'+
              esc(ZG.findBanned(r.body) ? "[uygunsuz içerik gizlendi]" : r.body)+'</div>'+
          '</div>';
        el.addEventListener("contextmenu", async function(ev){
          ev.preventDefault();
          var sebep = prompt("\"" + (pr.display_name||"Oyuncu") + "\" adlı üyenin cevabını şikâyet ediyorsun.\n\nSebep yaz (boş bırakabilirsin):", "");
          if (sebep === null) return;
          var x = await ZG.sikayetEt(r.uid, pr.display_name, "forum", r.body, sebep);
          if (x.error) ZG.toast("Şikâyet gönderilemedi: " + x.error.message, "bad");
          else ZG.toast("Şikâyetin yöneticiye iletildi.", "good");
        });
        rb.appendChild(el);
      });
    }
    $("threadList").appendChild(rb);

    // cevap yazma
    if (t.locked){
      var ln = document.createElement("div");
      ln.className = "lock-note";
      ln.textContent = "Bu konu kilitli. Yeni cevap yazılamaz.";
      $("threadList").appendChild(ln);
    } else if (!user){
      var ln2 = document.createElement("div");
      ln2.className = "lock-note";
      ln2.innerHTML = 'Cevap yazmak için <a href="giris.html?don=forum.html" style="color:var(--accent);font-weight:700">giriş yap</a>.';
      $("threadList").appendChild(ln2);
    } else if (susturma){
      var ln3 = document.createElement("div");
      ln3.className = "lock-note";
      ln3.textContent = ZG.susturmaMetni(susturma) + " — bu süre boyunca cevap yazamazsın.";
      $("threadList").appendChild(ln3);
    } else {
      var form = document.createElement("div");
      form.className = "newbox";
      form.style.marginTop = "18px";
      form.innerHTML = '<h2>Cevap yaz</h2><div class="msg form-msg" id="rMsg"></div>'+
        '<label class="field"><span>Mesajın</span><textarea id="rBody" maxlength="5000" placeholder="Düşünceni yaz..."></textarea></label>'+
        '<button class="btn primary" id="rAdd">Gönder</button>';
      $("threadList").appendChild(form);

      $("rAdd").onclick = async function(){
        var m = $("rMsg");
        var body = ($("rBody").value || "").trim();
        if (!body){ m.className = "form-msg show bad"; m.textContent = "Mesaj boş olamaz."; return; }
        if (ZG.findBanned(body)){ m.className = "form-msg show bad"; m.textContent = "Mesajında uygunsuz bir ifade var."; return; }
        var b = $("rAdd"); b.disabled = true; b.textContent = "Gönderiliyor…";
        try {
          await db.collection(K.replies).add({
            thread_id: threadId, uid: ZG.uidAl(user),
            display_name: ZG.displayName(user), body: body,
            created_at: ZG.F.serverTimestamp()
          });
          // sayacı ve puanı güncelle
          await artir(threadId, "reply_count", 1);
          await puan(ZG.uidAl(user), 25);
          location.reload();
        } catch(e){
          b.disabled = false; b.textContent = "Gönder";
          m.className = "form-msg show bad"; m.textContent = "Gönderilemedi: " + e.message;
        }
      };
    }
    return;
  }

  /* =========================================================
     KONU LİSTESİ
     ========================================================= */
  var cat = "all";
  var all = [];

  async function artir(id, alan, miktar){
    try {
      await db.collection(K.threads).doc(id).update({ reply_count: ZG.F.increment(miktar) });
    } catch(e){}
  }

  async function puan(uid, miktar){
    try {
      await db.collection(K.profiles).doc(uid).update({ loyalty: ZG.F.increment(miktar) });
    } catch(e){}
  }

  async function profilYukle(uidler){
    var eksik = uidler.filter(function(i){ return i && !profiller[i]; });
    for (var i=0;i<eksik.length;i++){
      try {
        var d = await db.collection(K.profiles).doc(eksik[i]).get();
        if (d.exists) profiller[eksik[i]] = d.data();
      } catch(e){}
    }
  }

  async function load(){
    var L = $("threadList");
    try {
      var s = await db.collection(K.threads)
        .orderBy("created_at","desc").limit(120).get();
      all = [];
      s.forEach(function(d){ all.push(Object.assign({ id: d.id }, d.data())); });
      // sabit konular başa
      all.sort(function(a,b){ return (b.pinned?1:0) - (a.pinned?1:0); });
      await profilYukle(all.map(function(x){ return x.uid; }));
      paint();
    } catch(e){
      L.innerHTML = '<p class="muted">Konular okunamadı: '+esc(e.message)+'</p>';
    }
  }

  function paint(){
    var L = $("threadList");
    var rows = all.filter(function(t){ return cat === "all" || t.category === cat; });
    if (!rows.length){
      L.innerHTML = '<p class="muted">Bu kategoride henüz konu yok.'+
        (user ? ' İlk konuyu sen aç.' : ' Konu açmak için giriş yap.')+'</p>';
      return;
    }
    L.innerHTML = "";
    rows.forEach(function(t){
      var pr = profiller[t.uid] || { display_name: t.display_name };
      var el = document.createElement("a");
      el.className = "thread";
      el.href = "forum.html?konu=" + t.id;
      el.style.textDecoration = "none";
      el.innerHTML =
        '<div style="flex:0 0 auto">'+ZG.avatarHtml(pr, 40)+'</div>'+
        '<div class="main"><h3>'+(t.pinned ? '<span class="pin">📌 </span>' : '')+
          esc(ZG.findBanned(t.title) ? "[uygunsuz başlık gizlendi]" : t.title)+
          (t.locked ? ' <span style="color:#e08a83;font-size:.72rem">KİLİTLİ</span>' : '')+'</h3>'+
          '<div class="meta"><span class="cat">'+esc(t.category||"Genel")+'</span>'+
          '<span>'+esc(pr.display_name||"Oyuncu")+'</span>'+
          ZG.unvanHtml(pr.loyalty||0, true)+
          '<span>'+ZG.fmtDate(t.created_at)+'</span></div></div>'+
        '<div class="cnt"><b>'+(t.reply_count||0)+'</b><span>cevap</span></div>';
      L.appendChild(el);
    });
  }

  document.querySelectorAll(".filter button").forEach(function(b){
    b.addEventListener("click", function(){
      document.querySelectorAll(".filter button").forEach(function(o){ o.setAttribute("aria-pressed","false"); });
      b.setAttribute("aria-pressed","true");
      cat = b.getAttribute("data-cat");
      paint();
    });
  });

  $("tAdd").onclick = async function(){
    var m = $("newMsg");
    var title = ($("tTitle").value || "").trim();
    var body = ($("tBody").value || "").trim();
    if (!user){ m.className = "form-msg show bad"; m.textContent = "Konu açmak için giriş yapmalısın."; return; }
    if (susturma){ m.className = "form-msg show bad"; m.textContent = ZG.susturmaMetni(susturma); return; }
    if (title.length < 3){ m.className = "form-msg show bad"; m.textContent = "Başlık en az 3 karakter olmalı."; return; }
    if (!body){ m.className = "form-msg show bad"; m.textContent = "İçerik boş olamaz."; return; }
    if (ZG.findBanned(title) || ZG.findBanned(body)){
      m.className = "form-msg show bad"; m.textContent = "İçerikte uygunsuz bir ifade var."; return;
    }
    var b = $("tAdd"); b.disabled = true; b.textContent = "Açılıyor…";
    try {
      var ref = await db.collection(K.threads).add({
        uid: ZG.uidAl(user), display_name: ZG.displayName(user),
        title: title, body: body, category: $("tCat").value,
        pinned: false, locked: false, reply_count: 0,
        created_at: ZG.F.serverTimestamp()
      });
      await puan(ZG.uidAl(user), 60);
      location.href = "forum.html?konu=" + ref.id;
    } catch(e){
      b.disabled = false; b.textContent = "Konuyu Aç";
      m.className = "form-msg show bad"; m.textContent = "Açılamadı: " + e.message;
    }
  };

  await load();
})();

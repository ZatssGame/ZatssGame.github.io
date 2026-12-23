/* =========================================================
   ZatssNetwork — ana sayfa (FIREBASE)
   Haberler, oyunlar, haftalık/aylık sıralamalar, istatistikler
   ========================================================= */
(async function(){
  "use strict";
  ZG.setTheme(ZG.currentTheme());

  var $ = function(id){ return document.getElementById(id); };
  var K = ZG.K;

  var burger = $("burger");
  if (burger) burger.addEventListener("click", function(){ $("nav").classList.toggle("open"); });

  var db = ZG.initFirebase();

  /* ---------- oturum rozeti ---------- */
  var chip = $("userChip"), chipName = $("chipName"), authBtn = $("authBtn");
  async function paintAuth(){
    if (!db){ authBtn.textContent = "Giriş Yap"; authBtn.onclick = function(){ location.href="giris.html"; }; return; }
    var u = await ZG.getUser();
    if (u){
      chip.style.display = "inline-flex";
      chipName.textContent = ZG.displayName(u);
      var av = $("chipAv");
      var p = await ZG.profil(u);
      if (av && p) av.innerHTML = ZG.avatarHtml(p, 22);
      authBtn.textContent = "Çıkış Yap";
      authBtn.onclick = async function(){ await ZG.auth.signOut(); location.reload(); };
    } else {
      chip.style.display = "none";
      authBtn.textContent = "Giriş Yap";
      authBtn.onclick = function(){ location.href = "giris.html"; };
    }
  }

  await ZG.ayarlariYukle();
  await paintAuth();

  /* ---------- örnek içerik ---------- */
  var YEDEK_HABER = [
    { title:"Son Kale: Zombi Savunma yayında — orman artık daha karanlık",
      body:"İlk oyunumuz yayında. Dinamik ışıklandırma, sis katmanı, altı zombi türü ve altı yapı ile geldi. Önümüzdeki hafta zorluk dengesi güncellemesi geliyor.",
      tag:"Duyuru", pinned:true, created_at: new Date("2026-12-22T10:00:00Z") },
    { title:"Canlı sohbet odası açıldı", body:"Üyeler artık aynı alanda buluşup WASD ile gezinebiliyor. Yakınlık sohbeti sayesinde sadece yanındakiler duyuyor.", tag:"Topluluk", created_at:new Date("2026-12-20T14:00:00Z") },
    { title:"Haftalık turnuva başlıyor", body:"Cumartesi 21:00'de Discord'da buluşuyoruz. En yüksek dalgaya ulaşan oyuncu tabloya yazılıyor.", tag:"Etkinlik", created_at:new Date("2026-12-19T12:00:00Z") }
  ];

  var YEDEK_OYUN = [
    { slug:"son-kale", title:"Son Kale: Zombi Savunma", tagline:"Ormanın ortasında bir sığınak. Dalgalar halinde gelen sürüyü durdur, savunmanı kur, ayakta kal.", status:"playable", badge:"Yeni", url:"oyun/son-kale.html" },
    { slug:"kule-hatti", title:"Kule Hattı", tagline:"Kaynak topla, hattını kur, düşman konvoyunu geçirmeden durdur. Kış temasıyla geliyor.", status:"soon", badge:"Yapımda" },
    { slug:"kizil-vadi", title:"Kızıl Vadi", tagline:"Hızlı tempolu hayatta kalma. Kısıtlı cephane, sınırlı ışık, tek çıkış yolu.", status:"soon", badge:"Fikir" }
  ];

  /* ---------- haberler ---------- */
  function renderNews(rows){
    var big = rows.filter(function(r){ return r.pinned; })[0] || rows[0];
    var rest = rows.filter(function(r){ return r !== big; }).slice(0,3);
    var html = '<article class="post big"><div class="bar"></div><div class="in">'+
      '<div class="meta">'+(big.pinned?'<span class="pin">Öne çıkan</span>':'')+
      '<span>'+ZG.fmtDate(big.created_at)+'</span>'+(big.tag?'<span>·</span><span>'+ZG.escapeHtml(big.tag)+'</span>':'')+'</div>'+
      '<h3>'+ZG.escapeHtml(big.title)+'</h3><p>'+ZG.escapeHtml(big.body)+'</p></div></article>'+
      '<div class="mini-list">';
    rest.forEach(function(r){
      html += '<div class="mini"><div class="m">'+ZG.escapeHtml(r.tag||"Haber")+'</div>'+
        '<h4>'+ZG.escapeHtml(r.title)+'</h4><p>'+ZG.escapeHtml(r.body)+'</p></div>';
    });
    html += '</div>';
    $("newsGrid").innerHTML = html;
  }

  async function loadNews(){
    if (db){
      try {
        var s = await db.collection(K.news).orderBy("created_at","desc").limit(6).get();
        var rows = [];
        s.forEach(function(d){ rows.push(Object.assign({ id:d.id }, d.data())); });
        if (rows.length){ renderNews(rows); return; }
      } catch(e){}
    }
    renderNews(YEDEK_HABER);
  }

  /* ---------- oyunlar ---------- */
  function paintCover(cv, slug){
    var c = cv.getContext("2d"), w = cv.width, h = cv.height;
    var pal = slug==="kule-hatti" ? {a:"#111a24",b:"#06090d",m:"#2a3a4d",m2:"#3b5273",l:"150,200,255"}
            : slug==="kizil-vadi" ? {a:"#221114",b:"#0a0607",m:"#43211f",m2:"#5c2a26",l:"255,140,90"}
            : {a:"#151d14",b:"#070a07",m:"#2c3a26",m2:"#3c4f33",l:"190,200,90"};
    var g = c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,pal.a); g.addColorStop(1,pal.b);
    c.fillStyle=g; c.fillRect(0,0,w,h);
    for (var t=0;t<9;t++){
      var bx=t*(w/8)+Math.random()*18-9, bh=40+Math.random()*70, bw=9+Math.random()*7;
      c.fillStyle = t%2?pal.m:pal.m2;
      c.beginPath();c.moveTo(bx-bw/2,h);c.lineTo(bx,h-bh);c.lineTo(bx+bw/2,h);c.closePath();c.fill();
    }
    var cx=w*.5, cy=h*.62;
    var rg=c.createRadialGradient(cx,cy,0,cx,cy,w*.42);
    rg.addColorStop(0,"rgba("+pal.l+",.30)"); rg.addColorStop(1,"rgba("+pal.l+",0)");
    c.fillStyle=rg;c.beginPath();c.arc(cx,cy,w*.42,0,6.283);c.fill();
    var vg=c.createRadialGradient(w/2,h/2,h*.25,w/2,h/2,h*.95);
    vg.addColorStop(0,"rgba(0,0,0,0)");vg.addColorStop(1,"rgba(0,0,0,.72)");
    c.fillStyle=vg;c.fillRect(0,0,w,h);
  }

  function renderGames(rows){
    var grid = $("gameGrid");
    grid.innerHTML = "";
    rows.forEach(function(gm){
      var playable = gm.status === "playable";
      var el = document.createElement(playable && gm.url ? "a" : "div");
      el.className = "game";
      if (playable && gm.url) el.href = gm.url;
      el.innerHTML =
        '<div class="thumb"><canvas></canvas><span class="badge'+(playable?' new':'')+'">'+
          ZG.escapeHtml(gm.badge||"")+'</span></div>'+
        '<div class="body"><h3>'+ZG.escapeHtml(gm.title)+'</h3><p>'+ZG.escapeHtml(gm.tagline||"")+'</p>'+
        '<div class="foot"><span>'+(playable?"Oynanabilir":"Yakında")+'</span>'+
        '<span class="play">'+(playable?"Oyna →":"Yakında")+'</span></div></div>';
      grid.appendChild(el);
    });
    grid.querySelectorAll("canvas").forEach(function(cv,i){
      cv.width=560; cv.height=350; paintCover(cv, rows[i].slug);
    });
  }

  async function loadGames(){
    if (db){
      try {
        var s = await db.collection(K.games).orderBy("sort_order","asc").get();
        var rows = [];
        s.forEach(function(d){ rows.push(Object.assign({ id:d.id, slug:d.id }, d.data())); });
        if (rows.length){ renderGames(rows); return; }
      } catch(e){}
    }
    renderGames(YEDEK_OYUN);
  }

  /* ---------- sıralamalar ---------- */
  var lbBody = $("lbBody"), lbWhen = $("lbWhen");

  function periodStart(p){
    var d = new Date();
    if (p === "week"){ var gun = (d.getDay()+6)%7; d.setDate(d.getDate()-gun); d.setHours(0,0,0,0); return d; }
    if (p === "month"){ d.setDate(1); d.setHours(0,0,0,0); return d; }
    return new Date(0);
  }
  function periodLabel(p){
    return p === "week" ? "Bu hafta" : p === "month" ? "Bu ay" : "Tüm zamanlar";
  }

  async function loadLadder(p){
    lbWhen.textContent = periodLabel(p);
    document.querySelectorAll("#ranks .seg button").forEach(function(b){
      b.setAttribute("aria-pressed", String(b.getAttribute("data-period") === p));
    });

    if (!db){
      lbBody.innerHTML = '<tr><td colspan="6" class="muted" style="padding:20px">Sıralama için sunucu bağlantısı gerekiyor.</td></tr>';
      return;
    }

    var bas = periodStart(p);
    try {
      var s = await db.collection(K.scores)
        .where("created_at", ">=", bas)
        .orderBy("created_at","desc").limit(300).get();

      var kayitlar = [];
      s.forEach(function(d){ kayitlar.push(d.data()); });

      if (!kayitlar.length){
        lbBody.innerHTML = '<tr><td colspan="6" class="muted" style="padding:20px">Bu dönemde henüz kayıtlı skor yok. İlk sen oyna!</td></tr>';
        return;
      }

      // oyuncu bazında topla
      var byUser = {};
      kayitlar.forEach(function(r){
        var anahtar = r.uid || r.display_name;
        if (!byUser[anahtar]) byUser[anahtar] = { name: r.display_name || "Oyuncu", uid: r.uid,
          game: r.game_slug, best:0, time:0, last: r.created_at };
        byUser[anahtar].best = Math.max(byUser[anahtar].best, r.score || 0);
        byUser[anahtar].time += (r.duration_seconds || 0);
        var t = r.created_at ? r.created_at.toDate().getTime() : 0;
        var lt = byUser[anahtar].last ? byUser[anahtar].last.toDate().getTime() : 0;
        if (t > lt) byUser[anahtar].last = r.created_at;
      });

      var rows = Object.keys(byUser).map(function(k){ return byUser[k]; })
        .sort(function(a,b){ return b.best - a.best; }).slice(0,20);

      lbBody.innerHTML = "";
      rows.forEach(function(r,i){
        var tr = document.createElement("tr");
        tr.innerHTML =
          '<td class="rank'+(i<3?" top":"")+'">'+(i+1)+'</td>'+
          '<td><div class="who"><span class="av">'+ZG.escapeHtml(r.name.slice(0,1).toUpperCase())+'</span>'+
            ZG.escapeHtml(r.name)+'</div></td>'+
          '<td style="color:var(--muted)">'+ZG.escapeHtml(r.game||"Son Kale")+'</td>'+
          '<td class="num">'+r.best+'</td>'+
          '<td class="sure">'+ZG.fmtDuration(r.time)+'</td>'+
          '<td class="num" style="color:var(--muted);font-weight:600">'+ZG.fmtDate(r.last)+'</td>';
        lbBody.appendChild(tr);
      });
    } catch(e){
      lbBody.innerHTML = '<tr><td colspan="6" class="muted" style="padding:20px">'+
        'Sıralama okunamadı: '+ZG.escapeHtml(e.message)+'</td></tr>';
    }
  }

  document.querySelectorAll("#ranks .seg button").forEach(function(b){
    b.addEventListener("click", function(){ loadLadder(b.getAttribute("data-period")); });
  });

  /* ---------- istatistikler ---------- */
  async function loadStats(){
    var elP = $("sPlayers"), elR = $("sRuns"), elT = $("sTime");
    if (!db){ elP.textContent="—"; elR.textContent="—"; elT.textContent="—"; return; }
    try {
      var s = await db.collection(K.scores).limit(1000).get();
      var toplam = 0, adet = s.size;
      var oyuncular = {};
      s.forEach(function(d){
        var r = d.data();
        toplam += (r.duration_seconds || 0);
        if (r.uid) oyuncular[r.uid] = 1;
      });
      elR.textContent = adet.toLocaleString("tr-TR");
      elT.textContent = ZG.fmtDuration(toplam);
      elP.textContent = Object.keys(oyuncular).length.toLocaleString("tr-TR");
    } catch(e){ elP.textContent="—"; elR.textContent="—"; elT.textContent="—"; }
  }

  await loadNews();
  await loadGames();
  await loadLadder("week");
  await loadStats();
})();

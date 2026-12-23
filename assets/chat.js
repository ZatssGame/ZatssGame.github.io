/* =========================================================
   ZatssNetwork — canlı sohbet odası (FIREBASE)
   Mesajlar ve oyuncu konumları Firestore'da tutulur,
   onSnapshot ile canlı akar.
   ========================================================= */
(async function(){
  "use strict";
  ZG.setTheme(ZG.currentTheme());

  var $ = function(id){ return document.getElementById(id); };
  var K = ZG.K;

  /* ---------- tuval ---------- */
  var cv = $("stage"), ctx = cv.getContext("2d");
  var W = 0, H = 0;
  function size(){
    var r = cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.max(400, r.width * d);
    cv.height = Math.max(280, r.height * d);
    W = cv.width; H = cv.height;
  }
  addEventListener("resize", size);

  var AREA = 1400;
  var me = { x:0, y:0, sw:0 };
  var joined = false;
  var peers = {};
  var myColor = "#8b7bff";
  var COLORS = ["#8b7bff","#3ecf8e","#e0554d","#f0a848","#4fa8e0","#d470c8","#a8c47a"];

  /* ---------- yardımcılar ---------- */
  var msgs = $("msgs");

  /* ---------- 20 saniyede silinen mesajlar ---------- */
  // Her mesaj, yazildigi andan itibaren 20 saniye gorunur; sonra
  // hem listeden kalkar hem veritabanindan silinir.
  var OMUR = 20000;   // 20 saniye

  // Ekranda suresi dolan mesajlari kaldir
  setInterval(function(){
    var simdi = Date.now();
    var kutular = msgs.querySelectorAll(".msg[data-bitis]");
    for (var i = 0; i < kutular.length; i++){
      var k = kutular[i];
      var bitis = parseInt(k.getAttribute("data-bitis"), 10);
      if (bitis && simdi >= bitis){
        k.style.transition = "opacity .4s";
        k.style.opacity = "0";
        (function(el){ setTimeout(function(){ if(el.parentNode) el.parentNode.removeChild(el); }, 420); })(k);
      }
    }
  }, 1000);

  // Veritabanindaki suresi dolmus mesajlari sil
  async function eskiMesajlariSil(){
    if (!joined) return;
    try {
      var sinir = new Date(Date.now() - OMUR);
      var eski = await db.collection(K.messages)
        .where("created_at", "<", sinir)
        .limit(40).get();
      if (eski.empty) return;
      var isler = [];
      eski.forEach(function(d){ isler.push(d.ref.delete().catch(function(){})); });
      await Promise.all(isler);
    } catch(e){}
  }
  setInterval(eskiMesajlariSil, 5000);


  // Yalnızca mesaj listesini kaydırır; sayfa yerinde kalır.
  // Kullanıcı yukarıda eski mesajları okuyorsa aşağı çekmez.
  var enAlt = true;
  msgs.addEventListener("scroll", function(){
    enAlt = (msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight) < 60;
  });
  function kaydir(){
    if (!enAlt) return;
    msgs.scrollTop = msgs.scrollHeight;
  }
  function addMsg(who, body, cls, color, meta){
    var d = document.createElement("div");
    d.className = "msg" + (cls ? " " + cls : "");
    if (cls === "sys"){
      d.textContent = body;
      msgs.appendChild(d); kaydir(); return;
    }

    var m = meta || {};
    // 20 saniye sonra silinecek: bitis damgasi
    if (!m.baslangic) m.baslangic = Date.now();
    d.setAttribute("data-bitis", String(m.baslangic + OMUR));
    var av = ZG.avatarHtml({ display_name: who, avatar_url: m.avatar_url, avatar_preset: m.avatar_preset }, 34);
    var liked = m.likes || 0;
    var id = m.id || "";

    d.innerHTML =
      '<div style="flex:0 0 auto">'+av+'</div>'+
      '<div class="balon">'+
        '<div class="ust">'+
          '<span class="who">'+ZG.escapeHtml(who)+'</span>'+
          (m.loyalty != null ? ZG.unvanHtml(m.loyalty, true) : '')+
          '<span class="when">'+(m.saat||"")+'</span>'+
        '</div>'+
        '<div class="body">'+ZG.escapeHtml(body)+'</div>'+
      '</div>';
    msgs.appendChild(d);
    kaydir();
  }


  /* ---------- Firebase ---------- */
  var db = ZG.initFirebase();
  if (!db){
    addMsg(null, "Sunucu bağlantısı kurulamadı.", "sys");
    var g = $("gate");
    if (g) g.innerHTML = '<div class="in"><div class="lock">⚠️</div><h3>Bağlantı kurulamadı</h3>'+
      '<p>assets/config.js dosyasındaki Firebase bilgilerini kontrol et.</p></div>';
    return;
  }

  var user = await ZG.getUser();
  var chip = $("userChip"), chipName = $("chipName"), authBtn = $("authBtn");
  var profil = null;

  function chipAvatar(){
    var av = $("chipAv");
    if (av && profil) av.innerHTML = ZG.avatarHtml(profil, 22);
  }

  function paintAuth(){
    if (user){
      if (chip) chip.style.display = "inline-flex";
      if (chipName) chipName.textContent = ZG.displayName(user);
      authBtn.textContent = "Çıkış Yap";
      authBtn.onclick = async function(){
        await leavePresence();
        await ZG.auth.signOut();
        location.reload();
      };
      $("gateLogin").style.display = "none";
      $("gateRoom").style.display = "block";
      $("nick").value = ZG.displayName(user);
      chipAvatar();
    } else {
      if (chip) chip.style.display = "none";
      authBtn.textContent = "Giriş Yap";
      authBtn.onclick = function(){ location.href = "giris.html?don=chat.html"; };
      $("gateLogin").style.display = "block";
      $("gateRoom").style.display = "none";
    }
  }
  paintAuth();
  $("gateJoinBtn").onclick = function(){ location.href = "giris.html?don=chat.html"; };

  if (user){
    var h = 0;
    var uidm = ZG.uidAl(user);
    for (var i = 0; i < String(uidm).length; i++) h = (h * 31 + String(uidm).charCodeAt(i)) % 997;
    myColor = COLORS[h % COLORS.length];
    profil = await ZG.profil(user);
    if (!profil) profil = await ZG.profilOlustur(user);
    chipAvatar();
  }

  /* ---------- odaya katılma ---------- */
  var myName = "—";
  var unMsg = null, unPresence = null;

  async function joinRoom(){
    if (!user){ addMsg(null, "Odaya girmek için önce giriş yapmalısın.", "sys"); return; }
    myName = (($("nick").value || "").trim() || ZG.displayName(user)).slice(0, 16);

    $("myName").textContent = myName;
    $("gate").style.display = "none";
    $("chatInput").disabled = false;
    $("sendBtn").disabled = false;
    $("chatInput").focus();
    joined = true;
    addMsg(null, "Odaya katıldın, " + myName + ". WASD ile yürü, diğerlerinin yanına gel.", "sys");

    // küfür listesi ve susturma kontrolü
    await ZG.loadBanned();
    var sust = await ZG.susturmaDurumu();
    if (sust){
      addMsg(null, ZG.susturmaMetni(sust) + " — okuyabilirsin ama mesaj yazamazsın.", "sys");
      $("chatInput").disabled = true;
      $("sendBtn").disabled = true;
      $("chatInput").placeholder = "Susturulmuşsun";
    }

    // son 40 mesaj
    try {
      var son = await db.collection(K.messages).orderBy("created_at", "desc").limit(20).get();
      var dizi = [];
      son.forEach(function(d){ dizi.push(Object.assign({ id: d.id }, d.data())); });
      dizi.reverse().forEach(function(m){
        var b = ZG.findBanned(m.body);
        addMsg(m.display_name, b ? "[uygunsuz ifade gizlendi]" : m.body,
          m.uid === ZG.uidAl(user) ? "me" : null, null,
          { id: m.id, likes: m.likes || 0, saat: ZG.fmtSaat(m.created_at),
            baslangic: m.created_at ? new Date(m.created_at.toDate()).getTime() : Date.now(),
            loyalty: (m.uid === ZG.uidAl(user) && profil) ? profil.loyalty : null,
            avatar_url: (m.uid === ZG.uidAl(user) && profil) ? profil.avatar_url : null,
            avatar_preset: (m.uid === ZG.uidAl(user) && profil) ? profil.avatar_preset : null });
      });
    } catch(e){}

    await pushPresence();

    // canlı mesaj akışı
    unMsg = db.collection(K.messages)
      .orderBy("created_at", "desc").limit(1)
      .onSnapshot(function(snap){
        snap.docChanges().forEach(function(ch){
          if (ch.type !== "added") return;
          var m = ch.doc.data();
          if (!m || m.uid === ZG.uidAl(user)) return;
          if (joined && m.created_at && (Date.now() - new Date(m.created_at.toDate()).getTime()) > 8000) return;
          var b = ZG.findBanned(m.body);
          addMsg(m.display_name, b ? "[uygunsuz ifade gizlendi]" : m.body, null, null,
            { id: ch.doc.id, likes: m.likes || 0, saat: ZG.fmtSaat(m.created_at),
              baslangic: m.created_at ? new Date(m.created_at.toDate()).getTime() : Date.now() });
        });
      });

    // canlı konum akışı
    unPresence = db.collection(K.presence).onSnapshot(function(snap){
      snap.forEach(function(d){
        var p = d.data();
        if (!p || d.id === ZG.uidAl(user)) return;
        peers[d.id] = { name: p.display_name, x: p.x, y: p.y, color: p.color || "#8b7bff", sw:0, last: Date.now() };
      });
      updateOnline();
    });

    startLoops();
  }

  async function pushPresence(){
    if (!user || !joined) return;
    try {
      await db.collection(K.presence).doc(ZG.uidAl(user)).set({
        display_name: myName,
        x: Math.round(me.x), y: Math.round(me.y),
        color: myColor, updated_at: ZG.F.serverTimestamp()
      }, { merge: true });
    } catch(e){}
  }

  async function leavePresence(){
    if (!user) return;
    try { await db.collection(K.presence).doc(ZG.uidAl(user)).delete(); } catch(e){}
  }

  function updateOnline(){
    var n = 0;
    for (var k in peers) if (Date.now() - peers[k].last < 30000) n++;
    $("onlineCnt").textContent = (n + (joined ? 1 : 0)) + " çevrimiçi";
  }

  $("joinBtn").onclick = joinRoom;
  $("nick").addEventListener("keydown", function(e){
    if (e.key === "Enter"){ e.preventDefault(); joinRoom(); }
  });


  /* ---------- komutlar: /sil ---------- */
  // yonetici /sil yazinca tum sohbet mesajlari silinir
  async function komutIsle(metin){
    var t = metin.trim().toLowerCase();
    if (t !== "/sil" && t !== "/temizle") return false;

    var p = profil || await ZG.profil(user);
    var rol = (p && p.role) ? p.role : "user";
    if (rol !== "owner" && rol !== "admin" && rol !== "mod"){
      addMsg(null, "Bu komutu kullanma yetkin yok.", "sys");
      return true;
    }

    try {
      var s2 = await db.collection(K.messages).limit(300).get();
      var isler = [];
      s2.forEach(function(d){ isler.push(d.ref.delete().catch(function(){})); });
      await Promise.all(isler);
      msgs.innerHTML = "";
      addMsg(null, "Sohbet temizlendi (" + isler.length + " mesaj silindi).", "sys");
      ZG.modKaydet("", "", "sohbet_temizle", isler.length + " mesaj");
    } catch(e){
      addMsg(null, "Sohbet silinemedi: " + e.message, "sys");
    }
    return true;
  }

  /* ---------- mesaj gönderme ---------- */
  $("chatForm").addEventListener("submit", async function(e){
    e.preventDefault();
    var inp = $("chatInput");
    var v = inp.value.trim();
    if (!v || !joined) return;

    // komut mu?
    if (v.charAt(0) === "/"){
      inp.value = "";
      if (await komutIsle(v)) return;
    }

    var sust = await ZG.susturmaDurumu();
    if (sust){
      ZG.toast(ZG.susturmaMetni(sust), "bad");
      inp.disabled = true; $("sendBtn").disabled = true;
      return;
    }

    var kotu = ZG.findBanned(v);
    if (kotu){
      ZG.toast("Mesajın engellendi: uygunsuz ifade içeriyor.", "bad");
      addMsg(null, "Mesajın gönderilmedi: uygunsuz ifade.", "sys");
      return;
    }

    inp.value = "";
    addMsg(myName, v, "me", null, { saat: ZG.fmtSaat(Date.now()), loyalty: profil ? profil.loyalty : null,
      avatar_url: profil ? profil.avatar_url : null, avatar_preset: profil ? profil.avatar_preset : null,
      likes: 0 });

    try {
      await db.collection(K.messages).add({
        uid: ZG.uidAl(user),
        display_name: myName,
        body: v,
        likes: 0,
        liked_by: [],
        created_at: ZG.F.serverTimestamp()
      });
    } catch(err){
      // mesaj gerçekten yazılamadı: kullanıcıya söyle ve kutuyu geri doldur
      inp.value = v;
      var neden = (err && err.code) ? err.code : ((err && err.message) || "bilinmeyen hata");
      ZG.toast("Mesaj gönderilemedi (" + neden + ")", "bad");
      addMsg(null, "Mesajın gönderilmedi: " + neden, "sys");
      return;
    }

    // puan işlemi: ayrı ve sessiz, mesaj gönderimini etkilemez
    try { await puanSohbet(); } catch(e){}
  });

  async function puanSohbet(){
    if (!user || !profil) return;
    var uid = ZG.uidAl(user);
    if (!uid) return;
    try {
      var bugun = new Date().toISOString().slice(0,10);
      var ref = db.collection(K.profiles).doc(uid);
      var d = await ref.get();
      if (!d.exists) return;
      var p = d.data() || {};
      var sayac = (p.chat_day === bugun) ? (p.chat_count || 0) : 0;
      sayac++;
      var guncel = { chat_day: bugun, chat_count: sayac };
      if (sayac <= 30){
        guncel.loyalty = ZG.F.increment(5);
        profil.loyalty = (profil.loyalty || 0) + 5;
      }
      await ref.update(guncel);
    } catch(e){
      // puan güncellenemezse sohbeti engelleme
    }
  }

  document.addEventListener("keydown", function(e){
    if (e.key !== "Enter" || !joined) return;
    var inp = $("chatInput");
    if (document.activeElement !== inp){ e.preventDefault(); inp.focus(); }
  });

  /* ---------- mesaja sağ tık: şikâyet ---------- */
  msgs.addEventListener("contextmenu", async function(e){
    var el = e.target.closest(".msg");
    if (!el || el.classList.contains("sys") || el.classList.contains("me")) return;
    e.preventDefault();
    var who = el.querySelector(".who");
    var body = el.querySelector(".body");
    if (!who || !body) return;
    var isim = who.textContent.trim();
    var metin = body.textContent.trim();
    var sebep = prompt("\"" + isim + "\" adlı oyuncunun mesajını şikâyet ediyorsun.\n\nSebep yaz (boş bırakabilirsin):", "");
    if (sebep === null) return;
    var r = await ZG.sikayetEt("", isim, "sohbet", metin, sebep);
    if (r.error) ZG.toast("Şikâyet gönderilemedi: " + r.error.message, "bad");
    else ZG.toast("Şikâyetin yöneticiye iletildi.", "good");
  });

  /* ---------- klavye ---------- */
  var keys = {};
  document.addEventListener("keydown", function(e){ keys[e.key.toLowerCase()] = true; });
  document.addEventListener("keyup", function(e){ keys[e.key.toLowerCase()] = false; });

  /* ---------- döngü ---------- */
  var last = 0, t = 0, basladi = false;
  function startLoops(){
    if (basladi) return;
    basladi = true;
    setInterval(function(){ pushPresence(); }, 180);
    setInterval(updateOnline, 5000);
    size();
    requestAnimationFrame(loop);
  }

  function loop(ts){
    var dt = Math.min(.05, (ts - last)/1000 || 0); last = ts; t += dt;

    var dx = 0, dy = 0;
    if (keys["w"] || keys["arrowup"]) dy--;
    if (keys["s"] || keys["arrowdown"]) dy++;
    if (keys["a"] || keys["arrowleft"]) dx--;
    if (keys["d"] || keys["arrowright"]) dx++;
    var sp = keys["shift"] ? 300 : 190;
    if ((dx || dy) && joined){
      var m = Math.hypot(dx, dy);
      me.x += dx/m*sp*dt; me.y += dy/m*sp*dt; me.sw += dt*9;
      var k = Math.hypot(me.x, me.y);
      if (k > AREA){ me.x = me.x/k*AREA; me.y = me.y/k*AREA; }
    }

    for (var id in peers){
      peers[id].sw += dt*7;
      if (Date.now() - peers[id].last > 45000) delete peers[id];
    }

    var near = null, bd = 1e9;
    for (var id2 in peers){
      var q = peers[id2];
      var d2 = Math.hypot(q.x - me.x, q.y - me.y);
      if (d2 < bd){ bd = d2; near = q; }
    }
    var si = $("spotInfo");
    if (joined && near && bd < 170){ si.textContent = "Yakınında: " + near.name; si.classList.add("on"); }
    else si.classList.remove("on");

    draw();
    requestAnimationFrame(loop);

    function draw(){
      ctx.setTransform(1,0,0,1,0,0);
      var bg = ctx.createLinearGradient(0,0,0,H);
      bg.addColorStop(0,"#101722"); bg.addColorStop(1,"#060809");
      ctx.fillStyle = bg; ctx.fillRect(0,0,W,H);

      var ox = W/2, oy = H/2, sc = Math.min(W,H)/(AREA*2.15);
      ctx.save(); ctx.translate(ox,oy);

      for (var x = -AREA; x <= AREA; x += 140){
        for (var y = -AREA; y <= AREA; y += 140){
          var n = (Math.abs(Math.round(x/140)*31 + Math.round(y/140)*17)) % 9;
          ctx.fillStyle = n<3 ? "#0f1620" : n<6 ? "#0d131b" : "#0b1118";
          ctx.fillRect(x*sc, y*sc, 140*sc, 140*sc);
        }
      }
      ctx.strokeStyle = "rgba(139,123,255,.35)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0,0,AREA*sc,0,6.2832); ctx.stroke();
      ctx.fillStyle = "rgba(139,123,255,.05)"; ctx.fill();

      var pulse = .20 + .05*Math.sin(t*3);
      var fg = ctx.createRadialGradient(0,0,0,0,0,240*sc);
      fg.addColorStop(0,"rgba(255,170,80,"+pulse+")");
      fg.addColorStop(1,"rgba(255,170,80,0)");
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(0,0,240*sc,0,6.2832); ctx.fill();
      ctx.fillStyle = "#3a2a1c"; ctx.beginPath(); ctx.arc(0,0,26*sc,0,6.2832); ctx.fill();
      ctx.fillStyle = "#f0a848"; ctx.beginPath(); ctx.arc(0,0,14*sc,0,6.2832); ctx.fill();

      // dekor: sandik ve variller
      var dekor = [[-420,-380],[-330,-400],[430,340],[380,370],[-500,300],[520,-260]];
      dekor.forEach(function(dk){
        ctx.save(); ctx.translate(dk[0]*sc, dk[1]*sc);
        ctx.fillStyle="rgba(0,0,0,.4)";
        ctx.beginPath(); ctx.ellipse(2,4,16*sc*30,9*sc*30,0,0,6.2832); ctx.fill();
        ctx.fillStyle="#5a4630";
        ctx.fillRect(-12, -10, 24, 20);
        ctx.strokeStyle="#7a6244"; ctx.lineWidth=2; ctx.strokeRect(-12,-10,24,20);
        ctx.restore();
      });

      for (var id3 in peers){
        var p3 = peers[id3];
        person(p3.x*sc, p3.y*sc, sc, p3.color, p3.sw, p3.name, false);
      }
      if (joined){
        var rg = ctx.createRadialGradient(me.x*sc, me.y*sc, 0, me.x*sc, me.y*sc, 180*sc);
        rg.addColorStop(0,"rgba(139,123,255,.20)"); rg.addColorStop(1,"rgba(139,123,255,0)");
        ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(me.x*sc, me.y*sc, 180*sc, 0, 6.2832); ctx.fill();
        person(me.x*sc, me.y*sc, sc, myColor, me.sw, myName, true);
      }
      ctx.restore();

      var vg = ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.2,W/2,H/2,Math.max(W,H)*.8);
      vg.addColorStop(0,"rgba(0,0,0,0)"); vg.addColorStop(1,"rgba(0,0,0,.6)");
      ctx.fillStyle = vg; ctx.fillRect(0,0,W,H);
    }

    function person(px, py, sc, col, sw, name, isMe){
      var bob = Math.sin(sw)*2.5;
      var s = Math.min(1.9, sc*34);
      ctx.fillStyle = "rgba(0,0,0,.45)";
      ctx.beginPath(); ctx.ellipse(px+2, py+8, 14*s, 7*s, 0, 0, 6.2832); ctx.fill();
      var R1 = 13*s;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(px, py-6+bob, R1*.62, 0, 6.2832); ctx.fill();
      ctx.fillRect(px-R1*.42, py+2+bob, R1*.84, R1*.95);
      ctx.fillStyle = "rgba(0,0,0,.35)";
      ctx.fillRect(px-R1*.42, py+R1*.7+bob, R1*.84, R1*.22);
      ctx.textAlign = "center";
      ctx.fillStyle = isMe ? "#c9c2ff" : "#cfd6de";
      ctx.font = "bold " + Math.round(11*Math.min(2, sc*34)) + "px system-ui,sans-serif";
      ctx.fillText(name, px, py - 24*Math.min(1.6, sc*30));
      if (isMe){
        ctx.strokeStyle = "rgba(139,123,255,.9)"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(px, py, R1*1.5+bob, 0, 6.2832); ctx.stroke();
      }
    }
  }

  addEventListener("beforeunload", function(){
    if (unMsg) try{ unMsg(); } catch(e){}
    if (unPresence) try{ unPresence(); } catch(e){}
    leavePresence();
  });

  size();
  addMsg(null, "Sohbet odasına hoş geldin. Odaya girmek için üye girişi gerekiyor.", "sys");
  updateOnline();
})();

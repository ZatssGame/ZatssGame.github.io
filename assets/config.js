/* =========================================================
   ZatssNetwork — FIREBASE bağlantı ayarları
   ---------------------------------------------------------
   BURAYA DOKUNMAN GEREKEN TEK DOSYA BURASI.
   Değerler Firebase konsolundan alındı, hazır.
   ========================================================= */

window.ZG_FIREBASE = {
  apiKey: "AIzaSyDnYINH6yGBp_grnz3tt4KnYWgGkBtcq4c",
  authDomain: "zatssgames.firebaseapp.com",
  projectId: "zatssgames",
  storageBucket: "zatssgames.firebasestorage.app",
  messagingSenderId: "634701280764",
  appId: "1:634701280764:web:0db808d74c2762a090ae79"
};

// Firestore koleksiyon adları (tek yerden yönetilir)
window.ZG_KOLEKSIYON = {
  profiles:  "profiles",
  news:      "news",
  games:     "games",
  scores:    "scores",
  messages:  "chat_messages",
  presence:  "chat_presence",
  threads:   "forum_threads",
  replies:   "forum_replies",
  likes:     "forum_likes",
  reports:   "reports",
  bannedWords: "banned_words",
  modLog:    "mod_log",
  settings:  "site_settings"
};

// Hazır karakter portreleri (dosya adları assets/avatars/ içinde)
window.ZG_PRESETS = [
  "izci","nisanci","kumandan","saglikci","kundakci","kis-askeri","golge","muhendis",
  "kidemli","izsurucusu","gazli","kosucu","boksor","telsizci","gece-bekcisi","rehber"
];

// Yasaklı kelimelerin yerel yedeği (veritabanına ulaşılamazsa kullanılır)
window.ZG_YEDEK_YASAKLI = [
  "orospu","oç","siktir","amk","yavşak","şerefsiz","piç","yarrak","gerizekalı","embesil"
];

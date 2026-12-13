/* ArviPay publik — dashboard statis. Tanpa CDN: supabase-js, jsQR, QR generator semua lokal di vendor/. */
(function(){
"use strict";
var CFG = window.ARVIPAY_CONFIG || {};
var PLACEHOLDER = !CFG.SUPABASE_URL || /GANTI/i.test(CFG.SUPABASE_URL) || /GANTI/i.test(CFG.SUPABASE_ANON_KEY||"");
var DEMO = PLACEHOLDER;
var sb = null;
if(!DEMO && window.supabase){ try{ sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY); }catch(e){ DEMO = true; } }
var API_BASE = DEMO ? "" : CFG.SUPABASE_URL.replace(/\/$/,"") + "/functions/v1";
var state = { user:null, demoUser:false, qrisPayload:"", qrisMerchant:"", apiKeyPlain:"", testTimer:null, testPoll:null, historyTab:"orders", wizardKeyCreated:false };
var DEMO_QRIS = "00020101021126600014ID.CO.DANA.WWW011893600915326123456702096123456780303UMI51440014ID.CO.QRIS.WWW0215ID10266592938190303UMI5204541153033605802ID5911TOKO CONTOH6007SAMPANG61056921162070703A0163047504";

/* ---------- util ---------- */
function $(id){return document.getElementById(id);}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function rp(n){ n = Number(n||0); return "Rp" + n.toLocaleString("id-ID"); }
function toast(msg){ var t=$("toast"); t.textContent=msg; t.classList.remove("hidden"); setTimeout(function(){t.classList.add("hidden");},2600); }
function copyText(txt,msg){ if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(txt).then(function(){toast(msg||"Tersalin");},function(){fallbackCopy(txt,msg);}); } else fallbackCopy(txt,msg); }
function fallbackCopy(txt,msg){ var ta=document.createElement("textarea"); ta.value=txt; document.body.appendChild(ta); ta.select(); try{document.execCommand("copy"); toast(msg||"Tersalin");}catch(e){toast("Salin manual ya");} ta.remove(); }
function timeAgo(iso){ if(!iso) return ""; var d=(Date.now()-new Date(iso).getTime())/1000; if(d<60) return "baru saja"; if(d<3600) return Math.floor(d/60)+" menit lalu"; if(d<86400) return Math.floor(d/3600)+" jam lalu"; return Math.floor(d/86400)+" hari lalu"; }
function fmtTime(iso){ if(!iso) return "-"; try{ return new Date(iso).toLocaleString("id-ID",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}); }catch(e){ return iso; } }
function chip(status){ var s=String(status||"").toLowerCase(); if(s==="paid"||s==="lunas") return '<span class="chip paid">Lunas</span>'; if(s==="expired"||s==="kadaluarsa") return '<span class="chip expired">Kadaluarsa</span>'; if(s==="failed"||s==="gagal") return '<span class="chip failed">Gagal</span>'; return '<span class="chip pending">Menunggu</span>'; }
function demoBanner(el){ if(el) el.innerHTML = DEMO ? '<div class="banner-demo">Mode contoh — hubungkan Supabase untuk data asli</div>' : ""; }
function renderQR(el, text, size){ el.innerHTML=""; size=size||260; if(window.QRCode){ try{ new QRCode(el,{text:text,width:size,height:size,correctLevel:QRCode.CorrectLevel.M}); return true; }catch(e){} } el.innerHTML='<p class="small" style="color:#000">QR tidak bisa dibuat di perangkat ini.</p>'; return false; }

/* ---------- QRIS EMV parse + dynamic ---------- */
function crc16(str){ var crc=0xFFFF; for(var i=0;i<str.length;i++){ crc^=(str.charCodeAt(i)<<8); for(var j=0;j<8;j++){ crc=(crc&0x8000)?((crc<<1)^0x1021):(crc<<1); crc&=0xFFFF; } } return ("0000"+crc.toString(16).toUpperCase()).slice(-4); }
function parseTLV(s){ var out={}, i=0; while(i+4<=s.length){ var tag=s.substr(i,2), len=parseInt(s.substr(i+2,2),10); if(isNaN(len)||i+4+len>s.length) break; out[tag]=s.substr(i+4,len); i+=4+len; } return out; }
function parseQRIS(payload){
  payload=(payload||"").trim();
  var res={ok:false, merchant:"", city:"", payload:payload, errors:[]};
  if(payload.length<20){ res.errors.push("Teksnya terlalu pendek untuk QRIS. Salin seluruh teks QRIS-nya ya — atau lebih gampang: unggah gambar QR-nya, biar kami yang membaca."); return res; }
  if(payload.indexOf("000201")!==0){ res.errors.push("Ini sepertinya bukan teks QRIS. Teks QRIS selalu diawali 000201 — periksa lagi yang kamu tempel, atau unggah gambar QR-nya."); }
  var tags=parseTLV(payload);
  if(!tags["59"]) res.errors.push("Nama toko di QRIS ini tidak terbaca. Pastikan yang kamu pakai QRIS merchant (untuk menerima pembayaran), bukan QR pribadi untuk membayar.");
  if(payload.indexOf("5802ID")<0) res.errors.push("QRIS ini bukan QRIS Indonesia. Pakai QRIS dari bank atau e-wallet Indonesia ya.");
  if(!tags["63"]) res.errors.push("Teks QRIS-nya sepertinya terpotong di bagian akhir. Salin ulang seluruh teksnya tanpa ada yang tertinggal.");
  else { var expect=crc16(payload.slice(0,-4)); if(expect!==tags["63"].toUpperCase()) res.errors.push("Teks QRIS-nya ada yang berubah atau kurang satu-dua huruf. Salin ulang persis seperti aslinya — atau unggah gambar QR-nya saja, lebih aman."); }
  res.merchant=tags["59"]||""; res.city=tags["60"]||"";
  res.ok=res.errors.length===0 && !!res.merchant;
  return res;
}
function friendlyServerError(msg){
  var m=String(msg||"");
  if(/Invalid QRIS payload/i.test(m)) return "QRIS-nya ditolak server. Periksa lagi teksnya — paling aman unggah gambar QR-nya, biar terbaca persis.";
  if(/No active QRIS/i.test(m)) return "QRIS belum terpasang. Pasang dulu di langkah QRIS ya.";
  if(/Rate limit/i.test(m)) return "Terlalu banyak permintaan sebentar ini. Tunggu semenit, lalu coba lagi.";
  if(/webhook_url must be https/i.test(m)) return "Alamat pemberitahuan harus diawali https:// — periksa lagi alamat tokomu.";
  if(/Login required|Invalid API key/i.test(m)) return "Sesi masukmu berakhir. Masuk lagi ya, lalu ulangi.";
  if(/Failed to fetch|NetworkError/i.test(m)) return "Koneksi terputus. Periksa internetmu, lalu coba lagi.";
  return m || "Ada yang belum beres. Coba lagi sebentar ya.";
}
function makeDynamicQRIS(staticPayload, amount){
  var p=staticPayload.trim(); var tags=parseTLV(p); var out=""; var i=0; var inserted=false;
  // rebuild preserving order, tag01 -> 12 (dynamic), insert tag54 before 58
  while(i+4<=p.length){ var tag=p.substr(i,2), len=parseInt(p.substr(i+2,2),10); var val=p.substr(i+4,len);
    if(tag==="63"){ break; }
    if(tag==="58" && !inserted){ var amt=String(amount); out+="54"+("00"+amt.length).slice(-2)+amt; inserted=true; }
    if(tag==="54"){ i+=4+len; continue; }
    if(tag==="01") val="12";
    out+=tag+("00"+val.length).slice(-2)+val; i+=4+len; }
  if(!inserted){ var a2=String(amount); out+="54"+("00"+a2.length).slice(-2)+a2; }
  out+="6304"; out+=crc16(out); return out;
}
function readQRFromFile(file, cb){
  if(!window.jsQR){ cb(null,"Pembaca QR belum termuat. Tempel teks QRIS saja ya."); return; }
  var img=new Image(); var url=URL.createObjectURL(file);
  img.onload=function(){ try{ var c=document.createElement("canvas"); var max=1400, scale=Math.min(1,max/Math.max(img.width,img.height)); c.width=Math.round(img.width*scale); c.height=Math.round(img.height*scale); var ctx=c.getContext("2d"); ctx.drawImage(img,0,0,c.width,c.height); var data=ctx.getImageData(0,0,c.width,c.height); var code=window.jsQR(data.data,c.width,c.height); URL.revokeObjectURL(url); if(code&&code.data) cb(code.data,null); else cb(null,"QR tidak terbaca dari gambar itu. Coba gambar yang lebih jelas, atau tempel teks QRIS."); }catch(e){ cb(null,"Gambar tidak bisa dibaca."); } };
  img.onerror=function(){ cb(null,"Gambar tidak bisa dibuka."); };
  img.src=url;
}

/* ---------- API ---------- */
function apiHeaders(){ return sb.auth.getSession().then(function(r){ var t=r.data&&r.data.session?r.data.session.access_token:""; return {"Authorization":"Bearer "+t,"apikey":CFG.SUPABASE_ANON_KEY,"Content-Type":"application/json"}; }); }
function dashApi(path, method, body){
  if(DEMO) return Promise.reject(new Error("demo"));
  return apiHeaders().then(function(h){ return fetch(API_BASE+"/dashboard-api"+path,{method:method||"GET",headers:h,body:body?JSON.stringify(body):undefined}).then(function(r){ return r.json().catch(function(){return {};}).then(function(j){ if(!r.ok) throw new Error(j.error||j.message||("Gagal ("+r.status+")")); return j; }); }); });
}
function createOrder(amount, note){
  if(DEMO || !state.apiKeyPlain) return Promise.reject(new Error("demo"));
  return fetch(API_BASE+"/create-order",{method:"POST",headers:{"X-Api-Key":state.apiKeyPlain,"apikey":CFG.SUPABASE_ANON_KEY,"Content-Type":"application/json"},body:JSON.stringify({amount:amount,note:note||"Tes ArviPay"})}).then(function(r){ return r.json().then(function(j){ if(!r.ok) throw new Error(j.error||"Gagal membuat pesanan"); return j; }); });
}
function orderStatus(orderId){
  if(DEMO || !state.apiKeyPlain) return Promise.reject(new Error("demo"));
  return fetch(API_BASE+"/order-status?order_id="+encodeURIComponent(orderId),{headers:{"X-Api-Key":state.apiKeyPlain,"apikey":CFG.SUPABASE_ANON_KEY}}).then(function(r){ return r.json(); });
}

/* ---------- demo data ---------- */
function demoOrders(){ var now=Date.now(); return [
 {id:"ord_contoh_1",amount:25117,status:"paid",created_at:new Date(now-8*60000).toISOString(),note:"contoh"},
 {id:"ord_contoh_2",amount:100123,status:"paid",created_at:new Date(now-52*60000).toISOString(),note:"contoh"},
 {id:"ord_contoh_3",amount:1007,status:"pending",created_at:new Date(now-3*60000).toISOString(),note:"contoh"},
 {id:"ord_contoh_4",amount:175045,status:"paid",created_at:new Date(now-26*3600000).toISOString(),note:"contoh"},
 {id:"ord_contoh_5",amount:3012,status:"expired",created_at:new Date(now-30*3600000).toISOString(),note:"contoh"} ]; }
function demoUnmatched(){ return [{amount:5000,source:"DANA",created_at:new Date(Date.now()-40*60000).toISOString(),note:"contoh — tidak ada pesanan dengan nominal ini"}]; }
function orderRow(o){ return '<div class="order"><div style="flex:1"><div class="amt">'+rp(o.total||o.amount)+'</div><div class="meta">'+esc(fmtTime(o.created_at))+(o.note?' · '+esc(o.note):"")+'</div></div>'+chip(o.status)+'</div>'; }

/* ---------- routing ---------- */
var VIEWS=["landing","auth","setup","dashboard","qris","devices","apikey","webhook","history","download","help","links","reports","pay","terms","privacy","pricing"];
var lastView=null;
function route(){
  // Tautan masuk dari email (magic link) membawa token di hash — biarkan
  // supabase-js memprosesnya dulu; onAuthStateChange yang menavigasi.
  if(location.hash.indexOf("access_token=")>=0) return;
  var h=(location.hash||"#/").replace(/^#\//,"").split("?")[0];
  var map={"":"landing","masuk":"auth","daftar":"auth","setup":"setup","dashboard":"dashboard","qris":"qris","perangkat":"devices","api-key":"apikey","webhook":"webhook","riwayat":"history","unduh":"download","bantuan":"help","link-bayar":"links","laporan":"reports","syarat":"terms","privasi":"privacy","harga":"pricing"};
  var v=map[h]||"landing";
  var paySlug="";
  if(h.indexOf("bayar/")===0){ v="pay"; paySlug=h.slice(6); }
  var authed = DEMO ? state.demoUser : !!state.user;
  var protectedViews=["setup","dashboard","qris","devices","apikey","webhook","history","download","links","reports"];
  if(protectedViews.indexOf(v)>=0 && !authed){ location.hash="#/masuk"; return; }
  VIEWS.forEach(function(x){ $("view-"+x).classList.toggle("hidden", x!==v); });
  $("bottom-nav").classList.toggle("hidden", !(authed && v!=="landing" && v!=="auth" && v!=="setup"));
  document.querySelectorAll("[data-nav]").forEach(function(a){ a.classList.toggle("active", a.getAttribute("data-nav")===h); });
  renderTopAuth();
  // Jangan reset alur auth kalau sudah di halaman auth (event auth yang
  // datang terlambat, mis. SIGNED_OUT, tidak boleh membatalkan tahap berjalan).
  if(v==="auth" && lastView!=="auth"){ $("auth-pass").value=""; setupAuth(h==="daftar"); }
  lastView=v;
  if(v==="setup") initWizard();
  if(v==="dashboard") loadDashboard();
  if(v==="qris") loadQRISPage();
  if(v==="devices") loadDevices();
  if(v==="apikey") loadApiKeys();
  if(v==="history") loadHistory();
  if(v==="webhook") loadWebhookPage();
  if(v==="help") loadHelp();
  if(v==="links") loadLinksPage();
  if(v==="reports") loadReportsPage();
  if(v==="pay") loadPayPage(paySlug);
  if(v!=="pay") stopPayPoll();
  window.scrollTo(0,0);
}
function renderTopAuth(){
  var el=$("top-auth"); var authed = DEMO ? state.demoUser : !!state.user;
  if(authed){ el.innerHTML='<button class="btn btn-sm btn-ghost" id="btn-logout">Keluar</button>'; $("btn-logout").onclick=logout; }
  else el.innerHTML='<a class="btn btn-sm btn-ghost" href="#/masuk">Masuk</a>';
}
function logout(){ state.user=null; state.demoUser=false; location.hash="#/"; route(); if(!DEMO && sb){ sb.auth.signOut().catch(function(){}); } }

/* ---------- auth: pintu masuk gabungan email-dulu ---------- */
// Satu pintu: tulis email → sistem mengenali akun lama/baru →
// akun lama diminta kata sandi, email baru diminta membuat kata sandi.
// Pengguna tidak memilih tab Masuk/Daftar.
var authMode="masuk";       // "masuk" | "daftar"
var authKnown=true;         // false = pemeriksaan email gagal, mode bisa diganti manual
var authEmail="";
var authProbeCache={};      // email -> {exists, codeSentAt} supaya email kode tidak terkirim berulang
var demoRegistered={};      // mode contoh: email yang sudah "terdaftar"
var otpSentAt=0, otpTick=null;

function authStage(name){
  ["email","pass","otp"].forEach(function(s){ $("auth-stage-"+s).classList.toggle("hidden", s!==name); });
  $("auth-err").innerHTML="";
}
function setupAuth(isRegister){
  // Selalu mulai dari tahap email. isRegister hanya mengubah sapaan awal.
  $("auth-title").textContent="Selamat datang di ArviPay";
  $("auth-sub").textContent=isRegister?"Buat akun gratis — mulai dari emailmu.":"Tulis emailmu — kami kenali apakah kamu sudah punya akun.";
  authStage("email");
  setPassVisible($("auth-pass"), false);
  clearOtpBoxes();
  if(!$("auth-email").value) $("auth-email").focus();
}
/* --- validasi email inline --- */
var EMAIL_TYPOS={"gmail.con":"gmail.com","gmal.com":"gmail.com","gmail.co":"gmail.com","yahoo.con":"yahoo.com","yaho.com":"yahoo.com","hotmail.con":"hotmail.com","hotmial.com":"hotmail.com","outlook.con":"outlook.com","iclod.com":"icloud.com","gmail.coms":"gmail.com"};
function emailProblem(v){
  v=(v||"").trim();
  if(!v) return "Tulis emailmu dulu ya.";
  if(v.indexOf("@")<0) return "Emailnya belum ada tanda @. Contoh: nama@email.com.";
  var parts=v.split("@");
  if(parts.length!==2 || !parts[0] || !parts[1]) return "Alamat emailnya sepertinya belum benar. Contoh: nama@email.com.";
  var dom=parts[1].toLowerCase();
  if(EMAIL_TYPOS[dom]) return "Maksudmu "+parts[0]+"@"+EMAIL_TYPOS[dom]+"? Periksa lagi ya — alamatnya beda satu huruf saja.";
  if(!/^[^\s@]+\.[^\s@]{2,}$/.test(dom)) return "Bagian sesudah @ sepertinya belum lengkap. Contoh: nama@email.com.";
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return "Alamat emailnya sepertinya belum benar. Periksa lagi penulisannya — contoh: nama@email.com.";
  return "";
}
function showEmailProblem(msg){
  var e=$("auth-email-err"), inp=$("auth-email");
  if(msg){ e.textContent=msg; e.classList.remove("hidden"); inp.setAttribute("aria-invalid","true"); }
  else { e.textContent=""; e.classList.add("hidden"); inp.removeAttribute("aria-invalid"); }
  return !msg;
}
function validateEmailInline(){ return showEmailProblem(emailProblem($("auth-email").value)); }
$("auth-email").addEventListener("blur", function(){ if($("auth-email").value.trim()) validateEmailInline(); });
$("auth-email").addEventListener("input", function(){ if(!$("auth-email-err").classList.contains("hidden")) validateEmailInline(); });
$("auth-email").addEventListener("keydown", function(e){ if(e.key==="Enter"){ e.preventDefault(); $("auth-continue").click(); } });
$("auth-pass").addEventListener("keydown", function(e){ if(e.key==="Enter"){ e.preventDefault(); $("auth-submit").click(); } });

/* --- periksa email terdaftar atau belum ---
   Cara: minta kode masuk dengan shouldCreateUser:false.
   Email terdaftar → server menerima (kode terkirim, sekalian bisa dipakai masuk).
   Email baru → server menolak "Signups not allowed for otp".
   Gagal periksa (jaringan/limit) → mode cadangan: pengguna bisa mengganti mode manual. */
function withTimeout(p, ms){
  return Promise.race([p, new Promise(function(_, rej){ setTimeout(function(){ rej(new Error("timeout")); }, ms); })]);
}
function probeEmail(email){
  if(DEMO) return Promise.resolve({exists:!!demoRegistered[email.toLowerCase()], codeSent:false});
  var cached=authProbeCache[email.toLowerCase()];
  if(cached) return Promise.resolve(cached);
  // Server email bisa lambat: jangan gantung pengguna — lewat 12 detik pakai mode cadangan.
  return withTimeout(sb.auth.signInWithOtp({email:email, options:{shouldCreateUser:false, emailRedirectTo:location.origin+location.pathname}}), 12000).then(function(r){
    var res;
    if(!r.error){ res={exists:true, codeSent:true, codeSentAt:Date.now()}; }
    else {
      var code=(r.error&&(r.error.code||r.error.error_code))||"";
      var msg=String((r.error&&r.error.message)||"");
      if(code==="otp_disabled" || /signups not allowed/i.test(msg)) res={exists:false, codeSent:false};
      else res={unknown:true, error:r.error};
    }
    if(!res.unknown) authProbeCache[email.toLowerCase()]=res;
    return res;
  }).catch(function(e){ return {unknown:true, error:e}; });
}
function showPassStage(mode, known, codeSent){
  authMode=mode; authKnown=known;
  authStage("pass");
  $("auth-pass-who").textContent=authEmail;
  var isReg=mode==="daftar";
  $("auth-pass-mode-text").textContent=isReg
    ? "Email ini belum punya akun. Buat kata sandi untuk akun barumu."
    : "Kamu sudah punya akun. Tulis kata sandimu untuk masuk.";
  $("auth-pass-label").textContent=isReg?"Buat kata sandi":"Kata sandi";
  $("auth-submit").textContent=isReg?"Buat Akun":"Masuk";
  $("auth-pass").setAttribute("autocomplete", isReg?"new-password":"current-password");
  $("auth-pass-hint").classList.toggle("hidden", !isReg);
  if(isReg){ $("auth-pass").setAttribute("aria-describedby","auth-pass-hint auth-pass-strength"); renderPassMeter("auth-pass"); }
  else { $("auth-pass").removeAttribute("aria-describedby"); $("auth-pass-meter").classList.add("hidden"); $("auth-pass-strength").classList.add("hidden"); }
  $("auth-forgot-wrap").classList.toggle("hidden", isReg);
  $("auth-otp-note").classList.toggle("hidden", !(codeSent && !isReg));
  // Mode cadangan (pemeriksaan gagal): beri jalan mengganti mode manual.
  $("auth-mode-switch-wrap").classList.toggle("hidden", known);
  $("auth-mode-switch").textContent=isReg?"Sudah punya akun? Masuk":"Baru di ArviPay? Buat akun";
  setPassVisible($("auth-pass"), false);
  $("auth-pass").focus();
}
$("auth-mode-switch").addEventListener("click", function(){ showPassStage(authMode==="daftar"?"masuk":"daftar", false, false); });
$("auth-back-email").addEventListener("click", function(){ authStage("email"); $("auth-email").focus(); });
$("auth-continue").addEventListener("click", function(){
  if(!validateEmailInline()){ $("auth-email").focus(); return; }
  authEmail=$("auth-email").value.trim();
  var btn=this; btn.disabled=true; btn.textContent="Memeriksa…";
  probeEmail(authEmail).then(function(res){
    btn.disabled=false; btn.textContent="Lanjut";
    if(res.unknown){ showPassStage("masuk", false, false); return; }
    if(res.exists && res.codeSent) otpSentAt=res.codeSentAt||Date.now();
    showPassStage(res.exists?"masuk":"daftar", true, !!res.codeSent);
  });
});
/* ---------- masuk tanpa kata sandi (kode OTP email) ---------- */
function otpBoxes(){ return Array.prototype.slice.call(document.querySelectorAll(".otp-box")); }
function clearOtpBoxes(){ otpBoxes().forEach(function(b){ b.value=""; }); var e=$("auth-otp-err"); if(e){ e.textContent=""; e.classList.add("hidden"); } }
function otpValue(){ return otpBoxes().map(function(b){ return b.value; }).join(""); }
function otpError(msg){ var e=$("auth-otp-err"); e.textContent=msg; e.classList.remove("hidden"); }
function showOtpStage(){
  authStage("otp");
  $("auth-otp-who").textContent=authEmail;
  clearOtpBoxes();
  startOtpCountdown();
  otpBoxes()[0].focus();
}
function startOtpCountdown(){
  clearInterval(otpTick);
  var btn=$("auth-otp-resend"), lbl=$("auth-otp-count");
  var tick=function(){
    var left=Math.max(0, 60-Math.floor((Date.now()-otpSentAt)/1000));
    btn.disabled=left>0;
    lbl.textContent=left>0?("(tunggu "+left+" detik)"):"";
    if(left<=0) clearInterval(otpTick);
  };
  tick(); otpTick=setInterval(tick,1000);
}
function sendOtp(isResend){
  if(DEMO){ otpSentAt=Date.now(); showOtpStage(); toast("Mode contoh: kode contohnya 123456"); return; }
  // Kode baru saja terkirim (mis. dari pemeriksaan email): langsung ke layar
  // kode saja — server menolak kirim ulang dalam ±45 detik.
  if(!isResend && otpSentAt && Date.now()-otpSentAt<50000){ showOtpStage(); return; }
  var btn=isResend?$("auth-otp-resend"):$("auth-otp-start");
  btn.disabled=true;
  withTimeout(sb.auth.signInWithOtp({email:authEmail, options:{shouldCreateUser:true, emailRedirectTo:location.origin+location.pathname}}), 25000).then(function(r){
    btn.disabled=false;
    if(r.error){ authStage("email"); authError(friendlyAuthError(r.error)); return; }
    otpSentAt=Date.now();
    authProbeCache[authEmail.toLowerCase()]={exists:true, codeSent:true, codeSentAt:otpSentAt};
    showOtpStage();
    toast(isResend?"Tautan baru terkirim":"Tautan terkirim — periksa emailmu");
  }).catch(function(e){ btn.disabled=false; authStage("email"); authError(friendlyAuthError(e)); });
}
$("auth-otp-start").addEventListener("click", function(){
  if(!validateEmailInline()){ $("auth-email").focus(); return; }
  authEmail=$("auth-email").value.trim();
  sendOtp(false);
});
$("auth-use-code").addEventListener("click", function(){ showOtpStage(); });
$("auth-otp-resend").addEventListener("click", function(){ sendOtp(true); });
$("auth-otp-back").addEventListener("click", function(){ authStage("email"); $("auth-email").focus(); });
otpBoxes().forEach(function(box, i, boxes){
  box.addEventListener("input", function(){
    var v=box.value.replace(/\D/g,"");
    if(v.length>1){ // tempel / isian otomatis dari SMS-email: sebar ke kotak berikutnya
      var digits=v.split("");
      for(var j=0;j<digits.length && i+j<boxes.length;j++) boxes[i+j].value=digits[j];
      var last=Math.min(i+digits.length, boxes.length-1);
      boxes[last].focus();
      if(otpValue().length===6) verifyOtp();
      return;
    }
    box.value=v;
    if(v && i<boxes.length-1) boxes[i+1].focus();
    if(otpValue().length===6) verifyOtp();
  });
  box.addEventListener("keydown", function(e){
    if(e.key==="Backspace" && !box.value && i>0){ e.preventDefault(); boxes[i-1].focus(); boxes[i-1].value=""; }
    if(e.key==="Enter"){ e.preventDefault(); verifyOtp(); }
  });
  box.addEventListener("focus", function(){ box.select(); });
});
function verifyOtp(){
  var code=otpValue();
  if(code.length<6){ otpError("Tulis 6 digit kodenya dulu ya."); return; }
  var btn=$("auth-otp-verify"); btn.disabled=true; btn.textContent="Memeriksa…";
  var done=function(){ btn.disabled=false; btn.textContent="Masuk"; };
  if(DEMO){
    done();
    if(code!=="123456"){ clearOtpBoxes(); otpError("Kodenya belum cocok. Di mode contoh kodenya 123456."); otpBoxes()[0].focus(); return; }
    state.demoUser=true; demoRegistered[authEmail.toLowerCase()]=true; toast("Mode contoh: kamu masuk tanpa kata sandi"); location.hash="#/dashboard"; route(); return;
  }
  sb.auth.verifyOtp({email:authEmail, token:code, type:"email"}).then(function(r){
    done();
    if(r.error){
      var m=String(r.error.message||"");
      clearOtpBoxes();
      if(/expired/i.test(m)) otpError("Kodenya sudah kedaluwarsa. Tekan “Kirim ulang” untuk kode baru ya.");
      else if(/invalid|token/i.test(m)) otpError("Kodenya belum cocok. Periksa lagi angka di emailmu, lalu coba lagi.");
      else otpError(friendlyAuthError(r.error));
      otpBoxes()[0].focus();
      return;
    }
    state.user=r.data.user;
    var created=r.data.user&&r.data.user.created_at?new Date(r.data.user.created_at).getTime():0;
    location.hash=(Date.now()-created<180000)?"#/setup":"#/dashboard";
    route();
  }).catch(function(e){ done(); otpError(friendlyAuthError(e)); });
}
$("auth-otp-verify").addEventListener("click", verifyOtp);

/* ---------- kata sandi: lihat/sembunyikan + kekuatan ---------- */
var EYE_SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
var EYE_OFF_SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/></svg>';
function setPassVisible(input, visible){
  if(!input) return;
  input.type = visible ? "text" : "password";
  var btn=document.querySelector('[data-pass-toggle="'+input.id+'"]');
  if(btn){
    btn.setAttribute("aria-pressed", visible?"true":"false");
    btn.setAttribute("aria-label", visible?"Sembunyikan kata sandi":"Lihat kata sandi");
    var eye=btn.querySelector(".pass-eye"); if(eye) eye.innerHTML = visible?EYE_OFF_SVG:EYE_SVG;
    var txt=btn.querySelector(".pass-toggle-text"); if(txt) txt.textContent = visible?"Sembunyikan":"Lihat";
  }
}
document.querySelectorAll("[data-pass-toggle]").forEach(function(btn){
  btn.addEventListener("click", function(){
    var input=$(btn.getAttribute("data-pass-toggle")); if(!input) return;
    var start=input.selectionStart, end=input.selectionEnd;
    setPassVisible(input, input.type==="password");
    input.focus();
    try{ if(start!=null) input.setSelectionRange(start,end); }catch(e){}
  });
});
/* Skrining kata sandi umum: daftar kata sandi yang paling sering dipakai
   (dan paling dulu dicoba penyerang). Yang kena ditolak dengan pesan ramah. */
var COMMON_PASSWORDS=["password","password1","password123","passw0rd","p@ssw0rd","12345678","123456789","1234567890","1234567","123456","12345","123123","12341234","11223344","11111111","00000000","87654321","qwerty","qwerty123","qwertyui","qazwsx","zxcvbnm","abc12345","abcd1234","abcdefgh","iloveyou","admin123","letmein","welcome","welcome123","monkey","dragon","football","baseball","sunshine","master","shadow","superman","batman","michael","jennifer","jordan","charlie","thomas","daniel","jessica","pepper","111111","654321","666666","7777777","88888888","a1234567","aa123456","abc123","1q2w3e4r","1qaz2wsx","q1w2e3r4","changeme","default","secret","rahasia","sayang","sayangku","cinta123","indonesia","jakarta","bandung","surabaya","arvipay","arvipay123","qris1234","qris123","dana1234","gopay123","toko1234","toko123","warung123","123456789a","a123456789","abcd12345","12345678910","0987654321","987654321","password1234","pass1234","katasandi","sandi123","masuk123","login123"];
function isCommonPassword(v, email){
  if(!v) return false;
  var low=v.toLowerCase();
  if(COMMON_PASSWORDS.indexOf(low)>=0) return true;
  if(low.indexOf("arvipay")>=0) return true;
  // semua karakter sama (aaaaaaaa, 11111111)
  if(/^(.)\1+$/.test(low)) return true;
  // urutan lurus angka/huruf (12345678, abcdefgh, qwertyui sudah di daftar)
  if("0123456789".indexOf(low)>=0 || "abcdefghijklmnopqrstuvwxyz".indexOf(low)>=0) return true;
  // sama dengan bagian depan email
  if(email){
    var local=String(email).split("@")[0].toLowerCase().replace(/[^a-z0-9]/g,"");
    var clean=low.replace(/[^a-z0-9]/g,"");
    if(local && clean===local) return true;
    if(local && local.length>=4 && clean.indexOf(local)>=0 && clean.length<=local.length+3) return true;
  }
  return false;
}
var COMMON_PASS_MSG="Kata sandi ini terlalu umum, ganti yang lain ya.";
// Indikator sederhana, tidak memblokir: yang wajib hanya minimal 8 karakter.
function passStrength(v){
  if(!v) return {score:0,text:""};
  if(isCommonPassword(v, authEmail||$("auth-email").value.trim())) return {score:1,text:COMMON_PASS_MSG};
  if(v.length<8) return {score:1,text:"Kurang panjang — tambah sampai 8 karakter ya."};
  var score=2;
  var mixed = /[a-z]/.test(v) && /[A-Z]/.test(v);
  var digit = /\d/.test(v);
  var symbol = /[^A-Za-z0-9]/.test(v);
  if(v.length>=12 || (mixed&&digit)) score=3;
  if(v.length>=16 || (score===3 && symbol)) score=4;
  var label = score===2 ? "Cukup. Boleh dipakai — lebih panjang lebih aman." : score===3 ? "Bagus." : "Kuat. Mantap.";
  return {score:score,text:label};
}
function renderPassMeter(inputId){
  var input=$(inputId), meter=$(inputId+"-meter"), text=$(inputId+"-strength");
  if(!input||!meter||!text) return;
  var s=passStrength(input.value);
  if(s.score===0){ meter.classList.add("hidden"); text.classList.add("hidden"); meter.setAttribute("data-score","0"); text.textContent=""; return; }
  meter.classList.remove("hidden"); text.classList.remove("hidden");
  meter.setAttribute("data-score", String(s.score));
  text.textContent=s.text;
}
$("auth-pass").addEventListener("input", function(){ if(authMode==="daftar") renderPassMeter("auth-pass"); });
$("auth-newpass").addEventListener("input", function(){ renderPassMeter("auth-newpass"); });
function authError(msg){ $("auth-err").innerHTML='<div class="err">'+esc(msg)+'</div>'; }
function friendlyAuthError(err){
  var m=String((err&&err.message)||err||"");
  if(/invalid login credentials/i.test(m)) return "Email atau kata sandinya belum cocok. Periksa lagi, atau pakai “Lupa kata sandi?” di bawah.";
  if(/user already registered|already been registered/i.test(m)) return "Email ini sudah terdaftar. Coba Masuk saja — atau pakai “Lupa kata sandi?” kalau lupa.";
  if(/email not confirmed/i.test(m)) return "Email kamu belum dikonfirmasi. Buka email dari ArviPay lalu klik tautan konfirmasinya, sesudah itu Masuk lagi.";
  if(/password should be at least/i.test(m)) return "Kata sandinya kurang panjang. Pakai minimal 8 karakter ya.";
  if(/unable to validate email|invalid email/i.test(m)) return "Alamat emailnya sepertinya belum benar. Periksa lagi penulisannya.";
  if(/only request this after|rate limit|too many/i.test(m)) return "Tautan baru saja terkirim. Tunggu sebentar, lalu periksa emailmu — tautannya mungkin sudah ada di sana.";
  if(/failed to fetch|network/i.test(m)) return "Koneksi terputus. Periksa internetmu, lalu coba lagi.";
  return "Ada yang belum beres: "+m;
}
function showConfirmPanel(email){
  $("auth-err").innerHTML='<div class="ok">Akunmu sudah dibuat — satu langkah lagi: buka email <b>'+esc(email)+'</b> lalu klik tautan konfirmasi dari ArviPay. Sesudah itu kamu bisa Masuk.</div><div style="margin-top:10px"><button class="btn btn-ghost btn-sm" id="auth-resend" style="width:100%">Emailnya belum datang? Kirim ulang</button></div>';
  var b=$("auth-resend"); if(b) b.onclick=function(){ b.disabled=true; sb.auth.resend({type:"signup",email:email}).then(function(r){ b.disabled=false; toast(r.error?"Gagal mengirim ulang, coba lagi sebentar":"Email konfirmasi dikirim ulang"); }); };
}
$("auth-submit").addEventListener("click", function(){
  var email=authEmail||$("auth-email").value.trim(), pass=$("auth-pass").value;
  if(!pass){ authError("Tulis kata sandimu dulu ya."); $("auth-pass").focus(); return; }
  if(authMode==="daftar"){
    if(pass.length<8){ authError("Kata sandinya minimal 8 karakter ya. Pakai kalimat yang gampang kamu ingat."); $("auth-pass").focus(); return; }
    if(isCommonPassword(pass, email)){ authError(COMMON_PASS_MSG+" Coba kalimat yang hanya kamu yang tahu, mis. gabungan dua kata favoritmu."); $("auth-pass").focus(); return; }
  }
  if(DEMO){ state.demoUser=true; demoRegistered[email.toLowerCase()]=true; toast("Mode contoh: kamu masuk sebagai pengguna contoh"); location.hash = authMode==="daftar" ? "#/setup" : "#/dashboard"; route(); return; }
  var btn=this; btn.disabled=true; btn.textContent="Sebentar…";
  var mode=authMode;
  var p = mode==="daftar" ? sb.auth.signUp({email:email,password:pass}) : sb.auth.signInWithPassword({email:email,password:pass});
  p.then(function(r){ btn.disabled=false; btn.textContent=mode==="daftar"?"Buat Akun":"Masuk";
    if(r.error){
      var m=String(r.error.message||"");
      // Mode cadangan: ternyata email sudah terdaftar → pindah ke mode masuk.
      if(mode==="daftar" && /already registered|already been registered|user_already_exists/i.test(m+(r.error.code||""))){
        authProbeCache[email.toLowerCase()]={exists:true, codeSent:false};
        showPassStage("masuk", true, false);
        authError("Email ini sudah terdaftar. Tulis kata sandimu untuk masuk — atau pakai “Lupa kata sandi?” kalau lupa.");
        return;
      }
      if(mode==="masuk" && !authKnown && /invalid login credentials/i.test(m)){
        authError("Email atau kata sandinya belum cocok. Kalau kamu belum punya akun, tekan “Baru di ArviPay? Buat akun” di bawah.");
        return;
      }
      authError(friendlyAuthError(r.error)); return;
    }
    if(mode==="daftar" && r.data && !r.data.session){ showConfirmPanel(email); return; }
    delete authProbeCache[email.toLowerCase()]; // akun baru dibuat: pemeriksaan berikutnya harus segar (sekalian mengirim kode)
    state.user=r.data.user; location.hash = mode==="daftar" ? "#/setup" : "#/dashboard"; route();
  }).catch(function(e){ btn.disabled=false; btn.textContent=mode==="daftar"?"Buat Akun":"Masuk"; authError(friendlyAuthError(e)); });
});
$("auth-forgot").addEventListener("click", function(){
  var email=authEmail||$("auth-email").value.trim();
  if(!email){ authStage("email"); authError("Tulis emailmu dulu ya, lalu lanjut — tautan atur ulang kami kirim ke email itu."); $("auth-email").focus(); return; }
  if(DEMO){ toast("Mode contoh: tautan atur ulang terkirim (contoh)"); return; }
  var btn=this; btn.disabled=true;
  sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname+"#/masuk"}).then(function(r){ btn.disabled=false; if(r.error){ authError(friendlyAuthError(r.error)); return; } $("auth-err").innerHTML='<div class="ok">Tautan atur ulang sudah dikirim ke <b>'+esc(email)+'</b>. Buka emailnya, klik tautannya, lalu buat kata sandi baru di sini.</div>'; });
});
$("auth-setpass").addEventListener("click", function(){
  var pass=$("auth-newpass").value;
  if(pass.length<8){ authError("Kata sandi baru minimal 8 karakter ya. Pakai kalimat yang gampang kamu ingat."); $("auth-newpass").focus(); return; }
  if(isCommonPassword(pass, (state.user&&state.user.email)||authEmail)){ authError(COMMON_PASS_MSG+" Coba kalimat yang hanya kamu yang tahu."); $("auth-newpass").focus(); return; }
  if(DEMO){ toast("Kata sandi diganti (mode contoh)"); return; }
  var btn=this; btn.disabled=true;
  sb.auth.updateUser({password:pass}).then(function(r){ btn.disabled=false; if(r.error){ authError(friendlyAuthError(r.error)); return; } toast("Kata sandi baru tersimpan"); $("auth-newpass").value=""; setPassVisible($("auth-newpass"), false); renderPassMeter("auth-newpass"); $("auth-reset-card").classList.add("hidden"); location.hash="#/dashboard"; route(); });
});
$("auth-google").addEventListener("click", function(){
  if(DEMO){ state.demoUser=true; location.hash="#/setup"; route(); return; }
  sb.auth.signInWithOAuth({provider:"google",options:{redirectTo:location.origin+location.pathname+"#/dashboard"}});
});

/* ---------- info icons ---------- */
document.addEventListener("click", function(e){ var b=e.target.closest?e.target.closest("[data-info]"):null; if(b){ var t=$(b.getAttribute("data-info")); if(t) t.classList.toggle("open"); } });

/* ---------- wizard ---------- */
function wizGo(n){
  [1,2,3,4,5].forEach(function(i){ $("wiz-"+i).classList.toggle("hidden", i!==n); $("wiz-bar-"+i).className = i<=n ? "done" : ""; });
  $("wiz-step-label").textContent="Langkah "+n+" dari 5";
  stopPairingPoll();
  if(n===3) loadPairing($("pairing-qr"), $("pairing-code"), $("pairing-status"));
  if(n===5) initWizStep5();
  window.scrollTo(0,0);
}
$("btn-wiz-profile").addEventListener("click", function(){
  var name=$("wiz-store-name").value.trim();
  if(!name){ $("wiz-profile-result").innerHTML='<div class="err">Tulis nama tokomu dulu ya — nama apa pun boleh.</div>'; $("wiz-store-name").focus(); return; }
  var done=function(){ toast("Nama toko tersimpan"); wizGo(2); };
  if(DEMO){ done(); return; }
  var btn=this; btn.disabled=true;
  dashApi("/me","PUT",{nama_toko:name}).then(function(){ btn.disabled=false; done(); }).catch(function(e){ btn.disabled=false; $("wiz-profile-result").innerHTML='<div class="err">'+esc(friendlyServerError(e.message))+'</div>'; });
});
document.querySelectorAll("[data-wiz-next]").forEach(function(b){ b.addEventListener("click", function(){ wizGo(Number(b.getAttribute("data-wiz-next"))); }); });
document.querySelectorAll("[data-wiz-back]").forEach(function(b){ b.addEventListener("click", function(){ wizGo(Number(b.getAttribute("data-wiz-back"))); }); });
var wizInit=false;
function initWizard(){
  if(wizInit) return; wizInit=true;
  if(DEMO){ wizGo(1); return; }
  // Resume where the merchant left off: first unfinished step wins.
  Promise.all([
    dashApi("/me").catch(function(){ return {}; }),
    dashApi("/qris").catch(function(){ return {}; }),
    dashApi("/summary").catch(function(){ return {}; }),
    dashApi("/api-keys").catch(function(){ return {}; })
  ]).then(function(r){
    var me=r[0]||{}, q=r[1]||{}, sum=r[2]||{}, keys=r[3]||{};
    var hasName=!!(me.nama_toko&&String(me.nama_toko).trim());
    if(hasName) $("wiz-store-name").value=me.nama_toko;
    var hasQris=!!(q.qris&&q.qris.payload_statis);
    if(hasQris){ state.qrisPayload=q.qris.payload_statis; state.qrisMerchant=q.qris.nama_merchant_qris||""; }
    var devices=sum.devices||[];
    var hasDevice=devices.some(function(d){ return !d.revoked_at; });
    var hasKey=((keys.api_keys||keys.keys||[]).filter(function(k){ return !k.revoked_at; }).length>0);
    if(!hasName) wizGo(1);
    else if(!hasQris) wizGo(2);
    else if(!hasDevice) wizGo(3);
    else if(!hasKey) wizGo(4);
    else wizGo(5);
  });
}
function showQRISConfirm(container, parsed, onConfirm){
  if(!parsed.ok){ container.innerHTML='<div class="err">QRIS belum beres: '+esc(parsed.errors.join(" "))+'</div>'; return; }
  container.innerHTML='<div class="ok">QRIS terbaca. Nama merchant: <b>'+esc(parsed.merchant)+'</b>'+(parsed.city?' · '+esc(parsed.city):"")+'</div><div style="margin-top:12px"><button class="btn" id="qris-confirm-btn">Benar, pakai QRIS ini</button></div>';
  $("qris-confirm-btn").onclick=function(){ onConfirm(parsed); };
}
$("btn-qris-text-toggle").addEventListener("click", function(){ $("qris-text-form").classList.toggle("hidden"); });
$("btn-qris-parse").addEventListener("click", function(){ var p=parseQRIS($("qris-payload").value); showQRISConfirm($("qris-result"), p, saveWizardQRIS); });
$("btn-qris-img").addEventListener("click", function(){ $("qris-file").click(); });
$("qris-file").addEventListener("change", function(){ var f=this.files[0]; if(!f) return; $("qris-result").innerHTML='<p class="muted">Membaca QR…</p>'; readQRFromFile(f,function(data,err){ if(err){ $("qris-result").innerHTML='<div class="err">'+esc(err)+'</div>'; return; } $("qris-payload").value=data; showQRISConfirm($("qris-result"), parseQRIS(data), saveWizardQRIS); }); });
function saveWizardQRIS(parsed){
  state.qrisPayload=parsed.payload; state.qrisMerchant=parsed.merchant;
  var done=function(){ toast("QRIS tersimpan"); wizGo(3); };
  if(DEMO){ done(); return; }
  dashApi("/qris","PUT",{payload_statis:parsed.payload}).then(done).catch(function(e){ $("qris-result").innerHTML='<div class="err">'+esc(friendlyServerError(e.message))+'</div>'; });
}
var pairingPoll=null, pairingTick=null;
function stopPairingPoll(){ clearInterval(pairingPoll); clearInterval(pairingTick); pairingPoll=null; pairingTick=null; }
function loadPairing(qrEl, codeEl, statusEl){
  stopPairingPoll();
  var countdownEl=$("pairing-countdown");
  var show=function(code, expiresAt){
    codeEl.textContent=code;
    // QR carries api_base + code, matching the APK contract.
    var pairText=JSON.stringify({api_base:(CFG.SUPABASE_URL||"").replace(/\/$/,"")+"/functions/v1", pairing_code:code});
    renderQR(qrEl, pairText, 260);
    if(statusEl) statusEl.textContent = DEMO ? "Mode contoh: anggap HP sudah terhubung." : "Menunggu HP terhubung… buka aplikasi pendengar lalu pindai QR ini atau ketik kodenya.";
    if(DEMO||!expiresAt){ if(countdownEl) countdownEl.textContent=""; return; }
    var deadline=new Date(expiresAt).getTime();
    var tick=function(){
      var left=Math.max(0, Math.floor((deadline-Date.now())/1000));
      if(countdownEl) countdownEl.textContent = left>0 ? ("Kode berlaku "+Math.floor(left/60)+":"+(left%60<10?"0":"")+(left%60)+" lagi") : "";
      if(left<=0){ stopPairingPoll(); if(statusEl) statusEl.textContent="Kode sudah kedaluwarsa. Tekan “Buat kode baru” di bawah, lalu masukkan kode barunya di aplikasi."; }
    };
    tick(); pairingTick=setInterval(tick,1000);
    pairingPoll=setInterval(function(){
      dashApi("/devices").then(function(j){
        var devs=j.devices||[];
        var online=devs.some(function(d){ return d.online && !d.revoked_at; });
        if(online){ stopPairingPoll(); if(statusEl) statusEl.innerHTML="<b>HP terhubung ✓</b> Bagus — tekan Lanjut untuk mencoba pembayaran pertama."; if(countdownEl) countdownEl.textContent=""; toast("HP pendengar terhubung"); }
      }).catch(function(){});
    },3000);
  };
  if(DEMO){ show("482913", null); return; }
  dashApi("/pairing-code","POST",{}).then(function(j){ show(String(j.pairing_code||j.code||"------"), j.expires_at); }).catch(function(e){ codeEl.textContent="------"; if(statusEl) statusEl.textContent=friendlyServerError(e.message); });
}
$("btn-pairing-new").addEventListener("click", function(){ loadPairing($("pairing-qr"), $("pairing-code"), $("pairing-status")); });
$("btn-copy-pairing").addEventListener("click", function(){ copyText($("pairing-code").textContent,"Kode tersalin"); });

/* test payment */
function startTest(qrEl, amountEl, statusEl, countdownEl, demoToolsEl, onPaid, helpEl, againEl){
  var finish=function(orderId, dynPayload, amt, expiresAt){
    renderQR(qrEl, dynPayload, 260); amountEl.textContent=rp(amt);
    statusEl.className="chip pending"; statusEl.textContent="Menunggu pembayaran";
    if(demoToolsEl) demoToolsEl.classList.toggle("hidden", !DEMO);
    if(helpEl) helpEl.classList.add("hidden");
    if(againEl) againEl.classList.add("hidden");
    var deadline=expiresAt?new Date(expiresAt).getTime():Date.now()+900000;
    clearInterval(state.testTimer); clearInterval(state.testPoll);
    var helpTimer=setTimeout(function(){ if(helpEl) helpEl.classList.remove("hidden"); }, 60000);
    var tick=function(){ var secs=Math.max(0,Math.floor((deadline-Date.now())/1000)); var m=Math.floor(secs/60), s=secs%60; countdownEl.textContent=m+":"+(s<10?"0":"")+s; if(secs<=0){ clearInterval(state.testTimer); clearInterval(state.testPoll); clearTimeout(helpTimer); statusEl.className="chip expired"; statusEl.textContent="Kadaluarsa"; if(helpEl) helpEl.classList.remove("hidden"); if(againEl) againEl.classList.remove("hidden"); } };
    tick(); state.testTimer=setInterval(tick,1000);
    var paid=function(){ clearInterval(state.testTimer); clearInterval(state.testPoll); clearTimeout(helpTimer); statusEl.className="chip paid"; statusEl.textContent="Lunas ✓"; if(helpEl) helpEl.classList.add("hidden"); toast("Pembayaran lunas — tokomu siap!"); if(onPaid) onPaid(); };
    state._testPaid=paid;
    if(!DEMO && orderId){ state.testPoll=setInterval(function(){ dashApi("/test-order/"+encodeURIComponent(orderId)).then(function(j){ var st=String(j.status||"").toLowerCase(); if(st==="paid"||st==="lunas") paid(); }).catch(function(){}); },3000); }
  };
  if(DEMO){
    var unique=Math.floor(Math.random()*200)+1; var total=1000+unique;
    finish(null, makeDynamicQRIS(DEMO_QRIS,total), total, null);
    return;
  }
  // Real mode: the server creates the test order (works before any API key).
  dashApi("/test-order","POST",{amount:1000}).then(function(j){
    finish(j.order_id||j.id, j.qr_payload, j.total||j.amount, j.expires_at);
  }).catch(function(e){
    statusEl.className="chip failed"; statusEl.textContent="Belum bisa membuat QR tes";
    if(helpEl){ helpEl.classList.remove("hidden"); }
    toast(friendlyServerError(e.message));
  });
}
$("btn-test-start").addEventListener("click", function(){ $("test-idle").classList.add("hidden"); $("test-active").classList.remove("hidden"); startTest($("test-qr"),$("test-amount"),$("test-status"),$("test-countdown"),$("test-demo-tools"),null,$("test-help"),$("test-again")); });
$("btn-test-again").addEventListener("click", function(){ startTest($("test-qr"),$("test-amount"),$("test-status"),$("test-countdown"),$("test-demo-tools"),null,$("test-help"),$("test-again")); });
$("btn-test-simulate").addEventListener("click", function(){ if(state._testPaid) state._testPaid(); });

function createOrderExample(key){
  return 'const res = await fetch("'+(DEMO?"https://PROJECT.supabase.co":CFG.SUPABASE_URL)+'/functions/v1/create-order", {\n  method: "POST",\n  headers: {\n    "X-Api-Key": "'+(key||"KUNCI_API_KAMU")+'",\n    "Content-Type": "application/json"\n  },\n  body: JSON.stringify({ amount: 25000, external_id: "INV-123" })\n});\nconst order = await res.json();\n// tampilkan order.qr_payload sebagai QR ke pembeli,\n// dan minta dia membayar persis sebesar order.total';
}
function initWizStep5(){
  $("wiz-code").textContent=createOrderExample(state.apiKeyPlain);
  if(state.wizardKeyCreated) return; state.wizardKeyCreated=true;
  if(DEMO){ state.apiKeyPlain="arv_live_CONTOH_9f3k2x8q7m"; $("wiz-apikey").textContent=state.apiKeyPlain; $("wiz-code").textContent=createOrderExample(state.apiKeyPlain); return; }
  dashApi("/api-keys","POST",{label:"Kunci utama"}).then(function(j){ state.apiKeyPlain=j.api_key||j.key||j.plaintext||""; $("wiz-apikey").textContent=state.apiKeyPlain||"(lihat menu Kunci API)"; $("wiz-code").textContent=createOrderExample(state.apiKeyPlain); })
  .catch(function(e){ $("wiz-apikey").textContent="Belum bisa membuat kunci: "+friendlyServerError(e.message); state.wizardKeyCreated=false; });
}
$("btn-copy-apikey").addEventListener("click", function(){ copyText($("wiz-apikey").textContent,"Kunci API tersalin"); });
$("btn-copy-code").addEventListener("click", function(){ copyText($("wiz-code").textContent,"Contoh kode tersalin"); });
$("btn-save-webhook").addEventListener("click", function(){ saveWebhook($("wiz-webhook").value.trim(), $("webhook-result")); });
$("btn-wiz-done").addEventListener("click", function(){ location.hash="#/dashboard"; route(); });
function showWebhookSecret(secret, boxId, valId){
  if(!secret) return;
  var box=$(boxId), val=$(valId);
  if(box&&val){ val.textContent=secret; box.classList.remove("hidden"); }
}
function saveWebhook(url, resultEl){
  if(url && !/^https:\/\//.test(url)){ resultEl.innerHTML='<div class="err">Alamatnya harus diawali https:// — contoh: https://tokokamu.com/arvipay-webhook</div>'; return; }
  if(DEMO){ resultEl.innerHTML='<div class="ok">Tersimpan (mode contoh).</div>'; showWebhookSecret("whsec_CONTOH_9f3k2x8q7m","wiz-webhook-secret","wiz-webhook-secret-val"); showWebhookSecret("whsec_CONTOH_9f3k2x8q7m","webhook-secret-box","webhook-secret-val"); return; }
  dashApi("/webhook","PUT",{webhook_url:url}).then(function(j){
    resultEl.innerHTML='<div class="ok">Alamat pemberitahuan tersimpan. Sekarang coba tombol tesnya supaya yakin tokomu menerima kabarnya.</div>';
    if(j&&j.webhook_secret){ showWebhookSecret(j.webhook_secret,"wiz-webhook-secret","wiz-webhook-secret-val"); showWebhookSecret(j.webhook_secret,"webhook-secret-box","webhook-secret-val"); }
  }).catch(function(e){ resultEl.innerHTML='<div class="err">'+esc(friendlyServerError(e.message))+'</div>'; });
}
function testWebhook(resultEl){
  if(DEMO){ resultEl.innerHTML='<div class="ok">Tes terkirim (mode contoh) — tokomu menjawab dengan baik.</div>'; return; }
  resultEl.innerHTML='<p class="muted">Mengirim tes ke tokomu…</p>';
  dashApi("/webhook/test","POST",{}).then(function(j){
    resultEl.innerHTML='<div class="'+(j.ok?"ok":"err")+'">'+esc(j.detail||(j.ok?"Tes berhasil.":"Tes belum berhasil."))+'</div>';
  }).catch(function(e){ resultEl.innerHTML='<div class="err">'+esc(friendlyServerError(e.message))+'</div>'; });
}
$("btn-webhook-test").addEventListener("click", function(){ testWebhook($("webhook-test-result")); });
$("btn-webhook-test-page").addEventListener("click", function(){ testWebhook($("webhook-test-page-result")); });
$("btn-copy-whsec").addEventListener("click", function(){ copyText($("wiz-webhook-secret-val").textContent,"Kunci rahasia tersalin"); });
$("btn-copy-whsec-page").addEventListener("click", function(){ copyText($("webhook-secret-val").textContent,"Kunci rahasia tersalin"); });
$("btn-webhook-rotate").addEventListener("click", function(){
  if(!confirm("Buat kunci rahasia baru? Kunci lama langsung berhenti berlaku — tokomu harus memakai yang baru.")) return;
  if(DEMO){ showWebhookSecret("whsec_CONTOH_BARU_7m2x9q","webhook-secret-box","webhook-secret-val"); toast("Kunci baru dibuat (mode contoh)"); return; }
  dashApi("/webhook/rotate-secret","POST",{}).then(function(j){ showWebhookSecret(j.webhook_secret,"webhook-secret-box","webhook-secret-val"); toast("Kunci rahasia baru dibuat — salin sekarang"); }).catch(function(e){ toast(friendlyServerError(e.message)); });
});

/* ---------- dashboard ---------- */
function loadDashboard(){
  var renderSummary=function(today,total){ $("sum-today").textContent=rp(today); $("sum-total").textContent=rp(total); };
  var renderListener=function(online,lastSeen,name){
    $("listener-dot").className="dot "+(online?"on":"off");
    $("listener-text").textContent=online?("HP pendengar terhubung"+(name?" · "+name:"")):"HP pendengar belum terhubung";
    $("listener-heartbeat").textContent=lastSeen?("terakhir terhubung "+timeAgo(lastSeen)+" ("+fmtTime(lastSeen)+")"):"Hubungkan HP dari menu Perangkat.";
    $("listener-offline-help").classList.toggle("hidden", !!online);
  };
  /* Checklist first-win: 5 langkah sampai tokomu siap menerima pembayaran.
     Langkah pertama yang belum selesai dapat tombol aksi; sisanya menunggu. */
  var renderFirstWin=function(){
    var box=$("firstwin");
    var draw=function(steps){
      var doneCount=steps.filter(function(s){ return s.done; }).length;
      var pct=Math.round(doneCount/steps.length*100);
      var firstOpen=steps.findIndex(function(s){ return !s.done; });
      var rows=steps.map(function(s,i){
        var cta="";
        if(!s.done && i===firstOpen){
          cta = s.action==="test"
            ? '<button class="btn btn-sm" id="fw-test">Buat QR Tes</button>'
            : '<a class="btn btn-sm" href="'+s.href+'">'+s.cta+'</a>';
        }
        return '<div class="fw-step'+(s.done?" done":"")+'"><span class="fw-mark">'+(s.done?"✓":(i+1))+'</span><div style="flex:1"><div class="fw-name">'+esc(s.name)+'</div><div class="fw-desc">'+esc(s.done?s.doneText:s.desc)+'</div></div>'+cta+'</div>';
      }).join("");
      box.innerHTML='<div class="card"><div class="fw-head"><h3 style="margin:0">'+(doneCount===steps.length?"Tokomu sudah siap ✓":"Siapkan tokomu sampai siap jualan")+'</h3><span class="fw-prog">'+doneCount+" dari "+steps.length+" selesai</span></div>"
        +'<div class="fw-bar"><i style="width:'+pct+'%"></i></div>'
        +(doneCount===steps.length?'<p class="muted" style="margin-top:8px">Semua langkah beres — pembayaran pembeli akan jadi Lunas otomatis. Selamat berjualan!</p>':"")
        +rows+"</div>";
      var t=$("fw-test"); if(t) t.onclick=function(){ $("menu-test").click(); };
    };
    if(DEMO){
      draw([
        {name:"Profil toko",done:true,doneText:"Nama toko tersimpan (contoh)"},
        {name:"Pasang QRIS",done:true,doneText:"QRIS terpasang (contoh)"},
        {name:"Hubungkan HP pendengar",done:true,doneText:"HP terhubung (contoh)"},
        {name:"Tes bayar sampai Lunas",done:true,doneText:"Sudah ada pembayaran lunas (contoh)"},
        {name:"Sambungkan toko",done:true,doneText:"Kunci API aktif (contoh)"}
      ]);
      return;
    }
    Promise.all([
      dashApi("/me").catch(function(){return {};}),
      dashApi("/qris").catch(function(){return {};}),
      dashApi("/summary").catch(function(){return {};}),
      dashApi("/api-keys").catch(function(){return {};}),
      dashApi("/orders").catch(function(){return {};})
    ]).then(function(r){
      var me=r[0]||{}, q=r[1]||{}, sum=r[2]||{}, keys=r[3]||{}, ord=r[4]||{};
      var hasName=!!(me.nama_toko&&String(me.nama_toko).trim());
      var hasQris=!!(q.qris&&q.qris.payload_statis);
      var hasDevice=((sum.devices||[]).some(function(d){ return !d.revoked_at; }));
      var orders=Array.isArray(ord.orders)?ord.orders:(Array.isArray(ord)?ord:[]);
      var hasPaid=orders.some(function(o){ return String(o.status||"").toLowerCase()==="paid"; });
      var keyList=Array.isArray(keys.api_keys)?keys.api_keys:(Array.isArray(keys.keys)?keys.keys:[]);
      var hasKey=(keyList.filter(function(k){ return !k.revoked_at; }).length>0);
      draw([
        {name:"Profil toko",done:hasName,doneText:"Nama toko: "+(me.nama_toko||""),desc:"Tulis nama tokomu.",href:"#/setup",cta:"Isi Profil"},
        {name:"Pasang QRIS",done:hasQris,doneText:"QRIS terpasang — uang pembeli masuk ke sana.",desc:"Unggah QRIS statis milikmu.",href:"#/setup",cta:"Pasang QRIS"},
        {name:"Hubungkan HP pendengar",done:hasDevice,doneText:"HP pendengar sudah terhubung.",desc:"Pasang aplikasi pendengar di HP Android toko.",href:"#/perangkat",cta:"Hubungkan"},
        {name:"Tes bayar sampai Lunas",done:hasPaid,doneText:"Sudah ada pembayaran yang lunas otomatis.",desc:"Bayar QR tes Rp1.000 dari HP lain dan lihat statusnya jadi Lunas.",action:"test"},
        {name:"Sambungkan toko",done:hasKey,doneText:"Kunci API aktif — tokomu bisa membuat QR pembayaran.",desc:"Buat Kunci API supaya tokomu bisa meminta QR pembayaran.",href:"#/api-key",cta:"Buat Kunci"}
      ]);
    });
  };
  renderFirstWin();
  var renderOrders=function(list){
    if(list.length){ $("dash-orders").innerHTML=list.slice(0,5).map(orderRow).join(""); return; }
    $("dash-orders").innerHTML='<div class="empty-teach"><p class="muted">Belum ada pesanan. Di sini akan muncul pesanan dari tokomu — lengkap dengan status <b>Menunggu</b> atau <b>Lunas</b> — begitu tokomu membuat QR pembayaran pertama. Mau lihat cara kerjanya?</p><button class="btn btn-ghost btn-sm" id="empty-test-btn" style="width:100%">Buat QR Tes Rp1.000</button></div>';
    $("empty-test-btn").onclick=function(){ $("menu-test").click(); };
  };
  if(DEMO){ var os=demoOrders(); renderSummary(125240, 2845140); renderListener(true, new Date(Date.now()-45000).toISOString(), "HP Toko (contoh)"); renderOrders(os); return; }
  dashApi("/summary").then(function(j){ renderSummary(j.revenue_today||j.today_total||j.today||0, j.revenue_total||j.total||j.all_time_total||0); var d=(j.devices&&j.devices[0])||j.listener||{}; renderListener(!!(d.online||d.connected), d.last_heartbeat_at||d.last_seen_at||d.heartbeat_at, d.nama||d.name); }).catch(function(){ renderSummary(0,0); renderListener(false,null); });
  dashApi("/orders").then(function(j){ renderOrders(j.orders||j||[]); }).catch(function(){ renderOrders([]); });
}
$("menu-test").addEventListener("click", function(){
  var slot=$("dash-test-slot");
  slot.innerHTML='<div class="card"><h3>QR Tes</h3><div class="qrbox" id="dash-test-qr"></div><div class="countdown" id="dash-test-count">15:00</div><p style="text-align:center;margin:8px 0">Total bayar: <b id="dash-test-amt">Rp-</b></p><p style="text-align:center"><span class="chip pending" id="dash-test-status">Menunggu pembayaran</span></p>'+(DEMO?'<div style="margin-top:14px"><button class="btn btn-ghost btn-sm" id="dash-test-sim" style="width:100%">Simulasi: pembayaran masuk (mode contoh)</button></div>':"")+'</div>';
  slot.scrollIntoView({behavior:"smooth"});
  startTest($("dash-test-qr"),$("dash-test-amt"),$("dash-test-status"),$("dash-test-count"),null, loadDashboard);
  var sim=$("dash-test-sim"); if(sim) sim.onclick=function(){ if(state._testPaid) state._testPaid(); };
});

/* ---------- QRIS page ---------- */
function loadQRISPage(){
  var render=function(payload, merchant){
    state.qrisPayload=payload||state.qrisPayload;
    if(!payload){ $("qris-card").innerHTML='<p class="muted">Belum ada QRIS tersimpan.</p><div style="margin-top:12px"><button class="btn" id="btn-qris-add">Pasang QRIS</button></div>'; $("btn-qris-add").onclick=function(){ $("qris-edit-card").classList.remove("hidden"); }; return; }
    var short=payload.length>42?payload.slice(0,24)+"…"+payload.slice(-10):payload;
    $("qris-card").innerHTML='<p class="small">Nama merchant</p><p style="font-size:18px;font-weight:800;margin:2px 0 10px">'+esc(merchant||parseQRIS(payload).merchant||"-")+'</p><p class="small">Teks QRIS tersimpan</p><div class="mono">'+esc(short)+'</div><div class="qrbox" id="qris-page-qr" style="margin:16px auto 4px"></div><div style="margin-top:14px"><button class="btn btn-ghost" id="btn-qris-edit">Edit</button></div>';
    renderQR($("qris-page-qr"), payload, 220);
    $("btn-qris-edit").onclick=function(){ $("qris-edit-card").classList.remove("hidden"); $("qris-edit-card").scrollIntoView({behavior:"smooth"}); };
  };
  if(DEMO){ render(state.qrisPayload||DEMO_QRIS, state.qrisMerchant||"TOKO CONTOH"); return; }
  dashApi("/qris").then(function(j){ render((j.qris&&j.qris.payload_statis)||j.payload, (j.qris&&j.qris.nama_merchant_qris)||j.merchant_name||j.merchant); }).catch(function(){ render(""); });
}
$("btn-qris-edit-cancel").addEventListener("click", function(){ $("qris-edit-card").classList.add("hidden"); });
$("btn-qris-edit-img").addEventListener("click", function(){ $("qris-edit-file").click(); });
$("qris-edit-file").addEventListener("change", function(){ var f=this.files[0]; if(!f) return; readQRFromFile(f,function(data,err){ if(err){ $("qris-edit-result").innerHTML='<div class="err">'+esc(err)+'</div>'; return; } $("qris-edit-payload").value=data; var p=parseQRIS(data); $("qris-edit-result").innerHTML=p.ok?'<div class="ok">Terbaca: <b>'+esc(p.merchant)+'</b></div>':'<div class="err">'+esc(p.errors.join(" "))+'</div>'; }); });
$("btn-qris-edit-save").addEventListener("click", function(){
  var p=parseQRIS($("qris-edit-payload").value);
  if(!p.ok){ $("qris-edit-result").innerHTML='<div class="err">'+esc(p.errors.join(" "))+'</div>'; return; }
  var done=function(){ state.qrisPayload=p.payload; state.qrisMerchant=p.merchant; $("qris-edit-card").classList.add("hidden"); toast("QRIS diganti"); loadQRISPage(); };
  if(DEMO){ done(); return; }
  dashApi("/qris","PUT",{payload_statis:p.payload}).then(done).catch(function(e){ $("qris-edit-result").innerHTML='<div class="err">'+esc(friendlyServerError(e.message))+'</div>'; });
});

/* ---------- devices ---------- */
function loadDevices(){
  var render=function(list){
    $("devices-list").innerHTML=list.length?list.map(function(d){ var online=d.online||d.connected; return '<div class="card"><div class="statusline"><span class="dot '+(online?"on":"off")+'"></span><b>'+esc(d.name||"HP Pendengar")+'</b></div><p class="small" style="margin-top:6px">'+(online?"terhubung":"tidak terhubung")+(d.last_seen_at||d.heartbeat_at?" · terakhir terhubung "+esc(timeAgo(d.last_seen_at||d.heartbeat_at)):"")+'</p></div>'; }).join(""):'<div class="card empty-teach"><h3>Belum ada HP pendengar</h3><p class="muted">Di sini akan tampil HP Android toko yang mendengarkan pembayaran masuk — lengkap dengan status terhubung dan kapan terakhir ia melapor. Tanpa HP ini, pembayaran tidak bisa jadi Lunas otomatis. Hubungkan HP pertamamu: unduh aplikasinya, izinkan notifikasi, lalu pindai kode pairing.</p><button class="btn" id="empty-device-btn">Hubungkan HP Pertama</button></div>';
    var eb=$("empty-device-btn"); if(eb) eb.onclick=function(){ $("btn-device-add").click(); };
  };
  if(DEMO){ render([{name:"HP Toko (contoh)",online:true,last_seen_at:new Date(Date.now()-45000).toISOString()}]); return; }
  dashApi("/summary").then(function(j){ render(j.devices||[]); }).catch(function(){ render([]); });
}
$("btn-device-add").addEventListener("click", function(){ $("device-add-card").classList.remove("hidden"); loadPairing($("device-pairing-qr"), $("device-pairing-code"), null); $("device-add-card").scrollIntoView({behavior:"smooth"}); });

/* ---------- api keys ---------- */
function loadApiKeys(){
  var render=function(list){
    $("apikey-list").innerHTML=list.length?list.map(function(k){ var revoked=k.revoked||k.status==="revoked"; return '<div class="card"><div class="statusline"><span class="dot '+(revoked?"off":"on")+'"></span><b class="mono" style="border:none;padding:0;background:none">'+esc(k.prefix||k.key_prefix||"arv_live_…")+'</b></div><p class="small" style="margin:6px 0">'+esc(k.label||"Kunci API")+(k.created_at?" · dibuat "+esc(fmtTime(k.created_at)):"")+(revoked?" · sudah dicabut":"")+'</p>'+(revoked?"":'<button class="btn btn-sm btn-danger" data-revoke="'+esc(k.id)+'">Cabut kunci ini</button>')+'</div>'; }).join(""):'<div class="card"><p class="muted">Belum ada kunci API.</p></div>';
    document.querySelectorAll("[data-revoke]").forEach(function(b){ b.onclick=function(){ revokeKey(b.getAttribute("data-revoke")); }; });
  };
  if(DEMO){ render([{id:"key_contoh",prefix:"arv_live_9f3k…",label:"Kunci utama (contoh)",created_at:new Date(Date.now()-86400000).toISOString()}]); return; }
  dashApi("/api-keys").then(function(j){ render(j.keys||j.api_keys||j||[]); }).catch(function(){ render([]); });
}
function revokeKey(id){
  if(!confirm("Cabut kunci ini? Toko yang memakainya tidak bisa membuat QR lagi.")) return;
  if(DEMO){ toast("Kunci dicabut (mode contoh)"); $("apikey-list").innerHTML='<div class="card"><p class="muted">Kunci contoh sudah dicabut. Buat kunci baru untuk lanjut.</p></div>'; return; }
  dashApi("/api-keys/"+encodeURIComponent(id),"DELETE").then(function(){ toast("Kunci dicabut"); loadApiKeys(); }).catch(function(e){ toast(friendlyServerError(e.message)); });
}
$("btn-apikey-create").addEventListener("click", function(){
  var showNew=function(plain){ state.apiKeyPlain=plain; $("apikey-new").innerHTML='<div class="card"><h3>Kunci baru kamu</h3><p class="muted">Salin sekarang — kunci utuh hanya tampil sekali ini.</p><div class="copyrow" style="margin-top:10px"><div class="mono">'+esc(plain)+'</div><button class="btn btn-sm" id="btn-copy-newkey">Salin</button></div></div>'; $("btn-copy-newkey").onclick=function(){ copyText(plain,"Kunci tersalin"); }; };
  if(DEMO){ showNew("arv_live_CONTOH_"+Math.random().toString(36).slice(2,10)); return; }
  dashApi("/api-keys","POST",{label:"Kunci API"}).then(function(j){ showNew(j.key||j.api_key||j.plaintext||""); loadApiKeys(); }).catch(function(e){ toast(friendlyServerError(e.message)); });
});

/* ---------- webhook page ---------- */
function loadWebhookPage(){
  loadTelegram();
  loadDeliveries();
  if(DEMO){ $("webhook-url").value=""; return; }
  dashApi("/me").then(function(j){ if(j.webhook_url||(j.merchant&&j.merchant.webhook_url)) $("webhook-url").value=j.webhook_url||(j.merchant&&j.merchant.webhook_url); }).catch(function(){});
}
$("btn-webhook-save").addEventListener("click", function(){ saveWebhook($("webhook-url").value.trim(), $("webhook-page-result")); });

/* ---------- history ---------- */
function loadHistory(){
  $("tab-orders").classList.toggle("active", state.historyTab==="orders");
  $("tab-unmatched").classList.toggle("active", state.historyTab==="unmatched");
  if(state.historyTab==="unmatched"){
    var renderU=function(list){ $("history-list").innerHTML=list.length?list.map(function(u){ return '<div class="order"><div style="flex:1"><div class="amt">'+rp(u.amount)+'</div><div class="meta">'+esc(u.source||"Pembayaran masuk")+' · '+esc(fmtTime(u.created_at))+(u.note?" · "+esc(u.note):"")+'</div></div><span class="chip expired">Tidak cocok</span></div>'; }).join(""):'<div class="empty-teach"><p class="muted">Tidak ada pembayaran yang tidak cocok — bagus. Kalau nanti ada pembayaran masuk yang nominalnya tidak sama dengan pesanan mana pun (mis. pembeli salah nominal), pembayaran itu akan muncul di sini supaya bisa kamu periksa dan cocokkan manual.</p></div>'; };
    if(DEMO){ renderU(demoUnmatched()); return; }
    dashApi("/payment-events?status=unmatched").then(function(j){ renderU(j.payment_events||j.unmatched||j||[]); }).catch(function(){ renderU([]); });
    return;
  }
  var renderO=function(list){
    if(list.length){ $("history-list").innerHTML=list.map(orderRow).join(""); return; }
    $("history-list").innerHTML='<div class="empty-teach"><p class="muted">Belum ada pesanan. Semua pesanan dari tokomu akan tercatat di sini — yang <b>Lunas</b>, yang masih <b>Menunggu</b>, sampai yang <b>Kadaluarsa</b> — supaya kamu bisa memeriksa pembayaran kapan pun. Coba buat pesanan pertamamu:</p><a class="btn btn-ghost btn-sm" href="#/dashboard" style="width:100%">Buat QR Tes di Beranda</a></div>';
  };
  if(DEMO){ renderO(demoOrders()); return; }
  dashApi("/orders").then(function(j){ renderO(j.orders||j||[]); }).catch(function(){ renderO([]); });
}
$("tab-orders").addEventListener("click", function(){ state.historyTab="orders"; loadHistory(); });
$("tab-unmatched").addEventListener("click", function(){ state.historyTab="unmatched"; loadHistory(); });

/* ---------- help ---------- */
function loadHelp(){
  var base=DEMO?"https://PROJECT.supabase.co":CFG.SUPABASE_URL;
  $("help-code-create").textContent=createOrderExample(state.apiKeyPlain);
  $("help-code-webhook").textContent=
'// Di server tokomu (contoh Node.js):\n'+
'const crypto = require("crypto");\n'+
'app.post("/arvipay-webhook", (req, res) => {\n'+
'  const tanda = req.headers["x-arvipay-signature"]; // "sha256=..."\n'+
'  const hitung = "sha256=" + crypto\n'+
'    .createHmac("sha256", KUNCI_RAHASIA_WEBHOOK_KAMU)\n'+
'    .update(JSON.stringify(req.body)).digest("hex");\n'+
'  if (tanda !== hitung) return res.status(401).end(); // bukan dari ArviPay\n'+
'  if (req.body.event === "order.paid") {\n'+
'    // pesanan req.body.external_id sudah lunas — kirim barangnya!\n'+
'  }\n'+
'  res.json({ ok: true });\n'+
'});';
  $("help-code-status").textContent=
'const res = await fetch(\n'+
'  "'+base+'/functions/v1/order-status?order_id=" + orderId,\n'+
'  { headers: { "X-Api-Key": "'+(state.apiKeyPlain||"KUNCI_API_KAMU")+'" } }\n'+
');\nconst s = await res.json();\nif (s.status === "paid") { /* sudah lunas */ }';
}
document.querySelectorAll("[data-copy]").forEach(function(b){ b.addEventListener("click", function(){ var el=$(b.getAttribute("data-copy")); if(el) copyText(el.textContent,"Contoh kode tersalin"); }); });

/* ---------- link bayar (merchant) ---------- */
function payLinkUrl(slug){ return location.origin + location.pathname + "#/bayar/" + slug; }
function loadLinksPage(){
  var render=function(list){
    if(!list.length){ $("links-list").innerHTML='<div class="empty-teach"><p class="muted">Belum ada link. Link bayar cocok untuk jualan lewat WhatsApp/Telegram: buat link di atas, salin, kirim ke pembeli. Pembeli membayar sendiri dan kamu langsung tahu saat lunas.</p></div>'; return; }
    $("links-list").innerHTML=list.map(function(l){
      var url=payLinkUrl(l.slug);
      var statusTxt=l.active?'<span class="chip paid">Aktif</span>':'<span class="chip expired">Mati</span>';
      var amt=l.amount?rp(l.amount):"Nominal bebas";
      var exp=l.expires_at?' · sampai '+esc(fmtTime(l.expires_at)):"";
      return '<div class="linkrow"><div style="flex:1"><div class="amt">'+esc(l.title)+' '+statusTxt+'</div><div class="meta">'+amt+exp+' · '+l.paid_count+' lunas ('+rp(l.paid_total)+')</div><div class="mono" style="margin-top:6px">'+esc(url)+'</div></div><div class="linkrow-actions"><button class="btn btn-sm" data-copy-link="'+esc(url)+'">Salin</button><button class="btn btn-sm btn-ghost" data-toggle-link="'+l.id+'" data-active="'+(l.active?"1":"0")+'">'+(l.active?"Matikan":"Aktifkan")+'</button></div></div>';
    }).join("");
    document.querySelectorAll("[data-copy-link]").forEach(function(b){ b.addEventListener("click", function(){ copyText(b.getAttribute("data-copy-link"),"Link tersalin — kirim ke pembeli"); }); });
    document.querySelectorAll("[data-toggle-link]").forEach(function(b){ b.addEventListener("click", function(){
      var id=b.getAttribute("data-toggle-link"), act=b.getAttribute("data-active")==="1";
      b.disabled=true;
      dashApi("/payment-links/"+id,"PUT",{active:!act}).then(function(){ toast(act?"Link dimatikan":"Link diaktifkan"); loadLinksPage(); }).catch(function(e){ b.disabled=false; toast(friendlyServerError(e.message)); });
    }); });
  };
  if(DEMO){ render([{id:"demo1",slug:"contoh-a1b2c3",title:"Contoh Produk",amount:25000,active:true,expires_at:null,paid_count:2,paid_total:50139}]); return; }
  dashApi("/payment-links").then(function(j){ render(j.payment_links||[]); }).catch(function(e){ $("links-list").innerHTML='<p class="muted">'+esc(friendlyServerError(e.message))+'</p>'; });
}
$("btn-link-create").addEventListener("click", function(){
  var title=$("link-title").value.trim();
  var desc=$("link-desc").value.trim();
  var amtRaw=$("link-amount").value.trim();
  var expRaw=$("link-expiry").value;
  var out=$("link-create-result");
  if(!title){ out.innerHTML='<p class="err">Judul link wajib diisi.</p>'; $("link-title").focus(); return; }
  var body={title:title, description:desc};
  if(amtRaw){ var amt=parseInt(amtRaw,10); if(!Number.isInteger(amt)||amt<=0){ out.innerHTML='<p class="err">Nominal harus bilangan bulat rupiah.</p>'; return; } body.amount=amt; }
  if(expRaw){ body.expires_at=new Date(expRaw).toISOString(); }
  var btn=$("btn-link-create"); btn.disabled=true; btn.textContent="Membuat…";
  var done=function(l){
    btn.disabled=false; btn.textContent="Buat Link";
    var url=payLinkUrl(l.slug);
    out.innerHTML='<div class="okbox">Link jadi. Salin dan kirim ke pembeli:<div class="copyrow" style="margin-top:8px"><div class="mono">'+esc(url)+'</div><button class="btn btn-sm" id="btn-copy-newlink">Salin</button></div></div>';
    $("btn-copy-newlink").onclick=function(){ copyText(url,"Link tersalin"); };
    $("link-title").value=""; $("link-desc").value=""; $("link-amount").value=""; $("link-expiry").value="";
    loadLinksPage();
  };
  if(DEMO){ done({slug:"contoh-"+Math.random().toString(36).slice(2,8)}); return; }
  dashApi("/payment-links","POST",body).then(done).catch(function(e){ btn.disabled=false; btn.textContent="Buat Link"; out.innerHTML='<p class="err">'+esc(friendlyServerError(e.message))+'</p>'; });
});

/* ---------- laporan ---------- */
var repRange="week";
function loadReportsPage(){
  ["day","week","month"].forEach(function(r){ $("rep-"+r).classList.toggle("active", repRange===r); });
  var render=function(s){
    $("rep-total").textContent=rp(s.paid_total);
    $("rep-sub").textContent=s.paid_count+" transaksi lunas · rata-rata "+rp(s.paid_avg)+" · "+s.pending_count+" menunggu · "+s.expired_count+" kedaluwarsa"+(s.via_link_count?" · "+s.via_link_count+" lewat link bayar":"");
    var max=1; s.days.forEach(function(d){ if(d.paid_total>max) max=d.paid_total; });
    $("rep-days").innerHTML=s.days.map(function(d){
      var w=Math.round(d.paid_total/max*100);
      var label=new Date(d.date+"T00:00:00+07:00").toLocaleDateString("id-ID",{day:"numeric",month:"short"});
      return '<div class="dayrow"><span class="daylabel">'+label+'</span><span class="daybar"><span style="width:'+w+'%"></span></span><span class="dayval">'+rp(d.paid_total)+(d.paid_count?' ('+d.paid_count+')':"")+'</span></div>';
    }).join("") || '<p class="muted">Belum ada transaksi lunas pada rentang ini.</p>';
  };
  if(DEMO){ render({paid_total:251463,paid_count:3,paid_avg:83821,pending_count:1,expired_count:1,via_link_count:1,days:[{date:"2026-12-13",paid_total:175045,paid_count:1},{date:"2026-12-12",paid_total:76301,paid_count:2}]}); return; }
  dashApi("/reports?range="+repRange).then(render).catch(function(e){ $("rep-sub").textContent=friendlyServerError(e.message); });
}
["day","week","month"].forEach(function(r){ $("rep-"+r).addEventListener("click", function(){ repRange=r; loadReportsPage(); }); });
$("btn-rep-csv").addEventListener("click", function(){
  var out=$("rep-csv-result");
  if(DEMO){ out.innerHTML='<p class="small">Mode contoh: unduhan CSV aktif setelah terhubung ke server asli.</p>'; return; }
  var days=repRange==="day"?1:repRange==="week"?7:30;
  var to=new Date(); var from=new Date(Date.now()-(days-1)*86400000); from.setHours(0,0,0,0);
  var btn=$("btn-rep-csv"); btn.disabled=true; btn.textContent="Menyiapkan…";
  apiHeaders().then(function(h){
    return fetch(API_BASE+"/dashboard-api/reports/export?from="+encodeURIComponent(from.toISOString())+"&to="+encodeURIComponent(to.toISOString()),{headers:h});
  }).then(function(r){
    if(!r.ok) return r.json().catch(function(){return {};}).then(function(j){ throw new Error(j.error||"Gagal membuat CSV"); });
    return r.blob();
  }).then(function(blob){
    var a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download="arvipay-transaksi.csv"; document.body.appendChild(a); a.click(); a.remove();
    btn.disabled=false; btn.textContent="Unduh CSV"; out.innerHTML='<p class="small">CSV terunduh.</p>';
  }).catch(function(e){ btn.disabled=false; btn.textContent="Unduh CSV"; out.innerHTML='<p class="err">'+esc(friendlyServerError(e.message))+'</p>'; });
});

/* ---------- webhook deliveries log ---------- */
function loadDeliveries(){
  var render=function(list){
    if(!list.length){ $("webhook-deliveries").innerHTML='<div class="empty-teach"><p class="muted">Belum ada pengiriman. Setiap pembayaran lunas akan mengantar satu kabar ke alamat webhook tokomu, dan catatannya muncul di sini — berhasil atau gagal, lengkap dengan tombol kirim ulang.</p></div>'; return; }
    $("webhook-deliveries").innerHTML=list.map(function(d){
      var st=d.status==="success"?'<span class="chip paid">Terkirim</span>':d.status==="failed"?'<span class="chip failed">Gagal</span>':'<span class="chip pending">Menunggu</span>';
      var err=d.last_error?'<div class="meta" style="color:var(--bad,#e5484d)">'+esc(d.last_error)+'</div>':"";
      var resend=d.status==="success"?"":'<button class="btn btn-sm btn-ghost" data-resend="'+d.id+'">Kirim ulang</button>';
      return '<div class="order"><div style="flex:1"><div class="amt">'+esc(d.event||"order.paid")+' '+st+'</div><div class="meta">'+esc(fmtTime(d.created_at))+' · percobaan '+d.attempts+'</div>'+err+'</div>'+resend+'</div>';
    }).join("");
    document.querySelectorAll("[data-resend]").forEach(function(b){ b.addEventListener("click", function(){
      b.disabled=true; b.textContent="Mengirim…";
      dashApi("/webhook-deliveries/"+b.getAttribute("data-resend")+"/resend","POST",{}).then(function(j){ toast(j.ok?"Webhook terkirim":"Masih gagal: "+(j.detail||"")); loadDeliveries(); }).catch(function(e){ b.disabled=false; b.textContent="Kirim ulang"; toast(friendlyServerError(e.message)); });
    }); });
  };
  if(DEMO){ render([]); return; }
  dashApi("/webhook-deliveries?limit=30").then(function(j){ render(j.deliveries||[]); }).catch(function(){ render([]); });
}
$("btn-deliveries-refresh").addEventListener("click", loadDeliveries);

/* ---------- telegram ---------- */
function renderTelegram(j){
  var box=$("telegram-status"), actions=$("telegram-actions");
  if(!j.linked){
    box.innerHTML='<p class="muted">Belum terhubung.'+(j.bot_ready?"":" (Bot Telegram ArviPay sedang disiapkan; kode tetap bisa dibuat.)")+'</p>';
    actions.innerHTML='<button class="btn" id="btn-tg-link">Hubungkan Telegram</button>';
    $("btn-tg-link").addEventListener("click", function(){
      var b=$("btn-tg-link"); b.disabled=true; b.textContent="Membuat kode…";
      dashApi("/telegram/link-code","POST",{}).then(function(r){
        b.disabled=false; b.textContent="Buat kode baru";
        $("telegram-link-box").classList.remove("hidden");
        $("telegram-code").textContent=r.code;
        $("telegram-code-expiry").textContent="Berlaku sampai "+fmtTime(r.expires_at);
        var dl=$("telegram-deep-link");
        if(r.deep_link){ dl.href=r.deep_link; dl.classList.remove("hidden"); } else { dl.classList.add("hidden"); }
        toast("Kode dibuat — selesaikan di Telegram");
      }).catch(function(e){ b.disabled=false; b.textContent="Hubungkan Telegram"; toast(friendlyServerError(e.message)); });
    });
    return;
  }
  $("telegram-link-box").classList.add("hidden");
  box.innerHTML='<p class="muted">Terhubung'+(j.username?' sebagai <b>@'+esc(j.username)+'</b>':"")+' sejak '+esc(fmtTime(j.linked_at))+'.</p>'
    +'<label class="checkrow"><input type="checkbox" id="tg-notify-paid"'+(j.notify_paid?" checked":"")+'> Kabari saat pembayaran lunas</label>'
    +'<label class="checkrow"><input type="checkbox" id="tg-notify-offline"'+(j.notify_offline?" checked":"")+'> Kabari bila HP pendengar berhenti terdengar</label>';
  actions.innerHTML='<div class="btn-row"><button class="btn btn-ghost" id="btn-tg-test">Kirim Pesan Tes</button><button class="btn btn-ghost" id="btn-tg-unlink">Putuskan</button></div>';
  var savePrefs=function(){
    dashApi("/telegram/prefs","PUT",{notify_paid:$("tg-notify-paid").checked, notify_offline:$("tg-notify-offline").checked}).then(function(){ toast("Pilihan tersimpan"); }).catch(function(e){ toast(friendlyServerError(e.message)); });
  };
  $("tg-notify-paid").addEventListener("change", savePrefs);
  $("tg-notify-offline").addEventListener("change", savePrefs);
  $("btn-tg-test").addEventListener("click", function(){
    dashApi("/telegram/test","POST",{}).then(function(){ $("telegram-result").innerHTML='<p class="small">Pesan tes dikirim — periksa Telegram kamu.</p>'; }).catch(function(e){ toast(friendlyServerError(e.message)); });
  });
  $("btn-tg-unlink").addEventListener("click", function(){
    dashApi("/telegram","DELETE").then(function(){ toast("Telegram diputuskan"); loadTelegram(); }).catch(function(e){ toast(friendlyServerError(e.message)); });
  });
}
function loadTelegram(){
  if(DEMO){ renderTelegram({linked:false,bot_ready:false}); return; }
  dashApi("/telegram").then(renderTelegram).catch(function(){ $("telegram-status").innerHTML='<p class="muted">Tidak bisa memuat status Telegram.</p>'; });
}

/* ---------- halaman bayar publik ---------- */
var payPoll=null, payTimer=null;
function stopPayPoll(){ if(payPoll){ clearInterval(payPoll); payPoll=null; } if(payTimer){ clearInterval(payTimer); payTimer=null; } }
function payApi(path, method, body){
  return fetch(API_BASE+"/pay-link"+path,{method:method||"GET",headers:{"apikey":CFG.SUPABASE_ANON_KEY,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined}).then(function(r){ return r.json().catch(function(){return {};}).then(function(j){ if(!r.ok) throw new Error(j.error||("Gagal ("+r.status+")")); return j; }); });
}
function loadPayPage(slug){
  stopPayPoll();
  var body=$("pay-body");
  if(DEMO){ body.innerHTML='<div class="card"><h3>Mode contoh</h3><p class="muted">Halaman bayar aktif setelah terhubung ke server asli.</p></div>'; return; }
  body.innerHTML='<p class="muted">Memuat…</p>';
  payApi("?slug="+encodeURIComponent(slug)).then(function(l){
    var amtField = l.amount
      ? '<p class="muted">Total yang dibayar:</p><div class="big" style="font-size:34px">'+rp(l.amount)+'</div><p class="small">Ditambah kode unik kecil Rp1–200 supaya pembayaranmu dikenali otomatis.</p>'
      : '<label class="f" for="pay-amount">Nominal yang mau kamu bayar (Rp)</label><input type="number" id="pay-amount" inputmode="numeric" placeholder="mis. 50000"><p class="small">Minimal Rp1.000. Nanti ditambah kode unik kecil Rp1–200.</p>';
    body.innerHTML='<div class="card"><p class="small">'+esc(l.store_name||"Toko")+(l.qris_name&&l.qris_name!==l.store_name?' · QRIS '+esc(l.qris_name):"")+'</p>'
      +'<h2 class="page" style="margin-top:4px">'+esc(l.title)+'</h2>'
      +(l.description?'<p class="muted">'+esc(l.description)+'</p>':"")
      +amtField
      +'<label class="f" for="pay-name">Nama kamu (boleh kosong)</label><input type="text" id="pay-name" placeholder="mis. Budi" maxlength="60">'
      +'<div style="margin-top:14px"><button class="btn" id="btn-pay-now">Bayar Sekarang</button></div>'
      +'<div id="pay-result"></div>'
      +'<p class="small" style="margin-top:14px">Pembayaranmu masuk langsung ke QRIS penjual. ArviPay hanya membantu mengonfirmasi.</p></div>';
    $("btn-pay-now").addEventListener("click", function(){
      var payload={slug:slug, buyer_name:$("pay-name").value.trim()};
      if(!l.amount){ var a=parseInt($("pay-amount").value,10); if(!Number.isInteger(a)||a<1000){ $("pay-result").innerHTML='<p class="err">Tulis nominal minimal Rp1.000.</p>'; return; } payload.amount=a; }
      var btn=$("btn-pay-now"); btn.disabled=true; btn.textContent="Membuat QR…";
      payApi("","POST",payload).then(function(o){ showPayQR(o, l); }).catch(function(e){ btn.disabled=false; btn.textContent="Bayar Sekarang"; $("pay-result").innerHTML='<p class="err">'+esc(e.message)+'</p>'; });
    });
  }).catch(function(e){
    body.innerHTML='<div class="card"><h3>Link tidak bisa dipakai</h3><p class="muted">'+esc(e.message)+'</p><p class="small">Periksa lagi link dari penjual, atau hubungi penjualnya.</p></div>';
  });
}
function showPayQR(o, link){
  var body=$("pay-body");
  body.innerHTML='<div class="card" style="text-align:center"><h3>'+esc(link.title)+'</h3>'
    +'<p class="muted">Pindai QR ini dengan aplikasi pembayaran apa saja, lalu bayar <b>persis</b> sebesar:</p>'
    +'<div class="big" style="font-size:36px">'+rp(o.total)+'</div>'
    +'<p class="small">sudah termasuk kode unik — jangan dibulatkan, supaya pembayaranmu dikenali</p>'
    +'<div class="qrbox" id="pay-qr" style="margin:14px auto"></div>'
    +'<p class="small">Berlaku <b id="pay-countdown">--:--</b> lagi</p>'
    +'<div id="pay-status"><p class="muted">Menunggu pembayaran…</p></div>'
    +'<p class="small">Sesudah membayar, halaman ini berubah sendiri. Jangan tutup dulu ya.</p></div>';
  renderQR($("pay-qr"), o.qr_payload, 260);
  var exp=new Date(o.expires_at).getTime();
  var tick=function(){
    var left=Math.max(0, Math.floor((exp-Date.now())/1000));
    var mm=String(Math.floor(left/60)).padStart(2,"0"), ss=String(left%60).padStart(2,"0");
    var el=$("pay-countdown"); if(el) el.textContent=mm+":"+ss;
    if(left<=0){ stopPayPoll(); var st=$("pay-status"); if(st) st.innerHTML='<p class="err">QR kedaluwarsa. Muat ulang halaman ini untuk membuat QR baru.</p><button class="btn" onclick="location.reload()">Buat QR Baru</button>'; }
  };
  tick(); payTimer=setInterval(tick,1000);
  var poll=function(){
    payApi("/status?order_id="+encodeURIComponent(o.order_id)).then(function(s){
      if(s.status==="paid"){
        stopPayPoll();
        body.innerHTML='<div class="card" style="text-align:center"><div class="big" style="font-size:40px;color:var(--ok,#30a46c)">Lunas</div><p class="muted">Pembayaran '+rp(s.total)+' untuk <b>'+esc(link.title)+'</b> sudah diterima penjual.</p><p class="small">Terima kasih. Kamu boleh menutup halaman ini.</p></div>';
      } else if(s.status==="expired"){
        stopPayPoll();
        var st=$("pay-status"); if(st) st.innerHTML='<p class="err">QR kedaluwarsa.</p><button class="btn" onclick="location.reload()">Buat QR Baru</button>';
      }
    }).catch(function(){});
  };
  payPoll=setInterval(poll,3000);
}

/* ---------- boot ---------- */
["landing","auth","setup","dash","qris"].forEach(function(){});
demoBanner($("demo-banner-landing")); demoBanner($("demo-banner-auth")); demoBanner($("demo-banner-setup")); demoBanner($("demo-banner-dash"));
window.addEventListener("hashchange", route);
if(DEMO){ route(); }
else if(sb){ sb.auth.getSession().then(function(r){ state.user=r.data&&r.data.session?r.data.session.user:null; route(); }); sb.auth.onAuthStateChange(function(ev,session){ state.user=session?session.user:null; if(ev==="PASSWORD_RECOVERY"){ location.hash="#/masuk"; route(); $("auth-reset-card").classList.remove("hidden"); $("auth-reset-card").scrollIntoView({behavior:"smooth"}); return; } if(ev==="SIGNED_IN" && location.hash.indexOf("access_token=")>=0){ var u=session?session.user:null; var created=u&&u.created_at?new Date(u.created_at).getTime():0; location.hash=(Date.now()-created<180000)?"#/setup":"#/dashboard"; } route(); }); }
else { route(); }
})();

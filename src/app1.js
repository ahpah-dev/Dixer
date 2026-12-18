/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const enc = new TextEncoder(), dec = new TextDecoder();
const DEFAULT_CHANNELS = [
  {id:'general', name:'general', topic:'Hang out and chat about anything'},
  {id:'debates', name:'debates', topic:'Respectful disagreement encouraged'},
  {id:'media',   name:'media',   topic:'Share images and links'}
];
const CH_RE = /^[a-z0-9-]{1,24}$/;
const COMMONS = {
  room: 'dixer-commons', title: 'Dixer Commons',
  channels: [
    {id:'general',       name:'general',       topic:'Say hi, meet people, hang out'},
    {id:'introductions', name:'introductions', topic:'Tell us who you are and what you are into'},
    {id:'debates',       name:'debates',       topic:'Respectful disagreement encouraged'},
    {id:'gaming',        name:'gaming',        topic:'Looking for a squad? Post it here'},
    {id:'media',         name:'media',         topic:'Share images and links'},
    {id:'help',          name:'help',          topic:'Questions about Dixer'}
  ]
};
const APP_ID = 'dixer-p2p-v1';
const LS = {get:(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch{return d}}, set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
const rid = (n=10) => hex(crypto.getRandomValues(new Uint8Array(n)));
const b64 = u8 => { let s=''; for (let i=0;i<u8.length;i+=0x8000) s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const hex = buf => [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');
const esc = s => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const linkify = s => esc(s).replace(/\bhttps?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
const hue = s => { let h=0; for (const c of s) h=(h*31+c.charCodeAt(0))>>>0; return h%360; };
const color = s => `hsl(${hue(s)} 55% 48%)`;
const fmtTime = ts => { const d=new Date(ts), n=new Date(); const t=d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}); return d.toDateString()===n.toDateString()? 'Today at '+t : d.toLocaleDateString()+' '+t; };
let toastT; const toast = m => { const t=$('#toast'); t.textContent=m; t.style.display='block'; clearTimeout(toastT); toastT=setTimeout(()=>t.style.display='none',3000); };

/* ---------- crypto (AES-GCM, PBKDF2) ---------- */
// Room topic and encryption key are derived separately so the signaling topic never reveals the key.
async function sha256hex(str){ return hex(await crypto.subtle.digest('SHA-256', enc.encode(str))); }
async function deriveKey(room, pass){
  if (!pass) return null;
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {name:'PBKDF2', salt: enc.encode('dixer-key:'+room), iterations: 200000, hash:'SHA-256'},
    base, {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
}
async function seal(key, obj){
  const json = JSON.stringify(obj);
  if (!key) return {p: json};
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, enc.encode(json)));
  return {iv: b64(iv), c: b64(ct)};
}
async function open(key, pkt){
  try{
    if (!pkt || typeof pkt!=='object') return null;
    if (!key) return pkt.p ? JSON.parse(pkt.p) : null;
    if (!pkt.iv) return null;
    const pt = await crypto.subtle.decrypt({name:'AES-GCM', iv: unb64(pkt.iv)}, key, unb64(pkt.c));
    return JSON.parse(dec.decode(pt));
  }catch{ return null; }
}

/* ---------- IndexedDB ---------- */
const DB = (() => {
  let db;
  const init = () => new Promise((res, rej) => {
    const r = indexedDB.open('dixer', 3);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('messages')) { const s = d.createObjectStore('messages', {keyPath:['room','id']}); s.createIndex('byRoom', 'room'); }
      if (!d.objectStoreNames.contains('config')) d.createObjectStore('config', {keyPath:'room'});
      if (!d.objectStoreNames.contains('direct')) {
        const dm = d.createObjectStore('direct', {keyPath:['room','me','peer','id']});
        dm.createIndex('accountRoom', ['me','room']);
      }
    };
    r.onsuccess = () => { db = r.result; db.onversionchange = () => db.close(); res(); };
    r.onerror = () => rej(r.error);
  });
  const tx = (mode, fn, store='messages') => !db ? Promise.resolve(undefined) : new Promise((res, rej) => {
    const t = db.transaction(store, mode); const st = t.objectStore(store);
    let out; try { out = fn(st); } catch(e){ rej(e); return; }
    t.oncomplete = () => res(out instanceof IDBRequest ? out.result : undefined);
    t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
  return {
    init,
    room: room => tx('readonly', st => st.index('byRoom').getAll(IDBKeyRange.only(room))).then(r => r || []),
    all: () => tx('readonly', st => st.getAll()).then(r => r || []),
    get: (room, id) => tx('readonly', st => st.get([room, id])),
    put: m => tx('readwrite', st => st.put(m)),
    direct: (me,room) => tx('readonly', st => st.index('accountRoom').getAll([me,room]), 'direct').then(r => r || []),
    saveDirect: m => tx('readwrite', st => st.put(m), 'direct'),
    clearDirect: (me,room) => tx('readwrite', st => {
      const cursor = st.index('accountRoom').openCursor([me,room]);
      cursor.onsuccess = () => { const c = cursor.result; if (c) { c.delete(); c.continue(); } };
    }, 'direct'),
    cfgAll: () => tx('readonly', st => st.getAll(), 'config').then(r => r || []),
    cfgGet: room => tx('readonly', st => st.get(room), 'config'),
    cfgPut: c => tx('readwrite', st => st.put(c), 'config'),
    putMany: arr => tx('readwrite', st => { arr.forEach(m => st.put(m)); }),
    wipe: room => new Promise((res, rej) => {
      const t = db.transaction('messages','readwrite'); const st = t.objectStore('messages');
      const c = st.index('byRoom').openCursor(IDBKeyRange.only(room));
      c.onsuccess = () => { const cur = c.result; if (cur){ cur.delete(); cur.continue(); } };
      t.oncomplete = res; t.onerror = () => rej(t.error);
    })
  };
})();

/* image -> compressed jpeg data URL */
function compressImage(file, maxDim=1280, q=0.78){
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file); const im = new Image();
    im.onload = () => {
      let {width:w, height:h} = im; const k = Math.min(1, maxDim/Math.max(w,h)); w=Math.round(w*k); h=Math.round(h*k);
      const c = document.createElement('canvas'); c.width=w; c.height=h; const g=c.getContext('2d');
      g.fillStyle='#fff'; g.fillRect(0,0,w,h); g.drawImage(im,0,0,w,h);
      URL.revokeObjectURL(url);
      let out = c.toDataURL('image/jpeg', q);
      if (out.length > 600000) out = c.toDataURL('image/jpeg', 0.5);
      out.length > 690000 ? rej(new Error('Image too large')) : res(out);
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Not an image')); };
    im.src = url;
  });
}

/* ---------- identity (ECDSA P-256 account key; uid = fingerprint of public key) ---------- */
let ID = null; // {pk, uid, priv, jwk}
const ECA = {name:'ECDSA', namedCurve:'P-256'}, ECS = {name:'ECDSA', hash:'SHA-256'};
const keyCache = new Map();
const importPub = pk => { if (!keyCache.has(pk)) keyCache.set(pk, crypto.subtle.importKey('raw', unb64(pk), ECA, false, ['verify'])); return keyCache.get(pk); };
const uidOf = async pk => hex(await crypto.subtle.digest('SHA-256', unb64(pk))).slice(0, 16);
const signStr = async str => b64(new Uint8Array(await crypto.subtle.sign(ECS, ID.priv, enc.encode(str))));
async function verifyStr(pk, sig, str){
  try { if (typeof pk !== 'string' || typeof sig !== 'string' || pk.length > 120 || sig.length > 130) return false;
    return await crypto.subtle.verify(ECS, await importPub(pk), unb64(sig), enc.encode(str)); } catch { return false; }
}
async function genIdentity(){
  const kp = await crypto.subtle.generateKey(ECA, true, ['sign', 'verify']);
  return {pk: b64(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))), jwk: await crypto.subtle.exportKey('jwk', kp.privateKey)};
}
async function activate(rec){
  const priv = await crypto.subtle.importKey('jwk', rec.jwk, ECA, false, ['sign']);
  ID = {pk: rec.pk, uid: await uidOf(rec.pk), priv, jwk: rec.jwk};
}
async function pwKey(pass, salt){
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2', salt, iterations:200000, hash:'SHA-256'}, base, {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
}
async function lockIdent(rec, pass){
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM', iv}, await pwKey(pass, salt), enc.encode(JSON.stringify(rec.jwk))));
  return {pk: rec.pk, lock: {salt: b64(salt), iv: b64(iv), c: b64(c)}};
}
async function unlockIdent(stored, pass){
  try {
    const pt = await crypto.subtle.decrypt({name:'AES-GCM', iv: unb64(stored.lock.iv)}, await pwKey(pass, unb64(stored.lock.salt)), unb64(stored.lock.c));
    return {pk: stored.pk, jwk: JSON.parse(dec.decode(pt))};
  } catch { return null; }
}

/* load Trystero from a CDN, falling back to others (some networks block esm.sh) */
function withTimeout(p, ms){ return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]); }
async function loadStrategy(k){
  const urls = [`https://esm.sh/trystero@0.21.5/${k}`, `https://cdn.jsdelivr.net/npm/trystero@0.21.5/${k}/+esm`, `https://esm.run/trystero@0.21.5/${k}`];
  let last;
  for (const u of urls) { try { return await withTimeout(import(u), 15000); } catch(e){ last = e; console.warn('CDN failed', u, e); } }
  throw last;
}

/* ---------- state ---------- */
const S = {
  get uid(){ return ID ? ID.uid : null; },
  name: LS.get('dixer.name', ''),
  bio: '', people: new Map(),
  ch: 'general', unread: new Map(), replyTo: null,
  roomName: null, dbKey: null, key: null, strat: 'auto', hasPass: false,
  r: null, send: null, sendHello: null, sendSync: null, sendTyping: null, sendCfg: null,
  typers: {}, lastTyping: 0,
  peers: new Map(),   // "kind:peerId" -> {uid, pk, name}
  msgs: new Map(),    // id -> record
  cfg: null,          // owner-signed room config
  commons: false,     // built-in ownerless public room
  muted: new Set(LS.get('dixer.mute', [])),
  claims: new Map()   // lowercase name -> {uid, ts}  (first claimant keeps the bare name)
};
const peerCount = () => new Set([...S.peers.values()].map(p => p.uid)).size;
const channels = () => S.cfg ? S.cfg.channels : DEFAULT_CHANNELS;
const ownerUid = () => S.cfg ? S.cfg.ownerUid : null;
const isOwner = () => !!S.cfg && !!ID && S.cfg.ownerUid === ID.uid;
const isBanned = uid => !!S.cfg && S.cfg.banned.includes(uid);
const onlineUids = () => new Set([ID.uid, ...[...S.peers.values()].map(p => p.uid)]);

/* ---------- account ---------- */
const identLocked = () => !!(LS.get('dixer.ident', null) || {}).lock;
async function loadIdentity(){
  let st = LS.get('dixer.ident', null);
  if (!st) { st = await genIdentity(); LS.set('dixer.ident', st); }
  if (st.lock) return 'locked';
  await activate(st); return 'ok';
}
async function tryUnlock(pass){
  const rec = await unlockIdent(LS.get('dixer.ident', null), pass);
  if (!rec) return false; await activate(rec); return true;
}
async function setAccountPass(pass){
  const rec = {pk: ID.pk, jwk: ID.jwk};
  LS.set('dixer.ident', pass ? await lockIdent(rec, pass) : rec);
}
function resetIdentity(){ localStorage.removeItem('dixer.ident'); }

/* ---------- display names (first claimant of a name keeps it; others get #xxxx) ---------- */
function noteName(uid, name, ts){
  const k = name.toLowerCase(), c = S.claims.get(k);
  if (!c || ts < c.ts) S.claims.set(k, {uid, ts});
}
function dn(uid, name){
  if (uid === ownerUid()) return name;
  const c = S.claims.get(name.toLowerCase());
  return c && c.uid !== uid ? `${name}#${uid.slice(0, 4)}` : name;
}

/* ---------- signed room config (owner = whoever holds the key that created the room) ---------- */
const PERMISSIONS = {
  send:'Send messages', attach:'Attach images', react:'Add reactions', poll:'Create polls',
  remove:'Delete messages', ban:'Ban members'
};
const EVERYONE = {id:'everyone',name:'@everyone',color:'#999baa',hoist:false,members:[],permissions:['send','attach','react','poll']};
const roomRoles = () => S.cfg?.roles || [EVERYONE];
const assignedRoles = uid => roomRoles().filter(r => r.id !== 'everyone' && r.members.includes(uid));
const rank = uid => uid === ownerUid() ? -1 : roomRoles().findIndex(r => r.id === 'everyone' || r.members.includes(uid));
function allowed(uid,permission){
  if (!uid || isBanned(uid)) return false;
  return uid === ownerUid() || roomRoles().some(r =>
    (r.id === 'everyone' || r.members.includes(uid)) && r.permissions.includes(permission));
}
function canModerate(uid,target,permission){
  return !!target && uid !== target && allowed(uid,permission) && rank(uid) < rank(target);
}
function postingError(uid,m){
  if (m.reaction) return allowed(uid,'react') ? '' : 'Your roles do not allow reactions.';
  if (!allowed(uid,'send')) return 'Your roles do not allow posting in this room.';
  if (m.img && !allowed(uid,'attach')) return 'Your roles do not allow image attachments.';
  if (/^\/poll(?:\s|$)/i.test(m.text || '') && !allowed(uid,'poll')) return 'Your roles do not allow polls.';
  return '';
}
function validRoles(roles){
  if (!Array.isArray(roles) || roles.length < 1 || roles.length > 51 || roles.at(-1)?.id !== 'everyone') return false;
  const base = roles.at(-1);
  if (base.name !== EVERYONE.name || base.hoist || base.members?.length !== 0) return false;
  if (roles.some(r=>!r) || new Set(roles.map(r => r.id)).size !== roles.length) return false;
  return roles.every(r => typeof r.id === 'string' && /^(everyone|r[0-9a-f]{12})$/.test(r.id) &&
    typeof r.name === 'string' && r.name.trim() && r.name.length <= 32 &&
    typeof r.color === 'string' && /^#[a-f0-9]{6}$/i.test(r.color) && typeof r.hoist === 'boolean' &&
    Array.isArray(r.members) && r.members.length <= 500 && new Set(r.members).size === r.members.length &&
    r.members.every(uid => typeof uid === 'string' && /^[0-9a-f]{16}$/.test(uid)) &&
    Array.isArray(r.permissions) && r.permissions.length <= Object.keys(PERMISSIONS).length && new Set(r.permissions).size === r.permissions.length &&
    r.permissions.every(p => typeof p === 'string' && Object.hasOwn(PERMISSIONS,p) &&
      (r.id !== 'everyone' || EVERYONE.permissions.includes(p))));
}
function cfgPayloadFor(room,c){
  const fields = ['c',room,c.v,c.created,c.owner,c.channels,c.bots,c.banned];
  if (c.roles !== undefined) fields.push(c.roles);
  return JSON.stringify(fields);
}
const cfgPayload = c => cfgPayloadFor(S.dbKey, c);
function validCfg(c){
  try {
    if (!c || typeof c.v !== 'number' || typeof c.created !== 'number' || typeof c.owner !== 'string' || c.owner.length > 120 || typeof c.sig !== 'string') return false;
    if (c.roles !== undefined && !validRoles(c.roles)) return false;
    if (!Array.isArray(c.channels) || c.channels.length < 1 || c.channels.length > 20) return false;
    if (!c.channels.every(x => x && CH_RE.test(x.id) && typeof x.name === 'string' && x.name.length <= 24 && typeof x.topic === 'string' && x.topic.length <= 120)) return false;
    if (new Set(c.channels.map(x => x.id)).size !== c.channels.length) return false;
    if (!Array.isArray(c.bots) || c.bots.length > 25) return false;
    if (!c.bots.every(b => b && /^[a-z0-9]{1,12}$/.test(b.id) && typeof b.name === 'string' && b.name.length <= 32 && ['dice','greeter','responder','automod','quiz','poll','welcome','utility'].includes(b.type) && typeof b.on === 'boolean'
      && (b.scope == null || (typeof b.scope === 'string' && CH_RE.test(b.scope)))
      && (b.msg == null || (typeof b.msg === 'string' && b.msg.length <= 500))
      && (b.color == null || (typeof b.color === 'string' && /^#[a-f0-9]{6}$/i.test(b.color)))
      && (b.prefix == null || (typeof b.prefix === 'string' && /^[!\/?~$%^&*]{1,3}$/.test(b.prefix)))
      && (b.cooldown == null || (typeof b.cooldown === 'number' && b.cooldown >= 0 && b.cooldown <= 3600))
      && (b.rules == null || (Array.isArray(b.rules) && b.rules.length <= 50 && b.rules.every(r => r && typeof r.t === 'string' && r.t.length <= 100 && typeof r.r === 'string' && r.r.length <= 500)))
      && (b.words == null || (Array.isArray(b.words) && b.words.length <= 100 && b.words.every(w => typeof w === 'string' && w.length <= 40)))
      && (b.questions == null || (Array.isArray(b.questions) && b.questions.length <= 100 && b.questions.every(q => q && typeof q.q === 'string' && q.q.length <= 200 && Array.isArray(q.a) && q.a.length >= 2 && q.a.length <= 6 && q.a.every(a => typeof a === 'string' && a.length <= 80) && typeof q.c === 'number' && q.c >= 0 && q.c < q.a.length))))) return false;
    if (!Array.isArray(c.banned) || c.banned.length > 200 || !c.banned.every(u => typeof u === 'string' && /^[0-9a-f]{16}$/.test(u))) return false;
    return true;
  } catch { return false; }
}
// Same owner: higher version wins. Different owner: the older room claim wins.
function cfgBeats(c, cur){ return !cur || (cur.owner === c.owner ? c.v > cur.v : c.created < cur.created); }
async function acceptCfg(c){
  if (S.commons) return false;
  if (!validCfg(c) || !cfgBeats(c, S.cfg)) return false;
  const room = S.dbKey;
  if (!(await verifyStr(c.owner, c.sig, cfgPayload(c)))) return false;
  c.ownerUid = await uidOf(c.owner);
  if (room !== S.dbKey || S.commons || !cfgBeats(c,S.cfg)) return false;
  S.cfg = c; await DB.cfgPut({room: S.dbKey, cfg: c});
  if (!channels().some(x => x.id === S.ch)) S.ch = channels()[0].id;
  return true;
}
async function updateCfg(mut){
  if (!isOwner()) return false;
  const c = {v: Math.max(Date.now(), S.cfg.v + 1), created: S.cfg.created, owner: ID.pk,
    channels: structuredClone(S.cfg.channels), bots: structuredClone(S.cfg.bots), banned: [...S.cfg.banned]};
  if (S.cfg.roles) c.roles = structuredClone(S.cfg.roles);
  mut(c); c.sig = await signStr(cfgPayload(c));
  if (!(await acceptCfg(c))) return false;
  await broadcast('cfg', c); return true;
}
async function claimRoom(){
  if (S.commons) return;
  const now = Date.now();
  const c = {v: now, created: now, owner: ID.pk, channels: structuredClone(DEFAULT_CHANNELS), bots: [], banned: []};
  c.sig = await signStr(cfgPayload(c));
  if (await acceptCfg(c)) await broadcast('cfg', c);
}

/* ---------- messages ---------- */
const EMOJIS = '😀 😂 🤣 😊 😍 😘 😎 🤔 😅 😭 😡 🥳 😴 🤯 🙄 😬 👍 👎 👏 🙌 🙏 💪 👀 🔥 ✨ 💯 ❤️ 💔 🎉 🎮 🍕 🍔 ☕ 🍺 🐶 🐱 🦊 🐸 🌈 ⭐ 💀 👻 🤖 👽 🚀 💡 📌 ✅ ❌ ⚡ 🎵 📷 🧠 🫡 🥲 😤 🤝 🫶 😇 🤡 💩 🎯'.split(' ');
/* The last signed toggle per author, target and emoji wins. Input is in
   timestamp/id order, including when older history arrives after live chat. */
function reactionIndex(list){
  const targets = new Map();
  for (const m of list) {
    if (!m.reaction || m.del) continue;
    if (!targets.has(m.replyTo)) targets.set(m.replyTo,new Map());
    const group = targets.get(m.replyTo);
    if (!group.has(m.reaction)) group.set(m.reaction,new Map());
    const people = group.get(m.reaction);
    if (m.on) people.set(m.uid,m.name);
    else people.delete(m.uid);
  }
  return targets;
}
const MSG_ID = /^[0-9a-f]{12}-[0-9a-z]{6,24}$/;
function msgPayload(room, m){
  const fields = ['m', room, m.id, m.ch, m.ts, m.name, m.text || '', m.img || '', m.bot || ''];
  // Preserve existing signatures for ordinary messages. Bind replies to the exact target.
  if (m.replyTo) fields.push(m.replyTo);
  if (m.reaction) fields.push(['reaction', m.reaction, m.on]);
  return JSON.stringify(fields);
}
const delPayload = (room, id, ts) => JSON.stringify(['d', room, id, ts]);

function validMsg(m){
  if (!m || typeof m !== 'object') return false;
  if (typeof m.id !== 'string' || !MSG_ID.test(m.id) || typeof m.ch !== 'string' || !CH_RE.test(m.ch)) return false;
  if (typeof m.uid !== 'string' || !/^[0-9a-f]{16}$/.test(m.uid) || !m.id.startsWith(m.uid.slice(0, 12) + '-')) return false;
  if (typeof m.name !== 'string' || m.name.length > 24 || typeof m.ts !== 'number' || !isFinite(m.ts)) return false;
  if (m.bot != null && !(typeof m.bot === 'string' && /^[a-z0-9]{1,12}$/.test(m.bot))) return false;
  if (m.del) return typeof m.delTs === 'number' && typeof m.delPk === 'string' && typeof m.delSig === 'string';
  if (m.replyTo != null && (typeof m.replyTo !== 'string' || !MSG_ID.test(m.replyTo) || m.replyTo === m.id)) return false;
  if (m.reaction != null && (!m.replyTo || m.bot || m.img || m.text || !EMOJIS.includes(m.reaction) || typeof m.on !== 'boolean')) return false;
  if (typeof m.pk !== 'string' || typeof m.sig !== 'string') return false;
  if (m.text != null && (typeof m.text !== 'string' || m.text.length > 4000)) return false;
  if (m.img != null && !(typeof m.img === 'string' && m.img.startsWith('data:image/') && m.img.length < 700000)) return false;
  return true;
}
async function checkMsg(room, m, owner){
  if (m.del) {
    const du = await uidOf(m.delPk);
    if (!(m.id.startsWith(du.slice(0, 12) + '-') || du === owner)) return false;   // only the author or the owner may delete
    return verifyStr(m.delPk, m.delSig, delPayload(room, m.id, m.delTs));
  }
  if (await uidOf(m.pk) !== m.uid) return false;
  return verifyStr(m.pk, m.sig, msgPayload(room, m));
}
const toRec = (room, m, old) => m.del
  ? {room, id: m.id, ch: old?.ch || m.ch, uid: old?.uid || m.uid, pk: old?.pk || null, name: old?.name || m.name, ts: old?.ts ?? m.ts, text: '', img: null, bot: old?.bot || m.bot || null, sig: old?.sig || null, del: true, delTs: m.delTs, delPk: m.delPk, delSig: m.delSig}
  : {room, id: m.id, ch: m.ch, uid: m.uid, pk: m.pk, name: m.name, ts: m.ts, text: m.text || '', img: m.img || null, bot: m.bot || null, replyTo: m.replyTo || null, reaction:m.reaction, on:m.reaction ? m.on : undefined, sig: m.sig, del: false, delTs: null, delPk: null, delSig: null};
const wire = r => r.del
  ? {id: r.id, ch: r.ch, uid: r.uid, name: r.name, ts: r.ts, bot: r.bot, del: true, delTs: r.delTs, delPk: r.delPk, delSig: r.delSig}
  : {id: r.id, ch: r.ch, uid: r.uid, pk: r.pk, name: r.name, ts: r.ts, text: r.text, img: r.img, bot: r.bot, replyTo: r.replyTo, reaction:r.reaction, on:r.on, sig: r.sig};

function updateUnread(m){
  if (m.del) return S.unread.get(m.ch)?.delete(m.id);
  if (m.reaction || m.ch === S.ch || m.uid === S.uid || !channels().some(c => c.id === m.ch)) return false;
  if (!S.unread.has(m.ch)) S.unread.set(m.ch,new Set());
  S.unread.get(m.ch).add(m.id);
  return true;
}

// Returns the new record, or false if rejected / nothing new. A tombstone always beats the live message.
async function ingest(m, history=false){
  if (!validMsg(m)) return false;
  const old = S.msgs.get(m.id);
  if (old && (old.del || !m.del)) return false;
  if (!m.del && isBanned(m.uid)) return false;
  if (!m.del && S.cfg?.roles && (!history || m.ts >= S.cfg.v) && postingError(m.uid,m)) return false;
  const room = S.dbKey;
  if (!(await checkMsg(room, m, ownerUid())) || S.dbKey !== room) return false;
  if (S.msgs.get(m.id)?.del) return false;
  const rec = toRec(S.dbKey, m, old);
  S.msgs.set(rec.id, rec); await DB.put(rec);
  if (!rec.del && !(rec.bot && rec.uid === ownerUid())) noteName(rec.uid, rec.name, rec.ts);
  return rec;
}

async function broadcast(type, payload, to){
  if (!S.r) return;
  const pkt = await seal(S.key, payload);
  const fn = {msg: S.send, hello: S.sendHello, typing: S.sendTyping, cfg: S.sendCfg}[type] || S.sendSync;
  try { await fn(pkt, to); } catch(e){ console.warn('send failed', e); }
}

async function makeMsg(ch, text, img, bot, replyTo, reaction, on){
  const m = {id: ID.uid.slice(0, 12) + '-' + Date.now().toString(36) + rid(3), ch, uid: ID.uid, pk: ID.pk,
    name: bot ? bot.name : S.name, ts: Date.now(), text: text || '', img: img || null, bot: bot ? bot.id : null};
  if (replyTo) m.replyTo = replyTo;
  if (reaction) Object.assign(m, {reaction, on});
  m.sig = await signStr(msgPayload(S.dbKey, m));
  return m;
}
async function sendMessage(text, img, {asBot, ch=S.ch, replyTo, stick=true}={}){
  text = (text || '').trim();
  if (!text && !img) return;
  if (!S.roomName) return toast('Join a room first');
  const problem = postingError(S.uid,{text,img});
  if (problem) return toast(problem);
  const rec = await ingest(await makeMsg(ch, text, img, asBot, replyTo));
  if (!rec) return;
  renderMsgs(stick); await broadcast('msg', wire(rec));
  if (!asBot) botHook(rec);
}
async function postBot(bot, ch, text, replyTo){ if (isOwner()) await sendMessage(text, null, {asBot:bot, ch, replyTo, stick:isNearBottom()}); }

const canDelete = m => !!m && !m.del && (m.uid === ID.uid || canModerate(S.uid,m.uid,'remove'));
async function deleteMessage(id){
  const m = S.msgs.get(id); if (!canDelete(m)) return;
  if (m.uid !== S.uid && !isOwner()) return requestModeration('remove',id);
  const delTs = Date.now();
  const rec = await ingest({...wire(m), del: true, delTs, delPk: ID.pk, delSig: await signStr(delPayload(S.dbKey, id, delTs))});
  if (rec) {
    if (updateUnread(rec)) renderChannels();
    renderMsgs(); await broadcast('msg', wire(rec));
  }
}

function historyPacket(){
  const all = [...S.msgs.values()].sort((a, b) => b.ts - a.ts || (a.id > b.id ? -1 : 1));
  const reactions = new Set();
  const out = []; let bytes = 0; const BUDGET = S.commons ? 400_000 : 3_000_000; const CAP = S.commons ? 100 : 400; const perCh = {};
  for (const m of all){
    if (!m.del){
      if (m.reaction) {
        const key = [m.ch,m.replyTo,m.uid,m.reaction].join(':');
        if (reactions.has(key) || reactions.size >= 600) continue;
        reactions.add(key);
      } else {
        perCh[m.ch] = (perCh[m.ch] || 0) + 1;
        if (perCh[m.ch] > CAP || (S.commons && m.img)) continue;
      }
      const sz = (m.text?.length || 0) + (m.img?.length || 0) + (m.replyTo?.length || 0) + 310;
      if (bytes + sz > BUDGET) continue; bytes += sz;
    }
    out.push(wire(m));
  }
  return {msgs: out};
}

/* ---------- presence ---------- */
async function presence(){
  const ts = Date.now();
  const dm = dmOffer();
  const {uid,pk} = ID;
  const {name,bio,dbKey} = S;
  const sig = await signStr(JSON.stringify(['h',dbKey,name,ts]));
  const bioSig = await signStr(JSON.stringify(['bio',dbKey,uid,name,ts,bio]));
  return {uid,pk,name,ts,dm,sig,bio,bioSig};
}
async function checkHello(p){
  return !!p && typeof p.uid === 'string' && typeof p.pk === 'string' && typeof p.name === 'string' && p.name.length <= 24 && Number.isSafeInteger(p.ts)
    && await verifyStr(p.pk, p.sig, JSON.stringify(['h', S.dbKey, p.name, p.ts])) && await uidOf(p.pk) === p.uid
    && (p.bio === undefined || (typeof p.bio === 'string' && p.bio.length <= 240 &&
      await verifyStr(p.pk,p.bioSig,JSON.stringify(['bio',S.dbKey,p.uid,p.name,p.ts,p.bio]))));
}

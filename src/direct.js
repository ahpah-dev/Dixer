/* One ephemeral ECDH key pair per room visit. Bind each public key to the
   existing account signature before enabling the peer's direct route. */
const DM_EC = {name:'ECDH',namedCurve:'P-256'};
let direct = null;

async function startDirect(){
  const room = S.dbKey, me = S.uid;
  const identity = await crypto.subtle.generateKey(DM_EC, false, ['deriveBits']);
  const pub = b64(new Uint8Array(await crypto.subtle.exportKey('raw',identity.publicKey)));
  const proof = await signStr(JSON.stringify(['dm1',room,me,pub]));
  const records = await DB.direct(me,room);
  if (room !== S.dbKey) return;
  direct = {room,me,identity,offer:{pub,proof},selected:null,threads:new Map(),drafts:new Map()};
  for (const m of records) dmThread(m.peer).set(m.id,m);
  renderInbox();
}
function dmOffer(){ return direct?.offer; }
function dmThread(uid){
  if (!direct.threads.has(uid)) direct.threads.set(uid,new Map());
  return direct.threads.get(uid);
}

async function peerKey(session,p){
  try {
    if (!session || !p.dm || typeof p.dm.pub !== 'string' || p.dm.pub.length > 100 || p.uid === session.me) return null;
    const {pub,proof} = p.dm;
    if (!(await verifyStr(p.pk,proof,JSON.stringify(['dm1',session.room,p.uid,pub])))) return null;
    const key = await crypto.subtle.importKey('raw',unb64(pub),DM_EC,false,[]);
    const bits = await crypto.subtle.deriveBits({name:'ECDH',public:key},session.identity.privateKey,256);
    const secret = await crypto.subtle.importKey('raw',bits,'HKDF',false,['deriveKey']);
    const info = enc.encode('dixer-dm-v1:'+ [session.me,p.uid].sort().join(':'));
    return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:enc.encode(session.room),info},
      secret,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  } catch { return null; }
}

function dmRoutes(uid){
  if (S.muted.has(uid) || isBanned(uid)) return [];
  return [...S.peers.values()].filter(p => p.uid === uid && p.directKey && p.sendDirect);
}
function storeDirect(m){
  dmThread(m.peer).set(m.id,m);
  DB.saveDirect(m).catch(() => toast('Unable to save direct messages on this device.'));
}
async function sendDirect(uid,content){
  const session = direct, paths = dmRoutes(uid);
  if (!session || !paths.length) { toast('You both need to be online to send a DM.'); return false; }
  const m = {...content,id:rid(16),uid:S.uid,name:S.name,ts:Date.now(),to:uid};
  const packets = await Promise.all(paths.map(p => seal(p.directKey,m)));
  if (session !== direct || !paths.some(p => dmRoutes(uid).includes(p))) return false;
  storeDirect({...m,room:session.room,me:S.uid,peer:uid,peerName:paths[0].name,delivered:false});
  renderInbox(true);
  const sent = await Promise.allSettled(paths.map(async (p,i) => {
    if (!dmRoutes(uid).includes(p)) throw Error('Peer disconnected');
    await p.sendDirect(packets[i]);
  }));
  if (sent.every(r => r.status === 'rejected')) { toast('DM could not be delivered.'); return false; }
  return true;
}

async function receiveDirect(packet,route){
  const session = direct, p = S.peers.get(route);
  if (!session || !p?.directKey || !dmRoutes(p.uid).includes(p)) return;
  const m = await open(p.directKey,packet);
  if (session !== direct || !m || m.uid !== p.uid || m.to !== session.me || !dmRoutes(p.uid).includes(p)) return;
  if (m.moderate) return handleModeration(p.uid,m);
  const thread = dmThread(p.uid);
  if (m.ack) {
    const prev = thread.get(m.ack);
    if (prev?.uid === session.me && !prev.delivered) { storeDirect({...prev,delivered:true}); renderInbox(); }
    return;
  }
  if (typeof m.id !== 'string' || !/^[0-9a-f]{32}$/.test(m.id) || !Number.isSafeInteger(m.ts)) return;
  if (m.reaction != null) {
    if (!EMOJIS.includes(m.reaction) || typeof m.on !== 'boolean' || typeof m.replyTo !== 'string' ||
        !/^[0-9a-f]{32}$/.test(m.replyTo) || m.text || m.img) return;
  } else if (typeof m.text !== 'string' || m.text.length > 4000 || (!m.text.trim() && !m.img) ||
      (m.img != null && (typeof m.img !== 'string' || m.img.length > 700000 || !m.img.startsWith('data:image/jpeg;base64,')))) return;
  if (!thread.has(m.id)) {
    storeDirect({room:session.room,me:session.me,peer:p.uid,peerName:p.name,uid:p.uid,name:p.name,id:m.id,
      text:m.text || '',img:m.img || null,ts:m.ts,read:inboxOpen() && session.selected === p.uid,
      reaction:m.reaction,replyTo:m.reaction ? m.replyTo : null,on:m.on});
    renderInbox(true);
  }
  const ack = await seal(p.directKey,{uid:session.me,to:p.uid,ack:m.id});
  if (direct === session) await p.sendDirect(ack);
}

// Delegated actions go straight to the owner. Only the owner can sign a
// deletion for another author or change the room's ban list.
async function requestModeration(moderate,target){
  const owner = dmRoutes(ownerUid())[0];
  if (!owner) return toast('The room owner must be connected to process this action.');
  const request = {uid:S.uid,to:owner.uid,moderate,target,version:S.cfg.v};
  try { await owner.sendDirect(await seal(owner.directKey,request)); }
  catch { toast('Could not reach the room owner.'); }
}
async function handleModeration(uid,{moderate,target,version}){
  if (!isOwner() || version !== S.cfg.v || typeof target !== 'string') return;
  if (moderate === 'remove') {
    const m = S.msgs.get(target);
    if (m && !m.del && canModerate(uid,m.uid,'remove')) await deleteMessage(m.id);
  } else if (moderate === 'ban' && /^[0-9a-f]{16}$/.test(target) && !isBanned(target) && canModerate(uid,target,'ban')) {
    if (await updateCfg(c => c.banned.push(target))) renderAll();
  }
}

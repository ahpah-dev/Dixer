/* ---------- network ---------- */
const RELAYS = ['wss://nos.lol','wss://relay.damus.io','wss://relay.primal.net','wss://relay.snort.social','wss://nostr.mom','wss://offchain.pub','wss://nostr.oxtr.dev','wss://relay.nostrplebs.com','wss://relay.orangepill.dev','wss://nostr.wine'];
const TRACKERS = ['wss://tracker.openwebtorrent.com','wss://tracker.webtorrent.dev'];
const RTC = {iceServers: [{urls: ['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302','stun:stun.cloudflare.com:3478','stun:global.stun.twilio.com:3478']}]};

async function connect({name, room, pass, strat, create}){
  await leaveRoom(true);
  S.last = {name, room, pass, strat, create};
  S.name = name; LS.set('dixer.name', name);
  S.commons = room === COMMONS.room && !pass;
  if (S.commons) create = false;
  S.roomName = room; S.strat = strat; S.hasPass = !!pass;
  S.key = await deriveKey(room, pass);
  const topic = await sha256hex('dixer-topic:' + room + ':' + (pass || ''));
  S.dbKey = topic.slice(0, 20);
  loadProfiles();
  const rooms = LS.get('dixer.rooms', {}); rooms[S.dbKey] = room; LS.set('dixer.rooms', rooms);
  LS.set('dixer.last', {room, strat, hasPass: !!pass});

  const rc = S.commons ? null : await DB.cfgGet(S.dbKey); S.cfg = rc ? rc.cfg : null;
  if (S.commons) S.cfg = {v: 0, created: 0, owner: null, ownerUid: null, channels: COMMONS.channels, bots: [], banned: [], static: true};
  S.msgs = new Map((await DB.room(S.dbKey)).filter(m => m.sig || m.delSig).map(m => [m.id, m]));
  await startDirect();
  S.claims = new Map();
  for (const m of [...S.msgs.values()].sort((a, b) => a.ts - b.ts)) if (!m.del && !(m.bot && m.uid === ownerUid())) noteName(m.uid, m.name, m.ts);
  S.unread.clear(); S.ch = channels()[0].id;
  renderAll();

  const kinds = strat === 'auto' ? ['nostr', 'torrent'] : [strat];
  const joined = [];
  await Promise.all(kinds.map(async k => {
    try {
      const mod = await loadStrategy(k);
      const cfg = k === 'nostr' ? {appId: APP_ID, relayUrls: RELAYS, relayRedundancy: 6, rtcConfig: RTC} : {appId: APP_ID, trackerUrls: TRACKERS, rtcConfig: RTC};
      const r = mod.joinRoom(cfg, topic);
      joined.push({k, r, a: {dm: r.makeAction('dm'), msg: r.makeAction('msg'), hello: r.makeAction('hello'), sync: r.makeAction('sync'), typing: r.makeAction('typing'), cfg: r.makeAction('cfg')}});
    } catch(e){ console.error(k, e); S.netErr = String(e && e.message || e).slice(0, 60); }
  }));
  if (!joined.length) { S.r = null; setNet(false, 'Connection failed — tap to retry'); toast('Could not start P2P (' + (S.netErr || 'unknown') + '). Check your connection and tap the status pill.'); return; }
  S.netErr = null;
  S.r = {leave: () => Promise.all(joined.map(j => j.r.leave()))};
  const fan = name => async (pkt, to) => {
    for (const j of joined) {
      if (to === undefined) j.a[name][0](pkt);
      else if (to.startsWith(j.k + ':')) j.a[name][0](pkt, to.slice(j.k.length + 1));
    }
  };
  S.send = fan('msg'); S.sendHello = fan('hello'); S.sendSync = fan('sync'); S.sendTyping = fan('typing'); S.sendCfg = fan('cfg'); S.typers = {};

  for (const j of joined) {
    const cid = id => j.k + ':' + id;
    const session = direct;
    j.a.dm[1]((packet,id) => {
      if (direct === session) receiveDirect(packet,cid(id)).catch(() => {});
    });
    j.r.onPeerJoin(async id => {
      if (session !== direct) return;
      setNet(true);
      const hello = await presence();
      if (session !== direct) return;
      await broadcast('hello',hello,cid(id));
      if (session !== direct) return;
      if (S.cfg) await broadcast('cfg', S.cfg, cid(id));
      if (session !== direct) return;
      await broadcast('sync', historyPacket(), cid(id));
    });
    j.r.onPeerLeave(id => {
      if (session !== direct) return;
      const p = S.peers.get(cid(id));
      S.peers.delete(cid(id));
      if (p && !onlineUids().has(p.uid)) rememberProfile(p);
      renderMembers(); renderInbox(); setNet(true);
    });
    j.a.typing[1](async pkt => {
      const p = await open(S.key, pkt);
      if (!p || typeof p.uid !== 'string' || typeof p.name !== 'string' || p.uid === S.uid) return;
      S.typers[p.uid] = {name: p.name.slice(0, 24), ch: p.ch, until: Date.now() + 4500}; renderTyping();
    });
    j.a.hello[1](async (pkt, id) => {
      const p = await open(S.key, pkt);
      if (!(await checkHello(p))) return;
      const directKey = await peerKey(session,p);
      if (session !== direct) return;
      const fresh = ![...S.peers.values()].some(x => x.uid === p.uid);
      S.peers.set(cid(id), {uid: p.uid, pk: p.pk, name: p.name, bio:p.bio, directKey, sendDirect: pkt => j.a.dm[0](pkt,id)});
      rememberProfile(p);
      renderInbox();
      noteName(p.uid, p.name, Date.now());
      renderMembers(); renderMsgs(); setNet(true);
      if (fresh) botPeerJoin(p);
    });
    j.a.cfg[1](async pkt => {
      const c = await open(S.key, pkt);
      if (session === direct && c && await acceptCfg(c)) renderAll(isNearBottom());
    });
    j.a.msg[1](async pkt => {
      const p = await open(S.key, pkt);
      const rec = p && await ingest(p);
      if (!rec) return;
      if (S.typers[rec.uid]) { delete S.typers[rec.uid]; renderTyping(); }
      if (updateUnread(rec)) renderChannels();
      if (rec.ch === S.ch) renderMsgs(isNearBottom());
      if (!rec.del && Date.now() - rec.ts < 60000) botHook(rec);
    });
    j.a.sync[1](async pkt => {
      const p = await open(S.key, pkt);
      if (!p || !Array.isArray(p.msgs)) return;
      let n = 0;
      for (const m of p.msgs.slice(0, 5000)) {
        if (session !== direct) return;
        const rec = await ingest(m,true);
        if (rec) { n++; updateUnread(rec); }
      }
      if (n) { renderChannels(); renderMsgs(isNearBottom()); }
    });
  }
  if (create) {
    if (!S.cfg) await claimRoom();
    else if (!isOwner()) toast('This room already has an owner — joined as a member.');
  }
  // Start directory announcements if this is a listed public room owned by us
  if (!S.hasPass && !S.commons && isOwner() && Discovery.isListed(S.roomName)) {
    Discovery.startAnnouncing(() => {
      if (!S.roomName || S.hasPass || S.commons || !isOwner()) return null;
      return {room: S.roomName, desc: Discovery.getDesc(S.roomName)};
    });
  }
  setNet(true); renderAll();
}

async function leaveRoom(silent){
  rememberOnline();
  Discovery.stopAnnouncing();
  S.people.clear(); S.bio = '';
  setReply(null);
  closeDirect();
  S.unread.clear();
  direct = null;
  if (S.r) { try { await S.r.leave(); } catch{} }
  S.r = S.send = S.sendHello = S.sendSync = S.sendTyping = S.sendCfg = null; S.typers = {};
  S.peers.clear(); S.msgs = new Map(); S.claims = new Map(); S.cfg = null; S.commons = false; S.roomName = null; S.dbKey = null; S.key = null;
  if (!silent) { LS.set('dixer.last', null); renderAll(); }
}

function renameSelf(n){
  S.name = n; LS.set('dixer.name', n);
  if (S.last) S.last.name = n;
  const session = direct;
  if (S.r) presence().then(p => { if (session === direct) broadcast('hello', p); });
  renderMembers(); renderChrome(); renderMsgs(isNearBottom());
}

function notifyTyping(){
  if (!S.r || Date.now() - S.lastTyping < 2500) return;
  S.lastTyping = Date.now(); broadcast('typing', {uid: S.uid, name: S.name, ch: S.ch});
}

/* ---------- backup (messages + room configs + your account key) ---------- */
async function exportAll(){
  const messages = await DB.all();
  const configs = await DB.cfgAll();
  const data = {app: 'dixer', version: 2, exported: new Date().toISOString(), rooms: LS.get('dixer.rooms', {}), configs, messages, ident: LS.get('dixer.ident', null)};
  const blob = new Blob([JSON.stringify(data)], {type: 'application/json'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `dixer-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return messages.length;
}

async function importAll(file){
  const data = JSON.parse(await file.text());
  if (!data || data.app !== 'dixer' || !Array.isArray(data.messages)) throw new Error('Not a Dixer backup');
  const rooms = LS.get('dixer.rooms', {});
  for (const [k, v] of Object.entries(data.rooms || {})) if (typeof k === 'string' && typeof v === 'string' && k.length <= 40) rooms[k] = v.slice(0, 48);
  LS.set('dixer.rooms', rooms);
  // configs first (verified), so owner deletions in the message list can be checked
  const have = new Map((await DB.cfgAll()).map(r => [r.room, r.cfg]));
  for (const r of data.configs || []) {
    const c = r && r.cfg; if (!r || typeof r.room !== 'string' || !validCfg(c)) continue;
    if (!cfgBeats(c, have.get(r.room)) || !(await verifyStr(c.owner, c.sig, cfgPayloadFor(r.room, c)))) continue;
    c.ownerUid = await uidOf(c.owner); have.set(r.room, c); await DB.cfgPut({room: r.room, cfg: c});
    if (r.room === S.dbKey) { S.cfg = c; }
  }
  let added = 0; const batch = [];
  for (const m of data.messages) {
    if (typeof m.room !== 'string' || m.room.length > 40 || !validMsg(m)) continue;
    const old = await DB.get(m.room, m.id);
    if (old && (old.del || !m.del)) continue;
    const owner = have.get(m.room)?.ownerUid;
    if (!(await checkMsg(m.room, m, owner))) continue;
    const rec = toRec(m.room, m, old); batch.push(rec); added++;
    if (m.room === S.dbKey) { S.msgs.set(rec.id, rec); if (rec.del) updateUnread(rec); else if (!(rec.bot && rec.uid === ownerUid())) noteName(rec.uid, rec.name, rec.ts); }
  }
  if (batch.length) await DB.putMany(batch);
  renderAll();
  if (S.r && added) broadcast('sync', historyPacket());
  return {added, ident: data.ident || null};
}

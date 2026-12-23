/* ---------- server discovery (public room directory) ----------
   All Dixer clients join a well-known discovery topic via Trystero.
   Owners of public (passwordless) rooms can opt-in to broadcast signed
   announcements. Other clients collect these to build a live directory.
   Announcements are NOT encrypted — the directory is public by design. */

const DISCOVERY_TOPIC = 'dixer-discovery-v1';
const DISCOVERY_TTL = 2 * 60 * 60 * 1000;       // listings expire after 2 hours
const ANNOUNCE_INTERVAL = 20 * 60 * 1000;        // re-broadcast every 20 minutes
const DISCOVERY_MAX_ROOMS = 200;                  // cap stored listings

const Discovery = {
  room: null,            // Trystero room handle for the discovery topic
  send: null,            // broadcast function
  rooms: new Map(),      // roomName -> {room, desc, name, peers, ts, uid}
  listening: false,
  announcing: false,
  announceTimer: null,
  onUpdate: null,        // callback when the directory changes

  async start() {
    if (this.listening) return;
    const kinds = ['nostr', 'torrent'];
    const joined = [];
    await Promise.all(kinds.map(async k => {
      try {
        const mod = await loadStrategy(k);
        const cfg = k === 'nostr'
          ? {appId: APP_ID, relayUrls: RELAYS, relayRedundancy: 6, rtcConfig: RTC}
          : {appId: APP_ID, trackerUrls: TRACKERS, rtcConfig: RTC};
        const r = mod.joinRoom(cfg, DISCOVERY_TOPIC);
        joined.push({k, r, a: r.makeAction('disc')});
      } catch(e) { console.warn('discovery', k, e); }
    }));
    if (!joined.length) return;

    this.room = {leave: () => Promise.all(joined.map(j => j.r.leave()))};
    this.send = async pkt => {
      for (const j of joined) { try { await j.a[0](pkt); } catch(e){} }
    };
    for (const j of joined) {
      j.a[1]((pkt, peerId) => this._onAnnounce(pkt, j.k + ':' + peerId));
    }
    this.listening = true;
  },

  async stop() {
    this.stopAnnouncing();
    if (this.room) { try { await this.room.leave(); } catch{} }
    this.room = null; this.send = null; this.listening = false;
  },

  _onAnnounce(a, peerId) {
    try {
      if (!a || typeof a !== 'object' || a.v !== 1) return;
      if (typeof a.room !== 'string' || !a.room || a.room.length > 48) return;
      if (a.room === COMMONS.room) return;               // Commons is already built-in
      if (typeof a.ts !== 'number' || Date.now() - a.ts > DISCOVERY_TTL) return;
      if (Date.now() - a.ts < -60000) return;             // reject future timestamps
      if (typeof a.owner !== 'string' || typeof a.sig !== 'string') return;
      if (typeof a.name !== 'string' || a.name.length > 24) return;

      const payload = JSON.stringify(['disc', a.room, a.desc || '', a.owner, a.ts]);
      verifyStr(a.owner, a.sig, payload).then(async ok => {
        if (!ok) return;
        const uid = await uidOf(a.owner);
        const existing = this.rooms.get(a.room);
        if (existing && existing.ts >= a.ts) return;
        this.rooms.set(a.room, {
          room: a.room,
          desc: (typeof a.desc === 'string' ? a.desc : '').slice(0, 120),
          name: a.name.slice(0, 24),
          uid,
          peers: Math.max(0, Math.min(9999, typeof a.peers === 'number' ? a.peers : 0)),
          ts: a.ts
        });
        // Evict oldest if over cap
        if (this.rooms.size > DISCOVERY_MAX_ROOMS) {
          const oldest = [...this.rooms.entries()].sort((x, y) => x[1].ts - y[1].ts)[0];
          if (oldest) this.rooms.delete(oldest[0]);
        }
        if (this.onUpdate) this.onUpdate();
      }).catch(() => {});
    } catch(e) { console.warn('discovery announce', e); }
  },

  /* Start broadcasting this room's listing. getInfo() returns
     {room, desc} or null to skip this round. */
  startAnnouncing(getInfo) {
    this.stopAnnouncing();
    this.announcing = true;
    const broadcast = async () => {
      if (!this.announcing || !this.send || !ID) return;
      let info;
      try { info = getInfo(); } catch { return; }
      if (!info || !info.room) return;
      const ts = Date.now();
      const payload = JSON.stringify(['disc', info.room, info.desc || '', ID.pk, ts]);
      try {
        const sig = await signStr(payload);
        await this.send({
          v: 1,
          room: info.room,
          desc: (info.desc || '').slice(0, 120),
          owner: ID.pk,
          name: (S.name || 'Unknown').slice(0, 24),
          peers: peerCount(),
          ts, sig
        });
      } catch(e) { console.warn('discovery broadcast', e); }
    };
    broadcast();
    this.announceTimer = setInterval(broadcast, ANNOUNCE_INTERVAL);
  },

  stopAnnouncing() {
    this.announcing = false;
    if (this.announceTimer) { clearInterval(this.announceTimer); this.announceTimer = null; }
  },

  /* Returns non-expired listings, newest first. */
  list() {
    const now = Date.now();
    for (const [k, v] of this.rooms) if (now - v.ts > DISCOVERY_TTL) this.rooms.delete(k);
    return [...this.rooms.values()].sort((a, b) => b.ts - a.ts);
  },

  /* Local preference: is this room opted into the directory? */
  isListed(room) {
    if (!room) return false;
    return !!LS.get('dixer.listed.' + room, false);
  },
  setListed(room, on) {
    if (!room) return;
    LS.set('dixer.listed.' + room, !!on);
  },
  getDesc(room) {
    return LS.get('dixer.desc.' + room, '') || '';
  },
  setDesc(room, desc) {
    if (!room) return;
    LS.set('dixer.desc.' + room, (desc || '').slice(0, 120));
  }
};

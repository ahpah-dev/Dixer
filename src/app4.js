/* ---------- bots (run in the owner's browser while the owner is online) ---------- */
const rnd = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
const BALL = ['It is certain.','Without a doubt.','Yes, definitely.','Most likely.','Signs point to yes.','Ask again later.','Cannot predict now.','Don\'t count on it.','My reply is no.','Very doubtful.'];
const seenBot = new Set();
const botCooldowns = new Map(); // botId -> last response timestamp

function fillT(t,rec){
  let memberCount = '0';
  try { memberCount = String(onlineUids().size); } catch {}
  const vars = {
    user: dn(rec.uid,rec.name),
    channel: channels().find(c => c.id === rec.ch)?.name || rec.ch,
    args: (rec.text || '').trim().replace(/^\S+\s*/, '').slice(0,500),
    time: new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}),
    date: new Date().toLocaleDateString([], {month:'long',day:'numeric',year:'numeric'}),
    members: memberCount,
    room: (typeof S !== 'undefined' && S.roomName) || 'this room'
  };
  return t.replace(/\{(user|channel|args|time|date|members|room)\}/g, (_,key) => vars[key]).slice(0,4000);
}

function botHook(rec){
  if (!isOwner() || rec.del || rec.bot || !rec.text || seenBot.has(rec.id)) return;
  seenBot.add(rec.id);
  for (const b of S.cfg.bots.filter(b => b.on)) { try { runBot(b, rec); } catch(e){ console.warn('bot', e); } }
}

function runBot(b, rec){
  if (b.scope && b.scope !== rec.ch) return;
  // Check cooldown
  if (b.cooldown && b.cooldown > 0) {
    const last = botCooldowns.get(b.id) || 0;
    if (Date.now() - last < b.cooldown * 1000) return;
  }
  const text = rec.text.trim(), low = text.toLowerCase(), say = t => {
    botCooldowns.set(b.id, Date.now());
    postBot(b, rec.ch, t, rec.id);
  };
  const prefix = b.prefix || '!';

  if (b.type === 'dice') {
    const [cmd, ...rest] = low.split(/\s+/), arg = text.split(/\s+/).slice(1).join(' ');
    if (cmd === prefix + 'roll') {
      const m = /^(\d{1,2})?d(\d{1,4})$/.exec(rest[0] || 'd6');
      if (!m) return say('Usage: ' + prefix + 'roll 2d6');
      const n = Math.min(+(m[1] || 1), 20), sides = Math.max(2, +m[2]);
      const rolls = Array.from({length: n}, () => rnd(sides) + 1);
      say(`🎲 ${dn(rec.uid, rec.name)} rolled ${n}d${sides}: [${rolls.join(', ')}] = ${rolls.reduce((a, c) => a + c, 0)}`);
    } else if (cmd === prefix + 'coin') say(`🪙 ${rnd(2) ? 'Heads' : 'Tails'}`);
    else if (cmd === prefix + '8ball') say(arg ? `🎱 ${BALL[rnd(BALL.length)]}` : 'Ask me a question: ' + prefix + '8ball will I win?');
    else if (cmd === prefix + 'choose') { const o = arg.split(/[|,]/).map(x => x.trim()).filter(Boolean); say(o.length > 1 ? `🤔 I choose: ${o[rnd(o.length)]}` : 'Usage: ' + prefix + 'choose pizza | tacos | sushi'); }
    else if (cmd === prefix + 'help') say('Commands: ' + prefix + 'roll 2d6 · ' + prefix + 'coin · ' + prefix + '8ball <question> · ' + prefix + 'choose a | b | c');
  } else if (b.type === 'responder') {
    const first = low.split(/\s+/)[0];
    const r = (b.rules || []).find(r => { const t = r.t.trim().toLowerCase(); return t && (/^[!\/]/.test(t) ? first === t : low.includes(t)); });
    if (r) say(fillT(r.r, rec));
  } else if (b.type === 'automod') {
    if (rec.uid === ID.uid) return;
    const hit = (b.words || []).find(w => w && low.includes(w.toLowerCase()));
    if (hit) deleteMessage(rec.id);
  } else if (b.type === 'quiz') {
    const [cmd, ...rest] = low.split(/\s+/);
    if (cmd === prefix + 'quiz' && b.questions?.length) {
      const q = b.questions[rnd(b.questions.length)];
      say(`❓ **Quiz:** ${q.q}\n${q.a.map((a,i) => `${i+1}. ${a}`).join('\n')}\nAnswer with ${prefix}answer <number>`);
    } else if (cmd === prefix + 'answer') {
      say(`Thanks for playing, ${dn(rec.uid, rec.name)}! The correct answer was highlighted.`);
    }
  } else if (b.type === 'poll') {
    const [cmd, ...rest] = low.split(/\s+/), arg = text.split(/\s+/).slice(1).join(' ');
    if (cmd === prefix + 'poll') {
      const parts = arg.split('|').map(x => x.trim()).filter(Boolean);
      if (parts.length < 3) return say('Usage: ' + prefix + 'poll Question | Option A | Option B');
      const question = parts[0], options = parts.slice(1, 7);
      say(`📊 **Poll: ${question}**\n${options.map((o,i) => `${i+1}. ${o}`).join('\n')}\nVote with ${prefix}vote <number>`);
    }
  } else if (b.type === 'utility') {
    const [cmd] = low.split(/\s+/);
    const r = (b.rules || []).find(r => r.t.trim().toLowerCase() === cmd);
    if (r) say(fillT(r.r, rec));
    else if (cmd === prefix + 'ping') say('🏓 Pong!');
  }
}

function botPeerJoin(p){
  if (!isOwner() || p.uid === ID.uid) return;
  const greeters = S.cfg.bots.filter(b => b.on && (b.type === 'greeter' || b.type === 'welcome')); if (!greeters.length) return;
  const key = 'dixer.greeted.' + S.dbKey, done = LS.get(key, []);
  if (done.includes(p.uid)) return;
  LS.set(key, [...done, p.uid].slice(-500));
  setTimeout(() => {
    if (key !== 'dixer.greeted.' + S.dbKey || !isOwner()) return;
    const ch = channels()[0].id;
    for (const b of greeters) postBot(b, ch, fillT(b.msg || 'Welcome {user}! 👋', {uid: p.uid, name: p.name, ch}));
  }, 2500);
}

/* ---------- room settings ---------- */
const slug = n => n.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
const BOT_PRESETS = {
  dice:      {name: 'DiceBot',  msg: null, color: '#6366f1'},
  greeter:   {name: 'Greeter',  msg: 'Welcome {user}! 👋 Say hi and check the channels on the left.', color: '#34d399'},
  responder: {name: 'HelperBot', rules: [{t: '!rules', r: 'Be kind. No spam. Have fun.'}], color: '#fbbf24'},
  automod:   {name: 'AutoMod',  words: [], color: '#f87171'},
  quiz:      {name: 'QuizMaster', questions: [
    {q: 'What is the capital of France?', a: ['London', 'Paris', 'Berlin', 'Madrid'], c: 1},
    {q: 'Which planet is known as the Red Planet?', a: ['Venus', 'Mars', 'Jupiter', 'Saturn'], c: 1},
    {q: 'How many continents are there?', a: ['5', '6', '7', '8'], c: 2}
  ], color: '#a78bfa'},
  poll:      {name: 'PollBot', rules: [{t: '!poll', r: 'Usage: !poll Question | Option A | Option B'}], color: '#60a5fa'},
  welcome:   {name: 'WelcomeBot', msg: '🎉 **{user}** just joined! Everyone say hello!', color: '#f472b6'},
  utility:   {name: 'UtilBot', rules: [
    {t: '!time', r: 'The current time is {time}.'},
    {t: '!members', r: 'There are {members} members online right now.'},
    {t: '!room', r: 'Welcome to #{channel}! Created by the room owner.'}
  ], color: '#2dd4bf'}
};
const BOT_INFO = {
  dice: '!roll 2d6 · !coin · !8ball · !choose a | b · !help',
  greeter: 'Greets people the first time they show up.',
  responder: 'Replies to commands (!word) or words you choose. Use {user} for the name.',
  automod: 'Deletes messages containing blocked words.',
  quiz: 'Ask trivia questions with !quiz. Players answer with !answer <number>.',
  poll: 'Create instant polls with !poll Question | Option A | Option B.',
  welcome: 'Posts a rich welcome message when someone joins.',
  utility: 'Helpful commands: !time, !members, !room, !ping.'
};

let roomTab = 'overview';
function openRoom(tab='overview'){
  roomTab = tab;
  renderRoom(); showModal('mRoom');
}
function showRoomTab(tab){
  roomTab = tab;
  $('#rmTabs').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.tab === tab)));
  $('#rmBody').querySelectorAll('[data-panel]').forEach(p => p.hidden = p.dataset.panel !== tab);
  $('#rmBody').scrollTop = 0;
}
$('#rmTabs').onclick = e => { if (e.target.dataset.tab) showRoomTab(e.target.dataset.tab); };
function nameOfUid(uid){
  if (uid === S.uid) return S.name;
  for (const p of S.peers.values()) if (p.uid === uid) return p.name;
  if (S.people.has(uid)) return S.people.get(uid).name;
  for (const m of S.msgs.values()) if (m.uid === uid && !m.bot) return m.name;
  return 'Unknown member';
}

function renderRoom(){
  const el = $('#rmBody'); const owner = isOwner();
  $('#rmTabs').innerHTML = '';
  $('#rmTitle').textContent = S.roomName || 'Room';
  if (!S.roomName) { $('#rmSub').textContent = 'Not connected.'; el.innerHTML = ''; return; }
  const ou = ownerUid();
  if (S.commons) { $('#rmTitle').textContent = COMMONS.title; $('#rmSub').textContent = 'Official public room'; el.innerHTML = `<div class="rm-row"><div class="nm">Public room · No password<small>No owner, no moderators · ${peerCount()} peer(s) connected</small></div></div><div class="rm-row"><div class="nm">Your account ID<small class="mono">${ID.uid}</small></div></div><div class="rm-sec"><span>Channels</span></div>` + channels().map(c => `<div class="rm-row"><div class="nm"># ${esc(c.name)}<small>${esc(c.topic)}</small></div></div>`).join('') + `<div class="hint">To moderate your own space, create a room with the + button.</div>`; return; }
  $('#rmSub').textContent = owner ? 'You own this room.' : ou ? `Owner: ${nameOfUid(ou)} (${ou.slice(0, 8)}…)` : 'This room has no owner yet.';
  let h = `<div class="rm-row"><div class="nm">${S.hasPass ? 'Encrypted (AES-GCM)' : 'Open room · No password'}<small>Signaling: ${esc(S.strat)} · ${peerCount()} peer(s) online</small></div></div>
    <div class="rm-row"><div class="nm">Your account ID<small class="mono">${ID.uid}</small></div></div>`;
  if (!S.cfg) h += `<div class="rm-card">Claim this room to manage roles, channels and bots. If someone else already owns it, the older claim wins.<div style="margin-top:8px"><button class="btn sm" data-act="claim">Claim ownership</button></div></div>`;
  if (!owner) {
    h += `<div class="rm-sec"><span>Channels</span></div>` + channels().map(c => `<div class="rm-row"><div class="nm"># ${esc(c.name)}<small>${esc(c.topic)}</small></div></div>`).join('');
    if (S.cfg && S.cfg.bots.length) h += `<div class="rm-sec"><span>Bots</span></div>` + S.cfg.bots.map(b => `<div class="rm-row"><div class="nm">${esc(b.name)} <span class="tag bot">BOT</span><small>${esc(BOT_INFO[b.type])} ${b.on ? '' : '(off)'}</small></div></div>`).join('') + `<div class="hint">Bots only respond while the owner is online.</div>`;
    el.innerHTML = h; return;
  }
  $('#rmTabs').innerHTML = ['Overview','Roles','Bots','Members'].map(t =>
    `<button data-tab="${t.toLowerCase()}">${t}</button>`).join('');
  h = '<section data-panel="overview">' + h;
  // Directory listing toggle (public rooms only, owner only)
  if (!S.hasPass && !S.commons) {
    const listed = Discovery.isListed(S.roomName);
    const desc = Discovery.getDesc(S.roomName);
    h += `<div class="rm-sec"><span>Directory listing</span></div>
      <div class="rm-card">
        <div style="display:flex;align-items:center;gap:10px">
          <div style="flex:1"><b style="color:var(--head);font-size:14px">List in public directory</b>
          <div class="hint" style="margin:2px 0 0">Let anyone discover this room from the join screen. Only works for rooms without a password.</div></div>
          <span class="switch ${listed ? 'on' : ''}" data-act="togdisc" role="switch" aria-checked="${listed}"></span>
        </div>
        <div id="discDescWrap" style="${listed ? '' : 'display:none'};margin-top:12px">
          <input data-discdesc placeholder="Short description (shown in directory)" maxlength="120" value="${esc(desc)}" style="width:100%">
        </div>
      </div>`;
  }
  h += `<div class="rm-sec"><span>Channels</span><button class="btn sm" data-act="addch">+ Add</button></div>`;
  h += S.cfg.channels.map(c => `<div class="rm-row"><span style="color:var(--mut)">#</span><input data-chname="${c.id}" value="${esc(c.name)}" maxlength="24" style="max-width:110px"><input data-chtopic="${c.id}" value="${esc(c.topic)}" maxlength="120" placeholder="Topic" style="flex:1;min-width:0"><button class="ibtn" data-act="delch" data-id="${c.id}" title="Delete channel">${ico('trash')}</button></div>`).join('');
  h += `<div class="hint">Deleting a channel hides it for everyone; its messages stay in people's backups.</div>`;
  h += `</section><section data-panel="roles">${rolePanel()}</section><section data-panel="bots">`;
  h += `<div class="rm-sec" id="botSettings"><span>Room bots</span><button class="btn sm" data-edit-bot="">Create bot</button></div>`;
  h += S.cfg.bots.map(b => {
    let body = `<div class="hint" style="margin:4px 0 0">${esc(BOT_INFO[b.type] || 'Custom bot')}</div>`;
    if (b.type === 'greeter' || b.type === 'welcome') body += `<textarea data-botmsg="${b.id}" maxlength="500" placeholder="Welcome message (use {user}, {channel}, {time})">${esc(b.msg || '')}</textarea>`;
    if (b.type === 'automod') body += `<textarea data-botwords="${b.id}" placeholder="Blocked words, comma separated">${esc((b.words || []).join(', '))}</textarea>`;
    if (['responder','utility','poll'].includes(b.type) && b.custom) body = `<div class="hint">${b.rules?.length || 0} triggers · ${b.scope ? '#'+esc(b.scope) : 'All channels'} · Prefix: ${esc(b.prefix || '!')}${b.cooldown ? ' · ' + b.cooldown + 's cooldown' : ''}</div><button class="btn sec sm" style="margin-top:8px" data-edit-bot="${b.id}">Edit triggers</button>`;
    else if (['responder','utility'].includes(b.type)) body += (b.rules || []).map((r, i) => `<div class="rm-row" style="margin-top:6px"><input data-rt="${b.id}:${i}" value="${esc(r.t)}" placeholder="!command or word" style="max-width:120px"><input data-rr="${b.id}:${i}" value="${esc(r.r)}" placeholder="Reply" maxlength="500" style="flex:1;min-width:0"><button class="ibtn" data-act="delrule" data-id="${b.id}" data-i="${i}">${ico('x')}</button></div>`).join('') + `<button class="btn sec sm" style="margin-top:6px" data-act="addrule" data-id="${b.id}">+ Rule</button>`;
    if (b.type === 'quiz' && b.questions) body += `<div class="hint">${b.questions.length} quiz questions configured</div>`;
    const colorStyle = b.color ? `style="background:${esc(b.color)}"` : '';
    return `<div class="rm-card"><div style="display:flex;align-items:center;gap:8px"><span style="width:32px;height:32px;border-radius:8px;display:grid;place-items:center;color:#fff;font-weight:700;font-size:14px;flex:none" ${colorStyle}>${esc((b.name||'?')[0].toUpperCase())}</span><input data-botname="${b.id}" value="${esc(b.name)}" maxlength="32" style="flex:1;min-width:0"><span class="switch ${b.on ? 'on' : ''}" data-act="togbot" data-id="${b.id}" role="switch" aria-checked="${b.on}"></span><button class="ibtn" data-act="delbot" data-id="${b.id}" title="Remove bot">${ico('trash')}</button></div>${body}</div>`;
  }).join('');
  h += `<div class="presets">` + Object.entries(BOT_PRESETS).map(([t,p]) => `<button data-act="addbot" data-type="${t}">${ico('plus')}<span><b>${p.name}</b><small>${BOT_INFO[t]}</small></span></button>`).join('') + `</div><div class="hint">Room bots run in your browser while you're online in this room.</div>`;
  h += `</section><section data-panel="members"><div class="rm-sec"><span>Members</span></div>`;
  h += knownMembers().filter(p => !isBanned(p.uid)).map(p =>
    `<button class="memberSetting" data-profile="${p.uid}">${avatarHtml(p.name,p.uid)}<span>${esc(dn(p.uid,p.name))}<small>${p.uid === ownerUid() ? 'Owner' : assignedRoles(p.uid).map(r=>esc(r.name)).join(' · ') || 'Member'}</small></span>${ico('chev')}</button>`).join('');
  h += S.cfg.banned.map(u => `<div class="rm-row"><div class="nm">Banned: ${esc(nameOfUid(u))}<small class="mono">${u}</small></div><button class="btn sec sm" data-act="unban" data-id="${u}">Unban</button></div>`).join('');
  h += `<div class="hint">You can also delete anyone's message with the trash icon on it. Banned accounts' messages are hidden and ignored.</div>`;
  el.innerHTML = h + '</section>';
  showRoomTab(roomTab);
}

const afterCfg = ok => { if (ok) { renderAll(); renderRoom(); } else toast('Could not save (only the room owner can edit)'); };
const botOf = (c, id) => c.bots.find(b => b.id === id);
$('#roomSetBtn').onclick = () => openRoom();
$('#chans').addEventListener('click', e => { if (e.target.closest('#addCh')) { e.stopPropagation(); addChannelPrompt(); } }, true);
async function addChannelPrompt(){
  const n = (prompt('New channel name') || '').trim(); if (!n) return;
  const id = slug(n); if (!id) return toast('Use letters or numbers');
  if (channels().some(c => c.id === id)) return toast('That channel exists');
  afterCfg(await updateCfg(c => { if (c.channels.length < 20) c.channels.push({id, name: n.slice(0, 24), topic: ''}); }));
}

$('#rmBody').addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const {act, id, type} = b.dataset, i = +b.dataset.i;
  if (act === 'claim') { await claimRoom(); return afterCfg(isOwner()); }
  if (act === 'togdisc') {
    const on = !Discovery.isListed(S.roomName);
    Discovery.setListed(S.roomName, on);
    if (on) {
      Discovery.startAnnouncing(() => {
        if (!S.roomName || S.hasPass || S.commons || !isOwner()) return null;
        return {room: S.roomName, desc: Discovery.getDesc(S.roomName)};
      });
      toast('Room listed in the public directory');
    } else {
      Discovery.stopAnnouncing();
      toast('Room removed from the public directory');
    }
    renderRoom();
    return;
  }
  if (act === 'addch') return addChannelPrompt();
  if (act === 'addbot' && S.cfg.bots.length >= 25) return toast('This room already has 25 bots.');
  if (act === 'delch') { if (S.cfg.channels.length < 2) return toast('Keep at least one channel'); if (!confirm('Delete this channel for everyone?')) return; return afterCfg(await updateCfg(c => { c.channels = c.channels.filter(x => x.id !== id); })); }
  if (act === 'addbot') return afterCfg(await updateCfg(c => {
    const p = BOT_PRESETS[type]; if (c.bots.length >= 25) return;
    const bot = {id: 'b' + rid(4), name: p.name, type, on: true};
    if (p.msg) bot.msg = p.msg;
    if (p.rules) bot.rules = structuredClone(p.rules);
    if (p.words) bot.words = [];
    if (p.questions) bot.questions = structuredClone(p.questions);
    if (p.color) bot.color = p.color;
    c.bots.push(bot); }));
  if (act === 'delbot') return afterCfg(await updateCfg(c => { c.bots = c.bots.filter(x => x.id !== id); }));
  if (act === 'togbot') return afterCfg(await updateCfg(c => { const x = botOf(c, id); if (x) x.on = !x.on; }));
  if (act === 'addrule') return afterCfg(await updateCfg(c => { const x = botOf(c, id); if (x && x.rules.length < 50) x.rules.push({t: '!new', r: 'Reply text'}); }));
  if (act === 'delrule') return afterCfg(await updateCfg(c => { const x = botOf(c, id); if (x) x.rules.splice(i, 1); }));
  if (act === 'ban') { if (!confirm('Ban this account from the room?')) return; return afterCfg(await updateCfg(c => { if (!c.banned.includes(id) && id !== ID.uid) c.banned.push(id); })); }
  if (act === 'unban') return afterCfg(await updateCfg(c => { c.banned = c.banned.filter(u => u !== id); }));
});
$('#rmBody').addEventListener('change', async e => {
  const t = e.target, d = t.dataset; if (!isOwner()) return;
  let ok;
  if (d.discdesc != null) {
    Discovery.setDesc(S.roomName, t.value.trim());
    // Re-broadcast immediately with the new description
    if (Discovery.isListed(S.roomName) && Discovery.announcing) {
      Discovery.startAnnouncing(() => {
        if (!S.roomName || S.hasPass || S.commons || !isOwner()) return null;
        return {room: S.roomName, desc: Discovery.getDesc(S.roomName)};
      });
    }
    return;
  }
  if (d.chname != null) ok = await updateCfg(c => { const x = c.channels.find(x => x.id === d.chname); if (x && t.value.trim()) x.name = t.value.trim().slice(0, 24); });
  else if (d.chtopic != null) ok = await updateCfg(c => { const x = c.channels.find(x => x.id === d.chtopic); if (x) x.topic = t.value.trim().slice(0, 120); });
  else if (d.botname != null) ok = await updateCfg(c => { const x = botOf(c, d.botname); if (x && t.value.trim()) x.name = t.value.trim().slice(0, 32); });
  else if (d.botmsg != null) ok = await updateCfg(c => { const x = botOf(c, d.botmsg); if (x) x.msg = t.value.slice(0, 500); });
  else if (d.botwords != null) ok = await updateCfg(c => { const x = botOf(c, d.botwords); if (x) x.words = t.value.split(',').map(w => w.trim().slice(0, 40)).filter(Boolean).slice(0, 100); });
  else if (d.rt != null || d.rr != null) { const [bid, k] = (d.rt ?? d.rr).split(':'); ok = await updateCfg(c => { const x = botOf(c, bid), r = x && x.rules[+k]; if (r) { if (d.rt != null) r.t = t.value.trim().slice(0, 100); else r.r = t.value.slice(0, 500); } }); }
  else return;
  afterCfg(ok);
});

/* ---------- account password / unlock ---------- */
function renderAcct(){
  const lk = identLocked();
  $('#acctBox').innerHTML = `<div class="hint" style="margin:0 0 6px">Your account is a key stored on this device. It proves your messages are yours, so nobody can post as you or take over your rooms.</div>
    <div class="mono" style="margin-bottom:8px">ID: ${ID.uid}</div>
    <input id="aPass" type="password" autocomplete="new-password" placeholder="${lk ? 'New account password' : 'Set an account password (optional)'}">
    <div style="display:flex;gap:8px;margin-top:8px"><button class="btn sm" id="aSet">${lk ? 'Change password' : 'Set password'}</button>${lk ? '<button class="btn sec sm" id="aClear">Remove password</button>' : ''}</div>
    <div class="hint">${lk ? '🔒 Password-protected: needed each time you open Dixer on this device.' : 'No password: anyone who can open this browser profile can use your account.'}</div>`;
  $('#aSet').onclick = async () => { const p = $('#aPass').value; if (p.length < 6) return toast('Use at least 6 characters'); await setAccountPass(p); toast('Account password saved'); renderAcct(); };
  const c = $('#aClear'); if (c) c.onclick = async () => { await setAccountPass(''); toast('Password removed'); renderAcct(); };
}
$('#setBtn').addEventListener('click', () => { if (ID) renderAcct(); });


function askUnlock(){
  return new Promise(res => {
    $('#uErr').textContent = ''; $('#uPass').value = ''; showModal('mUnlock'); setTimeout(() => $('#uPass').focus(), 50);
    const go = async () => { $('#uGo').disabled = true; const ok = await tryUnlock($('#uPass').value); $('#uGo').disabled = false;
      if (ok) { hideModal(); res(); } else $('#uErr').textContent = 'Wrong password.'; };
    $('#uGo').onclick = go; $('#uPass').onkeydown = e => { if (e.key === 'Enter') go(); };
    $('#uReset').onclick = () => { if (confirm('Reset creates a brand-new account. You will lose access to rooms you own and your old identity. Continue?')) { resetIdentity(); location.reload(); } };
  });
}

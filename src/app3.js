/* ---------- rendering ---------- */
const msgsEl = $('#msgs');
const isNearBottom = () => msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 120;
const ico = (n, cls='') => `<svg class="i ${cls}"><use href="#i-${n}"/></svg>`;
function nameColor(uid){
  const light = document.documentElement.dataset.theme === 'light';
  const color = assignedRoles(uid)[0]?.color;
  if (!color) return `hsl(${hue(uid)} 80% ${light ? 38 : 68}%)`;
  // Keep even very dark or pale custom colors legible in both themes.
  return `oklch(from ${color} ${light ? 'min(l, .51)' : 'max(l, .74)'} c h)`;
}
const avatarHtml = (name, uid, cls='', st=false, profile=false) => {
  const tag = profile ? 'button' : 'div';
  return `<${tag} ${profile ? `data-profile="${uid}" aria-label="View profile of ${esc(name)}"` : ''} class="avatar ${cls}" style="background:${color(uid)}">${esc((name||'?')[0].toUpperCase())}${st?'<span class="st"></span>':''}</${tag}>`;
};

function renderChrome(){
  $('#roomName').textContent = S.commons ? COMMONS.title : (S.roomName || 'Not connected');
  $('#roomInit').textContent = S.roomName ? (S.commons ? '' : S.roomName[0].toUpperCase()) : '#';
  $('#commonsBtn').classList.toggle('on', S.commons);
  $('#roomBtn').style.display = S.roomName && !S.commons ? '' : 'none';
  $('#roomBtn').classList.toggle('on', !!S.roomName && !S.commons);
  $('#lockIc').innerHTML = `<use href="#i-${S.commons ? 'users' : S.hasPass ? 'lock' : 'unlock'}"/>`;
  $('#lockIc').style.display = S.roomName && !S.commons ? '' : 'none';
  $('#lockIc').parentElement.title = 'Join or switch room';
  $('#meName').textContent = S.name || 'Guest';
  $('#meAv').innerHTML = esc((S.name || '?')[0].toUpperCase()) + '<span class="st"></span>';
  $('#meAv').style.background = ID ? color(ID.uid) : '#555';
  const ch = channels().find(c => c.id === S.ch) || channels()[0];
  $('#chTitle').textContent = ch.name; $('#chTopic').textContent = ch.topic;
  const writable = allowed(S.uid,'send');
  $('#input').placeholder = writable ? 'Message #' + ch.name : 'Read-only channel';
  for (const btn of $('#cbox').querySelectorAll('button,textarea')) btn.disabled = !writable;
  $('#attBtn').disabled = !writable || !allowed(S.uid,'attach');
  $('#roomSetTxt').textContent = isOwner() ? 'Room Settings' : 'Room Info';
  $('#cmBadge').style.display = S.commons ? '' : 'none';
}

let collapsed = false;
function renderChannels(){
  $('#chans').innerHTML = `<div class="cat"><button id="toggleChannels" aria-expanded="${!collapsed}">${ico('chev')}Text Channels</button>${isOwner() ? `<button class="ibtn sm" id="addCh" title="Create channel">${ico('plus')}</button>` : ''}</div>` + channels().map(c => {
    const u = S.unread.get(c.id)?.size || 0;
    if (collapsed && !u && c.id !== S.ch) return '';
    return `<button class="chan ${c.id===S.ch?'on':''} ${u?'unread':''}" data-ch="${c.id}">${ico(c.id==='media'?'img':'hash')}<span class="nm">${esc(c.name)}</span><span class="bd">${u>99?'99+':u}</span></button>`;
  }).join('');
  const total = channels().reduce((n,c) => n + (S.unread.get(c.id)?.size || 0),0);
  const d = $('#roomDot'); d.style.display = total ? 'grid' : 'none'; d.textContent = total > 9 ? '9+' : total;
  document.title = (total ? `(${total}) ` : '') + 'Dixer';
}

function channelWelcome(name, compact=false){
  const topic = channels().find(c => c.id === S.ch)?.topic;
  return `<div class="intro${compact ? ' compact' : ''}">
    <div class="vista"><svg aria-hidden="true"><use href="#horizon"/></svg></div>
    <div class="channelIcon">${ico(S.ch === 'media' ? 'img' : 'hash')}</div>
    <h2>Welcome to #${esc(name)}!</h2>
    <p>${esc(topic ? topic + (/[.!?]$/.test(topic) ? '' : '.') : 'This is the start of the #' + name + ' channel.')}</p>
    ${compact ? '' : `<div class="actions"><button class="btn" data-invite>${ico('invite')}Invite People</button><button class="btn sec" data-directory>${ico('bot')}Explore Bots</button></div>
    <div class="starters"><div class="cat">Try a command</div>${['roll','poll','trivia'].map(cmd => {
      const c = COMMANDS.find(x => x.cmd === cmd);
      return `<button class="${c.app}" data-command="${cmd}">${ico(APPS[c.app].icon)}<b>/${cmd}</b><span>${c.hint}</span></button>`;
    }).join('')}</div>`}
  </div>`;
}

function dayLabel(ts){
  const d = new Date(ts), n = new Date(); const y = new Date(n - 864e5);
  return d.toDateString()===n.toDateString() ? 'Today' : d.toDateString()===y.toDateString() ? 'Yesterday' : d.toLocaleDateString([], {month:'long', day:'numeric', year:'numeric'});
}

const botOk = m => !!m.bot && m.uid === ownerUid();
const messageAuthor = m => botOk(m) ? m.name : dn(m.uid, m.name);
const visibleHere = m => m && !m.del && m.ch === S.ch && !isBanned(m.uid) && !S.muted.has(m.uid);
const excerpt = m => m.text.trim().replace(/\s+/g, ' ').slice(0, 160) || (m.img ? 'Image' : 'Message');

function continuesGroup(prev, m){
  return !!prev && prev.uid === m.uid && prev.bot === m.bot && prev.name === m.name &&
    m.ts - prev.ts <= 5*60*1000 && new Date(prev.ts).toDateString() === new Date(m.ts).toDateString();
}

function replyPreview(id){
  const m = S.msgs.get(id);
  if (m?.del) return '';
  if (!visibleHere(m)) return '<div class="replyLink unavailable">Original message unavailable</div>';
  const author = messageAuthor(m);
  return `<button class="replyLink" data-jump="${id}" title="Jump to original message">
    ${avatarHtml(author, m.uid + (m.bot || ''), 'tiny')}
    <b style="color:${nameColor(m.uid + (m.bot || ''))}">${esc(author)}</b>${tagsFor(m)}
    ${m.img ? ico('img') : ''}<span class="excerpt">${esc(excerpt(m))}</span></button>`;
}

function setReply(id){
  const m = S.msgs.get(id);
  const target = visibleHere(m) ? m : null;
  if (!target && !S.replyTo) return;
  msgsEl.querySelector('.replying')?.classList.remove('replying');
  if (target) msgsEl.querySelector(`[data-id="${id}"]`)?.classList.add('replying');
  S.replyTo = target?.id || null;
  $('#replyBar').hidden = !target;
  $('#replyLabel').innerHTML = target
    ? `<span>Replying to <b>${esc(messageAuthor(target))}</b></span><span class="excerpt">${esc(excerpt(target))}</span>`
    : '';
}

function jumpToMessage(id){
  if ($('#searchIn').value) { $('#searchIn').value = ''; renderMsgs(); }
  const row = msgsEl.querySelector(`[data-id="${id}"]`);
  if (!row) return toast('Original message unavailable');
  row.scrollIntoView({block:'center'});
  row.classList.add('jumped');
  setTimeout(() => row.classList.remove('jumped'), 1600);
}
function tagsFor(m){
  if (botOk(m)) return '<span class="tag bot">BOT</span>';
  if (m.uid === ownerUid()) return '<span class="tag own" title="Room owner">OWNER</span>';
  return '';
}
function renderMsgs(stick){
  // Peer joins and history sync can repaint between tapping a row and choosing Reply.
  const tapped = msgsEl.querySelector('.msg.tap')?.dataset.id;
  const target = S.msgs.get(S.replyTo);
  const canReply = allowed(S.uid,'send'), canReact = allowed(S.uid,'react');
  if (S.replyTo && (!canReply || !visibleHere(target))) setReply(null);
  const q = $('#searchIn').value.trim().toLowerCase();
  const keep = msgsEl.scrollHeight - msgsEl.scrollTop;
  if (!S.roomName) { msgsEl.innerHTML = `<div class="empty"><div class="big">${ico('bolt','f')}</div><h2>Welcome to Dixer</h2>Join a room to start chatting peer-to-peer.</div>`; return; }
  const chn = (channels().find(c => c.id === S.ch) || channels()[0]).name;
  let list = [...S.msgs.values()].filter(visibleHere).sort((a,b) => a.ts - b.ts || (a.id<b.id?-1:1));
  const reactions = reactionIndex(list);
  list = list.filter(m => !m.reaction);
  const commands = channelCommands(list);
  list = list.filter(m => !isPollVote(m));
  if (q) list = list.filter(m => m.text && m.text.toLowerCase().includes(q));
  if (!list.length) {
    msgsEl.innerHTML = q ? `<div class="empty"><div class="big">${ico('search')}</div><h2>No results</h2>Nothing in #${esc(chn)} matches “${esc(q)}”.</div>` : channelWelcome(chn);
    return;
  }
  const hl = t => { if (!q) return linkify(t); const e = esc(t); const eq = esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return e.replace(new RegExp(eq, 'gi'), x => `<mark>${x}</mark>`); };
  let html = q ? '' : channelWelcome(chn, true), prev = null;
  for (const m of list) {
    const newDay = !prev || new Date(prev.ts).toDateString() !== new Date(m.ts).toDateString();
    if (newDay) html += `<div class="day">${dayLabel(m.ts)}</div>`;
    const command = commands.get(m.id);
    const preview = m.replyTo ? replyPreview(m.replyTo) : '';
    // Image-only posts keep a tappable header since the image opens the lightbox.
    const first = !continuesGroup(prev, m) || command || commands.has(prev.id) || preview || (m.img && !m.text) || q;
    let body = (m.text ? `<div class="tx">${hl(m.text)}</div>` : '') + (m.img ? `<img class="att" src="${esc(m.img)}" alt="image">` : '');
    if (command) {
      if (command.cmd === 'poll' && !m.img && !q) body = '<span class="pollCommand">/poll</span>';
      body += botResult(m, command);
    }
    body += reactionBar(m.id,reactions,canReact);
    const actions = (canReact ? `<button data-react="${m.id}" title="Add reaction" aria-label="Add reaction">${ico('react')}</button>` : '') +
      (canReply ? `<button data-reply="${m.id}" title="Reply" aria-label="Reply">${ico('reply')}</button>` : '') +
      (canDelete(m) ? `<button data-del="${m.id}" title="Delete for everyone">${ico('trash')}</button>` : '');
    const tools = actions ? `<div class="tools">${actions}</div>` : '';
    const shown = messageAuthor(m);
    const selected = (S.replyTo === m.id ? ' replying' : '') + (tapped === m.id ? ' tap' : '');
    html += first
      ? `<div class="msg first${selected}${preview ? ' has-reply' : ''}" data-id="${m.id}">${avatarHtml(shown, m.uid + (m.bot || ''), 'lg' + (botOk(m) ? ' botav' : ''),false,!botOk(m))}<div class="body">${preview}<div class="meta"><button class="au" ${botOk(m) ? 'disabled' : `data-profile="${m.uid}"`} style="color:${nameColor(m.uid + (m.bot || ''))}">${esc(shown)}</button>${tagsFor(m)}<span class="ts">${fmtTime(m.ts)}</span></div>${body}</div>${tools}</div>`
      : `<div class="msg${selected}" data-id="${m.id}"><div class="gut">${new Date(m.ts).toLocaleTimeString([], {hour:'numeric', minute:'2-digit'})}</div><div class="body">${body}</div>${tools}</div>`;
    prev = m;
  }
  msgsEl.innerHTML = html;
  if (stick || q) msgsEl.scrollTop = msgsEl.scrollHeight; else msgsEl.scrollTop = msgsEl.scrollHeight - keep;
}

function renderMembers(){
  if (!ID) return;
  const online = onlineUids();
  const all = knownMembers().filter(p => !isBanned(p.uid));
  const rows = all.filter(p => online.has(p.uid));
  $('#memCount').textContent = rows.length;
  let html = memberGroups(rows);
  const bots = (S.cfg && onlineUids().has(ownerUid())) ? S.cfg.bots.filter(b => b.on) : [];
  if (bots.length) html += `<div class="cat">Bots — ${bots.length}</div>` + bots.map(b => `<div class="mrow">${avatarHtml(b.name, ownerUid() + b.id, 'botav', true)}<b>${esc(b.name)}</b><span class="tag bot">BOT</span></div>`).join('');
  const offline = all.filter(p => !online.has(p.uid));
  $('#memList').innerHTML = html + botMembers() + (offline.length ?
    `<div class="cat">Offline — ${offline.length}</div>${offline.map(p=>memberRow(p,false)).join('')}` : '');
  refreshProfile();
}

function renderTyping(){
  const now = Date.now(); const names = [];
  for (const [uid, t] of Object.entries(S.typers)) { if (t.until < now) delete S.typers[uid]; else if (t.ch === S.ch) names.push(t.name); }
  const txt = names.length === 0 ? '' : names.length === 1 ? `<b>${esc(names[0])}</b> is typing…` : names.length === 2 ? `<b>${esc(names[0])}</b> and <b>${esc(names[1])}</b> are typing…` : 'Several people are typing…';
  $('#typing').innerHTML = txt ? `<span class="dots"><i></i><i></i><i></i></span><span>${txt}</span>` : '';
}
setInterval(renderTyping, 1000);

function setNet(ok, msg){
  const n = peerCount();
  $('#netpill').classList.toggle('on', n > 0);
  $('#netTxt').textContent = msg || (!S.roomName ? 'not in a room' : n ? `${n} peer${n>1?'s':''}` : 'searching…');
  $('#meSt').textContent = !S.roomName || ok === false ? 'Offline' : !S.r ? 'Connecting' : n ? 'Connected' : 'Online';
}

function renderAll(stick=true){ renderInbox(); renderChrome(); renderChannels(); renderMsgs(stick); renderMembers(); renderTyping(); setNet(); }

/* ---------- theme & density ---------- */
function applyLook(){
  const t = LS.get('dixer.theme', 'dark'), d = LS.get('dixer.density', 'default');
  document.documentElement.dataset.theme = t; document.documentElement.dataset.density = d;
  document.querySelectorAll('[data-th]').forEach(b => b.classList.toggle('on', b.dataset.th === t));
  document.querySelectorAll('[data-de]').forEach(b => b.classList.toggle('on', b.dataset.de === d));
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--rail').trim();
  if (S.roomName) { renderMsgs(); renderMembers(); }
}
$('#thSeg').onclick = e => { const b = e.target.closest('[data-th]'); if (b) { LS.set('dixer.theme', b.dataset.th); applyLook(); } };
$('#deSeg').onclick = e => { const b = e.target.closest('[data-de]'); if (b) { LS.set('dixer.density', b.dataset.de); applyLook(); } };

/* ---------- modals ---------- */
const scrim = $('#scrim');
function showModal(id){
  document.querySelectorAll('.modal').forEach(m => m.hidden = m.id !== id);
  scrim.classList.add('on'); closeDrawers();
  const panel = $('#'+id);
  panel.scrollTop = 0;
  const body = panel.querySelector('.bd');
  if (body) body.scrollTop = 0;
}
function hideModal(){ if (inboxOpen()) closeDirect(); scrim.classList.remove('on'); }
function openJoin(){
  const last = LS.get('dixer.last', null) || {};
  $('#jName').value = S.name || ''; $('#jRoom').value = S.roomName || last.room || ''; $('#jPass').value = '';
  $('#jStrat').value = S.roomName ? S.strat : (last.strat || 'auto'); $('#jErr').textContent = '';
  $('#jCancel').hidden = !S.roomName; $('#jCreate').checked = false;
  $('#jCreate').onchange();
  renderDiscovery();
  showModal('mJoin');
  if (innerWidth > 820) setTimeout(() => (!$('#jName').value ? $('#jName') : !$('#jRoom').value ? $('#jRoom') : $('#jPass')).focus(), 50);
}

/* ---------- public room discovery directory ---------- */
function renderDiscovery(){
  const el = $('#discList');
  if (!el) return;
  const rooms = Discovery.list().filter(r => r.room !== S.roomName);
  if (!rooms.length) {
    el.innerHTML = `<div class="discEmpty">${Discovery.listening ? 'No public rooms found yet. Rooms appear here when their owners list them.' : 'Discovery offline — check your connection.'}</div>`;
    return;
  }
  el.innerHTML = rooms.map(r => `
    <button class="discRoom" data-disc-room="${esc(r.room)}">
      <span class="discAvatar" style="background:${color(r.uid || r.room)}">${esc((r.room[0] || '?').toUpperCase())}</span>
      <span class="discInfo">
        <b>${esc(r.room)}</b>
        ${r.desc ? `<small>${esc(r.desc)}</small>` : ''}
        <span class="discMeta">${esc(r.name)} · ${r.peers} online</span>
      </span>
      <svg class="i discGo"><use href="#i-chev"/></svg>
    </button>`).join('');
}
Discovery.onUpdate = () => { if (!$('#mJoin').hidden) renderDiscovery(); };

$('#discList').addEventListener('click', e => {
  const btn = e.target.closest('[data-disc-room]');
  if (!btn) return;
  $('#jRoom').value = btn.dataset.discRoom;
  $('#jPass').value = '';
  $('#jCreate').checked = false;
  $('#jCreate').onchange();
  toast('Room name filled in — tap Join room');
});
$('#discRefresh').onclick = () => {
  renderDiscovery();
  toast('Directory refreshed');
};
const openBackup = () => { $('#bMsg').textContent = ''; $('#bFile').value = ''; showModal('mBackup'); };
const openTheme = () => { applyLook(); showModal('mTheme'); };
scrim.addEventListener('mousedown', e => { if (e.target === scrim && S.roomName) hideModal(); });
document.addEventListener('click', e => { if (e.target.closest('[data-close]')) hideModal(); });
$('#jCancel').onclick = hideModal;
$('#jCreate').onchange = () => $('#jGo').textContent = $('#jCreate').checked ? 'Create room' : 'Join room';

$('#jGo').onclick = async () => {
  const name = $('#jName').value.trim(), room = $('#jRoom').value.trim().toLowerCase().replace(/\s+/g, '-');
  if (!name) return $('#jErr').textContent = 'Pick a display name.';
  if (!room) return $('#jErr').textContent = 'Enter a room name.';
  if (!crypto.subtle) return $('#jErr').textContent = 'Encryption needs HTTPS or localhost.';
  $('#jGo').disabled = true; $('#jGo').textContent = 'Connecting…';
  try { await connect({name, room, pass: $('#jPass').value, strat: $('#jStrat').value, create: $('#jCreate').checked}); hideModal(); }
  catch(e){ console.error(e); $('#jErr').textContent = 'Failed: ' + e.message; }
  $('#jGo').disabled = false; $('#jGo').textContent = 'Join room';
};
['jName','jRoom','jPass'].forEach(id => $('#'+id).addEventListener('keydown', e => { if (e.key === 'Enter') $('#jGo').click(); }));

$('#joinBtn').onclick = $('#roomBtn').onclick = $('#roomhead').onclick = openJoin;
$('#logoBtn').onclick = () => toast('Dixer — serverless P2P chat');
$('#backupBtn').onclick = openBackup;
$('#themeBtn').onclick = $('#themeBtn2').onclick = openTheme;
$('#shareBtn').onclick = async () => {
  if (!S.roomName) return toast('Join a room first');
  const t = `Join me on Dixer\nRoom: ${S.roomName}\nPassword: ${S.hasPass ? '(ask me)' : 'none'}\nSignaling: ${S.strat}`;
  try { await navigator.clipboard.writeText(t); toast('Invite info copied'); } catch { toast(t); }
};
$('#bExport').onclick = async () => {
  if (!identLocked() && !confirm('This backup includes your account key. Anyone with the file can act as you (and own your rooms). Set an account password in Settings first to encrypt it.\n\nExport anyway?')) return; const n = await exportAll(); $('#bMsg').style.color = 'var(--ok)'; $('#bMsg').textContent = `Exported ${n} messages.`; };
$('#bFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const {added, ident} = await importAll(f); $('#bMsg').style.color = 'var(--ok)'; $('#bMsg').textContent = `Imported ${added} new/updated messages.`;
    if (ident && ident.pk && ident.pk !== ID.pk && confirm('This backup contains a different account (including any rooms it owns). Switch this device to that account?\n\nYour current account will be lost unless you exported it.')) { LS.set('dixer.ident', ident); location.reload(); }
  }
  catch(err){ $('#bMsg').style.color = 'var(--bad)'; $('#bMsg').textContent = 'Import failed: ' + err.message; }
};
$('#whoBtn').onclick = () => { if (ID) openProfile(S.uid); };
$('#setBtn').onclick = () => {
  $('#sName').value = S.name;
  $('#sBio').value = S.bio;
  $('#sBio').oninput = () => $('#bioCount').textContent = $('#sBio').value.length + '/240';
  $('#sBio').oninput();
  $('#sInfo').textContent = S.commons ? COMMONS.title : (S.roomName || 'Not in a room');
  showModal('mSet');
};
$('#sSave').onclick = () => { const n = $('#sName').value.trim(); if (!n) return toast('Enter a display name.');
  S.bio = $('#sBio').value.trim(); LS.set(profileKey('bio'),S.bio);
  renameSelf(n); hideModal(); };
$('#sLeave').onclick = async () => { await leaveRoom(); openJoin(); };
$('#sWipe').onclick = async () => {
  if (!S.dbKey || !confirm('Clear messages, DMs and remembered members for this room on this device? Peers keep their copies.')) return;
  await DB.clearDirect(S.uid,S.dbKey); direct?.threads.clear(); renderInbox();
  S.people.clear(); savePeople();
  await DB.wipe(S.dbKey); S.msgs = new Map(); S.unread.clear(); renderAll(); hideModal();
};

/* ---------- drawers (mobile) / member list (desktop) ---------- */
function closeDrawers(){ document.body.classList.remove('nav-open', 'mem-open'); }
$('#navbtn').onclick = () => { document.body.classList.toggle('nav-open'); document.body.classList.remove('mem-open'); };
$('#membtn').onclick = () => {
  if (innerWidth <= 820) { document.body.classList.toggle('mem-open'); document.body.classList.remove('nav-open'); }
  else document.body.classList.toggle('nomem');
};
$('#veil').onclick = closeDrawers;
$('#closePeople').onclick = closeDrawers;
function closeSearch(){
  $('#top').classList.remove('searching');
  if ($('#searchIn').value) { $('#searchIn').value=''; renderMsgs(true); }
  $('#searchIn').blur();
}
$('#mobileSearch').onclick = () => { $('#top').classList.add('searching'); $('#searchIn').focus(); };
$('#endSearch').onclick = closeSearch;
$('#searchIn').onkeydown = e => {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSearch(); }
  else if (e.key === 'Enter') e.target.blur();
};
(() => {  // edge swipes: from left edge opens channels, from right edge opens members; swipe back closes
  let x0, y0, t0;
  document.addEventListener('touchstart', e => { const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; t0 = Date.now(); }, {passive:true});
  document.addEventListener('touchend', e => {
    if (x0 == null || innerWidth > 820) return; const t = e.changedTouches[0]; const dx = t.clientX - x0, dy = t.clientY - y0;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8 && Date.now() - t0 < 600 && !scrim.classList.contains('on')) {
      const b = document.body;
      if (dx > 0) { if (b.classList.contains('mem-open')) b.classList.remove('mem-open'); else if (x0 < 40) b.classList.add('nav-open'); }
      else { if (b.classList.contains('nav-open')) b.classList.remove('nav-open'); else if (x0 > innerWidth - 40) b.classList.add('mem-open'); }
    }
    x0 = null;
  }, {passive:true});
})();
let sizing = false;
function fitVH(){
  if (sizing || window.visualViewport?.scale > 1) return;
  sizing = true;
  const stick = isNearBottom();
  requestAnimationFrame(()=>{
    sizing = false;
    const height = Math.round(window.visualViewport?.height || innerHeight);
    document.documentElement.style.setProperty('--vh',height+'px');
    if (stick) msgsEl.scrollTop = msgsEl.scrollHeight;
    if (document.activeElement === $('#dmInput')) $('#dmLog').scrollTop = $('#dmLog').scrollHeight;
    if (window.scrollY) window.scrollTo(0,0);
  });
}
if (window.visualViewport) { visualViewport.addEventListener('resize', fitVH); visualViewport.addEventListener('scroll', fitVH); }
addEventListener('resize', fitVH); fitVH();

$('#memList').addEventListener('click', e => {
  const dm = e.target.closest('[data-direct]');
  if (dm) return openInbox(dm.dataset.direct);

});
$('#commonsBtn').onclick = async () => {
  if (S.commons) return closeDrawers();
  try { await connect({name: S.name || guestName(), room: COMMONS.room, pass: '', strat: 'auto'}); closeDrawers(); } catch(e){ console.error(e); toast('Could not join Dixer Commons'); }
};
$('#jCommons').onclick = async () => {
  const name = $('#jName').value.trim() || S.name || guestName();
  try { await connect({name, room: COMMONS.room, pass: '', strat: 'auto'}); hideModal(); } catch(e){ console.error(e); $('#jErr').textContent = 'Failed: ' + e.message; }
};
const guestName = () => 'Guest' + String(Math.floor(Math.random() * 9000) + 1000);

/* ---------- channels / messages / composer ---------- */
$('#chans').addEventListener('click', e => {
  if (e.target.closest('#toggleChannels')) { collapsed = !collapsed; return renderChannels(); }
  const b = e.target.closest('[data-ch]'); if (!b) return;
  S.ch = b.dataset.ch; S.unread.delete(S.ch); $('#searchIn').value = ''; closeSearch(); renderChrome(); renderChannels(); renderMsgs(true); renderTyping(); closeDrawers();
});
$('#searchIn').addEventListener('input', () => renderMsgs(true));
msgsEl.addEventListener('click', e => {
  if (e.target.closest('.botResult,[data-react],[data-emoji],[data-profile]')) return;
  const jump = e.target.closest('[data-jump]');
  if (jump) return jumpToMessage(jump.dataset.jump);
  const reply = e.target.closest('[data-reply]');
  if (reply) {
    const stick = isNearBottom();
    reply.closest('.msg').classList.remove('tap');
    setReply(reply.dataset.reply);
    input.focus();
    if (stick) msgsEl.scrollTop = msgsEl.scrollHeight;
    return;
  }
  const del = e.target.closest('[data-del]');
  if (del) { if (confirm('Delete this message for everyone?')) deleteMessage(del.dataset.del); return; }
  const img = e.target.closest('img.att');
  if (img) { $('#lightbox img').src = img.src; $('#lightbox').classList.add('on'); return; }
  const row = e.target.closest('.msg'); document.querySelectorAll('.msg.tap').forEach(x => x !== row && x.classList.remove('tap'));
  if (row) row.classList.toggle('tap');
});
$('#lightbox').onclick = () => $('#lightbox').classList.remove('on');

const input = $('#input'); let pendingImg = null;
$('#cancelReply').onclick = () => { setReply(null); input.focus(); };
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && scrim.classList.contains('on') && !e.isComposing) {
    if (!$('#mRole').hidden) $('#roleCancel').click();
    else if (document.querySelector('#mRoom:not([hidden]),#mProfile:not([hidden]),#mSet:not([hidden])')) hideModal();
    return;
  }
  if (e.key === 'Escape' && $('#reactPicker').hidden && S.replyTo && !scrim.classList.contains('on') && !$('#lightbox').classList.contains('on')) {
    $('#cancelReply').click();
  }
});
const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 160) + 'px'; };
input.addEventListener('input', () => { grow(); if (input.value) notifyTyping(); });
async function submit(){
  const t = input.value; if (!t.trim() && !pendingImg) return;
  const command = parseCommand(t.trim());
  if (command?.error) return toast(command.error);
  if (/^\/vote [1-6]$/.test(t.trim()) && !pendingImg) return toast('Select an option on the poll to vote.');
  if (t.trim() === '/help') { input.value = ''; grow(); picker.hidden = true; return directory(); }
  picker.hidden = true;
  if (t.trim().length > 4000) return toast('Messages can be up to 4,000 characters');
  const problem = postingError(S.uid,{img:pendingImg,text:t.trim()});
  if (problem) return toast(problem);
  const img = pendingImg, replyTo = S.replyTo;
  input.value = ''; grow(); clearPreview(); setReply(null);
  if (replyTo) $('#searchIn').value = '';
  await sendMessage(t, img, {replyTo});
}
input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && innerWidth > 820) { e.preventDefault(); submit(); } });
$('#sendBtn').onclick = () => { submit(); input.focus(); };
$('#attBtn').onclick = () => $('#file').click();
async function takeImage(f){
  if (!allowed(S.uid,'attach')) return toast('Your roles do not allow images.');
  try { pendingImg = await compressImage(f); $('#preview').innerHTML = `<div class="pv"><img src="${pendingImg}" alt=""><button class="ibtn" id="pvx" title="Remove">${ico('x')}</button></div>`; $('#preview').classList.add('on'); $('#pvx').onclick = clearPreview; }
  catch(err){ toast(err.message); }
}
$('#file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) takeImage(f); };
function clearPreview(){ pendingImg = null; $('#preview').classList.remove('on'); $('#preview').innerHTML = ''; }
input.addEventListener('paste', e => {
  const f = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/')); if (!f) return;
  e.preventDefault(); takeImage(f);
});

/* emoji picker */
$('#emoji').innerHTML = EMOJIS.map(e => `<button type="button">${e}</button>`).join('');
$('#emojiBtn').onclick = e => { e.stopPropagation(); $('#emoji').classList.toggle('on'); };
$('#emoji').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const s = input.selectionStart ?? input.value.length, t = input.selectionEnd ?? s;
  input.value = input.value.slice(0, s) + b.textContent + input.value.slice(t); input.selectionStart = input.selectionEnd = s + b.textContent.length;
  grow(); if (innerWidth > 820) input.focus();
};
document.addEventListener('click', e => { if (!e.target.closest('#emoji,#emojiBtn')) $('#emoji').classList.remove('on'); });


/* reconnect: tap the pill, or automatically when the phone wakes / regains network */
async function reconnect(){
  if (!S.last || !ID) return;
  const l = S.last; setNet(true, 'reconnecting…');
  try { await connect({...l, create: false}); } catch(e){ console.error(e); setNet(false, 'Connection failed — tap to retry'); }
}
$('#netpill').onclick = () => { if (S.roomName && (!S.r || peerCount() === 0)) reconnect(); };
$('#netpill').style.cursor = 'pointer';
addEventListener('online', () => { if (S.roomName && !S.r) reconnect(); });
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (S.roomName && (!S.r || (peerCount() === 0 && Date.now() - hiddenAt > 20000))) reconnect();   // iOS freezes sockets in the background
});

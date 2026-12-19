function reactionBar(id,targets,interactive=true){
  const buttons = [];
  for (const [emoji,people] of targets.get(id) || []) {
    if (!people.size) continue;
    const names = [...people].map(([uid,name]) => uid === S.uid ? 'You' : dn(uid,name)).join(', ');
    buttons.push(`<button ${interactive?'':'disabled'} data-emoji="${emoji}" data-for="${id}" aria-pressed="${people.has(S.uid)}" title="${esc(names)}">${emoji} <b>${people.size}</b></button>`);
  }
  if (!buttons.length) return '';
  if (interactive) buttons.push(`<button data-react="${id}" aria-label="Add reaction">${ico('react')}</button>`);
  return `<div class="reactions">${buttons.join('')}</div>`;
}

const reactPicker = $('#reactPicker');
let reacting = null;
function hideReactions(){ reacting = null; reactPicker.hidden = true; }
function showReactions(btn,peer){
  const id = btn.dataset.react;
  reacting = {id,peer,room:S.dbKey};
  const quick = ['👍','❤️','😂','🔥','🎉','👀','😭','👏'];
  reactPicker.innerHTML = [...new Set([...quick,...EMOJIS])].filter(x => EMOJIS.includes(x))
    .map(x => `<button data-pick="${x}">${x}</button>`).join('');
  reactPicker.hidden = false;
  const anchor = btn.getBoundingClientRect(), box = reactPicker.getBoundingClientRect();
  const x = Math.max(8,Math.min(anchor.right-box.width,innerWidth-box.width-8));
  const y = anchor.top > box.height+14 ? anchor.top-box.height-6 : Math.min(anchor.bottom+6,innerHeight-box.height-8);
  reactPicker.style.left = x+'px'; reactPicker.style.top = Math.max(8,y)+'px';
  reactPicker.scrollTop = 0;
  reactPicker.querySelector('button').focus({preventScroll:true});
}

const chronological = (a,b) => a.ts-b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
async function toggleReaction({id,peer,room},emoji){
  if (room !== S.dbKey || !EMOJIS.includes(emoji)) return;
  if (peer && (!inboxOpen() || direct.selected !== peer)) return;
  const messages = peer ? dmThread(peer) : S.msgs;
  const target = messages.get(id);
  if (!target || target.del || target.reaction || (!peer && !visibleHere(target))) return;
  const last = [...messages.values()].filter(m => m.uid === S.uid && m.ch === target.ch &&
    m.replyTo === id && m.reaction === emoji && !m.del).sort(chronological).at(-1);
  const on = !last?.on;
  if (peer) return sendDirect(peer,{reaction:emoji,on,replyTo:id});
  const m = await makeMsg(target.ch,'',null,null,id,emoji,on);
  if (room !== S.dbKey) return;
  const rec = await ingest(m);
  if (rec && room === S.dbKey) { renderMsgs(isNearBottom()); await broadcast('msg',wire(rec)); }
}

document.addEventListener('click',e => {
  const btn = e.target.closest('[data-react],[data-emoji],[data-pick]');
  const choice = reacting;
  hideReactions();
  if (!btn) return;
  const peer = btn.closest('#dmLog') ? direct?.selected : null;
  if (!peer && !choice?.peer && !allowed(S.uid,'react')) return toast('Your roles do not allow reactions.');
  if (btn.dataset.react) return showReactions(btn,peer);
  if (btn.dataset.emoji) return toggleReaction({id:btn.dataset.for,peer,room:S.dbKey},btn.dataset.emoji);
  if (choice) toggleReaction(choice,btn.dataset.pick);
});
document.addEventListener('keydown',e => {
  if (e.key !== 'Escape') return;
  if (reacting) hideReactions();
  else if (inboxOpen()) hideModal();
});
addEventListener('resize',hideReactions);
for (const el of [msgsEl,$('#dmLog')]) el.addEventListener('scroll',hideReactions);

/* Direct conversations have their own composer. Drafts and private attachment
   previews never enter the channel composer, even when a peer disconnects. */
const dmInput = $('#dmInput'), dmLog = $('#dmLog');
const inboxOpen = () => !$('#mDirect').hidden && scrim.classList.contains('on');
function closeDirect(){
  hideReactions();
  if (inboxOpen()) scrim.classList.remove('on');
  $('#mDirect').hidden = true;
  $('#contacts').replaceChildren(); dmLog.replaceChildren(); $('#dmPerson').replaceChildren();
  dmInput.value = ''; $('#dmAttachment img').removeAttribute('src');
  if (direct) direct.selected = null;
  renderInbox();
}
function openInbox(uid){
  if (!direct) return toast('Connect to a room first.');
  if (uid && (S.muted.has(uid) || isBanned(uid))) return toast('This member is unavailable.');
  direct.selected = uid || null;
  showModal('mDirect');
  renderInbox(true);
  if (uid && innerWidth > 820 && !dmInput.disabled) dmInput.focus();
}
function contactList(){
  const contacts = new Map();
  for (const [uid,thread] of direct.threads) {
    const latest = [...thread.values()].sort(chronological).at(-1);
    if (latest) contacts.set(uid,{uid,name:latest.peerName,ts:latest.ts});
  }
  for (const p of S.peers.values()) {
    if (p.uid !== S.uid) contacts.set(p.uid,{uid:p.uid,name:p.name,ts:contacts.get(p.uid)?.ts || 0});
  }
  return [...contacts.values()].filter(p => !isBanned(p.uid) && !S.muted.has(p.uid)).sort((a,b) => b.ts-a.ts);
}
function renderInbox(stick=false){
  const contacts = direct ? contactList() : [];
  let count = 0;
  for (const p of contacts) {
    p.unread = 0;
    for (const m of direct.threads.get(p.uid)?.values() || []) {
      if (m.uid !== p.uid || m.read) continue;
      if (direct.selected === p.uid && inboxOpen()) storeDirect({...m,read:true});
      else { p.unread++; count++; }
    }
  }
  document.querySelectorAll('.dmBadge').forEach(b => { b.hidden = !count; b.textContent = count > 99 ? '99+' : count; });
  if (!direct || !inboxOpen()) return;
  const peer = contacts.find(p => p.uid === direct.selected);
  $('#mDirect').classList.toggle('inThread',!!peer);
  $('#contacts').innerHTML = contacts.map(p => `<button data-peer="${p.uid}" class="mrow ${p===peer?'chosen':''}">
    ${avatarHtml(p.name,p.uid,'',!!dmRoutes(p.uid).length)}<b>${esc(dn(p.uid,p.name))}</b>${p.unread ? `<span class="dmBadge">${p.unread}</span>` : ''}</button>`).join('')
    || '<p class="hint">People will appear here when they connect to this room.</p>';
  $('#dmCompose').hidden = !peer;
  if (!peer) {
    $('#dmPerson').textContent = 'Private chat';
    dmLog.innerHTML = `<div class="empty"><div class="big">${ico('dm')}</div><h2>Direct messages</h2>Choose someone in this room. Both people must be online to send messages.</div>`;
    return;
  }
  const uid = peer.uid, online = !!dmRoutes(uid).length;
  const draft = direct.drafts.get(uid) || {text:'',img:null};
  direct.drafts.set(uid,draft);
  if (dmInput.value !== draft.text) dmInput.value = draft.text;
  dmInput.disabled = $('#dmSend').disabled = $('#dmAttach').disabled = !online;
  dmInput.placeholder = online ? 'Message @'+dn(uid,peer.name) : 'Unavailable · both people must be online';
  $('#dmAttachment').hidden = !draft.img;
  if (draft.img) $('#dmAttachment img').src = draft.img;
  else $('#dmAttachment img').removeAttribute('src');
  $('#dmPerson').innerHTML = `<button class="person" data-profile="${uid}">${avatarHtml(peer.name,uid,'',online)}<span><b>${esc(dn(uid,peer.name))}</b><small>${online ? 'Online' : 'Unavailable'} · ${uid}</small></span></button>`;
  const messages = [...dmThread(uid).values()].sort(chronological);
  const targets = reactionIndex(messages);
  const posts = messages.filter(m => !m.reaction);
  const atBottom = dmLog.scrollHeight-dmLog.scrollTop-dmLog.clientHeight < 60;
  dmLog.innerHTML = `<div class="dmHint">${ico('lock')}<span>Encrypted between you two. History stays on each device and is excluded from room backups.</span></div>` +
    posts.map((m,i) => {
      const grouped = continuesGroup(posts[i-1],m);
      const status = m.uid === S.uid ? m.delivered ? 'Delivered' : 'Unconfirmed' : '';
      const stamp = fmtTime(m.ts) + (status ? ' · ' + status : '');
      const header = grouped ? '' : `<button class="au" data-profile="${m.uid}" style="color:${nameColor(m.uid)}">${esc(m.name)}</button> <small>${stamp}</small>`;
      const receipt = status ? `<small class="dmStatus" title="${stamp}"><span>${status}</span>${m.delivered ? ico('check') : '…'}</small>` : '';
      return `<div class="dmLine${grouped ? ' grouped' : ''}">
        ${grouped ? receipt : avatarHtml(m.name,m.uid,'',false,true)}
        <div class="dmBody" title="${stamp}">${header}
          <div class="dmText">${linkify(m.text)}</div>${m.img ? `<img class="dmImage" alt="Direct attachment" src="${esc(m.img)}">` : ''}
          ${reactionBar(m.id,targets)}</div><button class="ibtn" data-react="${m.id}" aria-label="Add reaction">${ico('react')}</button></div>`;
    }).join('');
  if (stick || atBottom) dmLog.scrollTop = dmLog.scrollHeight;
}

$('#inboxBtn').onclick = $('#inboxTop').onclick = $('#dmBack').onclick = () => openInbox();
$('#contacts').onclick = e => { const b = e.target.closest('[data-peer]'); if (b) openInbox(b.dataset.peer); };
dmInput.oninput = () => { direct.drafts.get(direct.selected).text = dmInput.value; };
$('#dmAttach').onclick = () => $('#dmFile').click();
$('#dmFile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file || !direct?.selected) return;
  const draft = direct.drafts.get(direct.selected);
  try { draft.img = await compressImage(file); renderInbox(); } catch(err){ toast(err.message); }
};
$('#dmRemove').onclick = () => { direct.drafts.get(direct.selected).img = null; renderInbox(); };
async function submitDM(){
  if (!direct?.selected || dmInput.disabled) return;
  const uid = direct.selected, draft = direct.drafts.get(uid);
  const text = draft.text.trim(), img = draft.img;
  if ((!text && !img) || draft.sending) return;
  draft.sending = true;
  try {
    if (await sendDirect(uid,{text,img})) {
      if (draft.text.trim() === text) draft.text = '';
      if (draft.img === img) draft.img = null;
      renderInbox(true);
    }
  } catch { toast('Direct message failed. Check the connection.'); }
  finally { draft.sending = false; }
}
dmInput.onkeydown = e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && innerWidth > 820) { e.preventDefault(); submitDM(); }
};
$('#dmSend').onclick = () => { submitDM(); dmInput.focus(); };

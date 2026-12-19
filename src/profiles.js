// Bios are shared with this room only. "Last online" is a local observation,
// never an activity log sent to the room or included in an export.
const profileKey = kind => `dixer.${kind}.${S.uid}.${S.dbKey}`;
function loadProfiles(){
  S.bio = LS.get(profileKey('bio'),'');
  const entries = LS.get(profileKey('people'),[]);
  S.people = new Map(entries.filter(p => p && /^[a-f0-9]{16}$/.test(p.uid) &&
    typeof p.name === 'string' && typeof p.bio === 'string').map(p=>[p.uid,p]));
}
function savePeople(){
  if (S.dbKey) LS.set(profileKey('people'),[...S.people.values()].sort((a,b)=>b.seen-a.seen).slice(0,250));
}
function rememberProfile(p,save=true){
  if (!p || p.uid === S.uid || isBanned(p.uid)) return;
  S.people.set(p.uid,{uid:p.uid,name:p.name,bio:p.bio ?? S.people.get(p.uid)?.bio ?? '',seen:Date.now()});
  if (save) savePeople();
}
function rememberOnline(){
  if (!S.dbKey || !S.peers.size) return;
  for (const p of S.peers.values()) rememberProfile(p,false);
  savePeople();
}
addEventListener('pagehide',rememberOnline);
setInterval(rememberOnline,60000);
function knownMembers(){
  const people = new Map(S.people);
  for (const p of S.peers.values()) people.set(p.uid,p);
  people.set(S.uid,{uid:S.uid,name:S.name || 'Guest',bio:S.bio});
  return [...people.values()].sort((a,b)=>rank(a.uid)-rank(b.uid) || a.name.localeCompare(b.name));
}
function memberRow(p,online){
  const me = p.uid === S.uid, role = assignedRoles(p.uid)[0];
  const name = dn(p.uid,p.name);
  const sub = S.muted.has(p.uid) ? 'Muted' : p.uid === ownerUid() ? 'Room owner' : role?.name;
  return `<div class="mrow member${online?'':' offline'}">
    <button class="person" data-profile="${p.uid}">${avatarHtml(name,p.uid,'',online)}
      <span><b style="color:${nameColor(p.uid)}">${esc(name)}${me?' (you)':''}</b>${sub?`<small>${esc(sub)}</small>`:''}</span></button>
    ${me || !online ? '' : `<button class="ibtn" data-direct="${p.uid}" title="Message ${esc(p.name)}" aria-label="Message ${esc(p.name)}">${ico('dm')}</button>`}</div>`;
}
function memberGroups(rows){
  const groups = new Map(roomRoles().filter(r=>r.hoist).map(r=>[r,[]]));
  groups.set(null,[]);
  for (const p of rows) groups.get(assignedRoles(p.uid).find(r=>r.hoist) || null).push(p);
  return [...groups].map(([role,users])=>!users.length?'':`<div class="cat">${role ? esc(role.name) : 'Online'} — ${users.length}</div>`+
    users.map(p=>memberRow(p,true)).join('')).join('');
}

const chip = r => `<span class="roleChip" style="--role:${r.color}"><i></i>${esc(r.name)}</span>`;
let profileUid, profileOrigin, profileThread;
function openProfile(uid){
  if (!S.dbKey || !uid) return;
  profileOrigin = inboxOpen() ? 'dm' : scrim.classList.contains('on') && !$('#mRoom').hidden ? 'room' : '';
  if (profileOrigin === 'dm') { profileThread = direct.selected; closeDirect(); }
  profileUid = uid;
  showModal('mProfile'); refreshProfile();
}
function refreshProfile(){
  if (!scrim.classList.contains('on') || $('#mProfile').hidden || !profileUid) return;
  const uid = profileUid, me = S.uid === uid, muted = S.muted.has(uid);
  const person = knownMembers().find(p=>p.uid===uid);
  const name = person?.name || nameOfUid(uid);
  const online = onlineUids().has(uid);
  const seen = S.people.get(uid)?.seen;
  const last = online ? 'Online now' : seen ? fmtTime(seen) : 'Unknown on this device';
  const roles = assignedRoles(uid);
  const roleBadges = (uid === ownerUid() ? chip({name:'Owner',color:'#ffc65c'}) : '') + roles.map(chip).join('');
  const manage = isOwner() && !S.commons;
  const mayBan = canModerate(S.uid,uid,'ban') && !isBanned(uid);
  const added = $('#mProfile').dataset.uid === uid && $('#profileAssign')?.open;
  $('#mProfile').dataset.uid = uid;
  $('#mProfile').innerHTML = `<div class="profileCover"><svg aria-hidden="true"><use href="#horizon"/></svg>
    <button class="ibtn dismiss" data-close aria-label="Close profile">${ico('x')}</button></div>
    <div class="profileMain">
      ${avatarHtml(name,uid,'profilePic',online)}
      <h2>${esc(dn(uid,name))}</h2><div class="profileId">${uid}</div>
      <div class="profileButtons">${me ? `<button class="btn" id="editSelf">${ico('edit')} Edit profile</button>` :
        `<button class="btn" id="messageUser" ${muted||isBanned(uid)?'disabled':''}>${ico('dm')} Message</button>
        <button class="btn sec" id="muteUser">${muted?'Unmute':'Mute'}</button>`}
        ${mayBan?'<button class="btn sec dangerText" id="banUser">Ban</button>':''}
      </div>
      <div class="lab">About me</div><p class="bio">${esc(person?.bio || (me?'Add a bio to introduce yourself.':'No bio yet.'))}</p>
      <div class="lab">Roles</div><div class="roleChips">${roleBadges || chip(EVERYONE)}</div>
      ${manage ? `<details id="profileAssign" ${added?'open':''}><summary>Manage roles</summary>
        ${roomRoles().filter(r=>r.id!=='everyone').map(r=>`<label class="roleCheck"><input type="checkbox" data-assign="${r.id}" ${r.members.includes(uid)?'checked':''}>${chip(r)}</label>`).join('')}
        <button class="btn sec sm" id="allRoles">Room roles</button></details>` : ''}
      <div class="lastSeen">${ico('clock')}<div><b>Last online</b><span>${last}</span></div></div>
      ${!online && seen ? '<small>Last seen by this device in this room.</small>' : ''}
      ${profileOrigin ? '<button class="btn sec full" id="profileBack">Back</button>' : ''}
    </div>`;
}
document.addEventListener('click',e=>{
  const b = e.target.closest('[data-profile]');
  if (b) openProfile(b.dataset.profile);
});
$('#mProfile').onclick = async e => {
  const uid = profileUid;
  const action = e.target.closest('button')?.id;
  if (action === 'editSelf') $('#setBtn').click();
  if (action === 'messageUser') openInbox(uid);
  if (action === 'profileBack') profileOrigin === 'dm' ? openInbox(S.muted.has(profileThread) ? null : profileThread) : openRoom('members');
  if (action === 'allRoles' && isOwner()) openRoom('roles');
  if (action === 'muteUser'){
    if (S.muted.has(uid)) S.muted.delete(uid);
    else if (confirm('Hide this person’s messages on this device?')) S.muted.add(uid);
    LS.set('dixer.mute',[...S.muted]); renderInbox(); renderMsgs(); renderMembers();
  }
  if (action === 'banUser' && canModerate(S.uid,uid,'ban') && confirm('Ban this person from this room?')){
    if (isOwner()) { if (await updateCfg(c=>c.banned.push(uid))) renderAll(); }
    else await requestModeration('ban',uid);
    hideModal();
  }
};
$('#mProfile').onchange = async e => {
  const id = e.target.dataset.assign, uid = profileUid;
  if (!id || !isOwner()) return;
  const checked = e.target.checked;
  $('#profileAssign').querySelectorAll('input').forEach(b=>b.disabled=true);
  const ok = await updateCfg(c=>{
    const role = c.roles.find(r=>r.id===id);
    if (!role) return;
    role.members = role.members.filter(x=>x!==uid);
    if (checked) role.members.push(uid);
  });
  if (!ok) toast('Could not save this role assignment.');
  renderMembers(); renderMsgs(isNearBottom());
};

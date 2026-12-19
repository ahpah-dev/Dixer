const ROLE_COLORS = ['#a78bfa','#818cf8','#60a5fa','#38bdf8','#2dd4bf','#4ade80','#facc15','#fb923c','#fb7185','#f472b6'];
function rolePanel(){
  const roles = roomRoles();
  return `<div class="roleHeading"><div><h3>Room roles</h3><p>Higher roles take priority for name colors and moderation.</p></div>
    <button class="btn sm" data-new-role>Create role</button></div>` +
    roles.map((r,i)=>`<div class="roleRow">
      <button data-role-edit="${r.id}"><span style="--role:${r.color}">${ico('shield')}</span>
      <span><b>${esc(r.name)}</b><small>${r.id === 'everyone' ? 'Default permissions' : r.members.length + (r.members.length === 1 ? ' member' : ' members')}</small></span></button>
      ${r.id !== 'everyone' ? `<button class="ibtn up" title="Move up" data-move="-1" data-role="${r.id}" ${!i?'disabled':''}>${ico('chev')}</button>
        <button class="ibtn" title="Move down" data-move="1" data-role="${r.id}" ${i===roles.length-2?'disabled':''}>${ico('chev')}</button>`:''}
      <button class="ibtn" title="Edit role" data-role-edit="${r.id}">${ico('edit')}</button></div>`).join('') +
    '<p class="hint">Everyone starts with @everyone permissions. Additional roles grant more permissions. Assign roles here or from a member’s profile.</p>';
}
async function saveRoles(change){
  if (!isOwner()) return false;
  const ok = await updateCfg(c=>{ c.roles ??= [structuredClone(EVERYONE)]; change(c.roles); });
  if (ok) { renderAll(); openRoom('roles'); }
  else toast('Could not save roles. Check the room settings and try again.');
  return ok;
}
$('#rmBody').addEventListener('click',async e=>{
  const btn = e.target.closest('button');
  if (!btn || !isOwner()) return;
  const d = btn.dataset;
  if (d.newRole !== undefined) return editRole();
  if (d.roleEdit) return editRole(d.roleEdit);
  if (d.move){
    const i = roomRoles().findIndex(r=>r.id===d.role), j = i + Number(d.move);
    if (i < 0 || j < 0 || j >= roomRoles().length-1) return;
    await saveRoles(roles=>{ [roles[i],roles[j]] = [roles[j],roles[i]]; });
  }
});

const roleForm = $('#mRole');
function roleTab(tab){
  roleForm.querySelectorAll('[data-role-tab]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.roleTab===tab)));
  roleForm.querySelectorAll('[data-page]').forEach(el=>el.hidden=el.dataset.page!==tab);
  roleForm.querySelector('.bd').scrollTop=0;
}
function editRole(id){
  const existing = roomRoles().find(r=>r.id===id);
  if (!existing && roomRoles().length >= 51) return toast('This room already has 50 custom roles.');
  const role = existing || {name:'',color:ROLE_COLORS[(roomRoles().length-1)%ROLE_COLORS.length],members:[],permissions:[],hoist:true};
  const base = id === 'everyone';
  roleForm.dataset.id = id || '';
  roleForm.dataset.room = S.dbKey;
  const members = knownMembers().filter(p=>!isBanned(p.uid));
  for (const uid of role.members) if (!members.some(p=>p.uid===uid)) members.push({uid,name:nameOfUid(uid)});
  const tabs = base ? ['Permissions'] : ['Display','Permissions','Members'];
  roleForm.innerHTML = `<div class="hd"><h2>${base?'@everyone':existing?'Edit role':'Create role'}</h2></div>
    <nav class="panelTabs">${tabs.map(t=>`<button type="button" data-role-tab="${t}">${t}</button>`).join('')}</nav>
    <div class="bd">
      <section data-page="Display">
        <label for="roleName">Role name</label>
        <input id="roleName" maxlength="32" value="${esc(role.name)}" placeholder="e.g. Moderator">
        <div class="lab">Role color</div>
        <div class="swatches">${ROLE_COLORS.map(color=>`<button type="button" data-color="${color}" aria-label="Choose ${color}" style="background:${color}">${ico('check')}</button>`).join('')}
        <input type="color" aria-label="Custom color" id="roleColor" value="${role.color}"></div>
        <div id="rolePreview"></div>
        <label class="permission">Group members separately in the member list<input type="checkbox" id="roleHoist" ${role.hoist?'checked':''}></label>
      </section>
      <section data-page="Permissions">
        <p class="hint">${base?'These settings apply to all room members.':'These settings add to @everyone and the member’s other roles.'}</p>
        ${Object.entries(PERMISSIONS).filter(([k])=>!base || EVERYONE.permissions.includes(k)).map(([k,name])=>
          `<label class="permission">${name}<input type="checkbox" data-permission="${k}" ${role.permissions.includes(k)?'checked':''}></label>`).join('')}
        ${base?'':'<p class="hint">Moderation applies to lower-ranked members while the room owner is online. Only the owner can manage roles.</p>'}
      </section>
      <section data-page="Members">
        <input type="search" id="findMember" placeholder="Find a member" aria-label="Find a member">
        ${members.map(p=>`<label class="roleCheck">${avatarHtml(p.name,p.uid)}<span>${esc(dn(p.uid,p.name))}<small>${p.uid}</small></span>
        <input data-member="${p.uid}" type="checkbox" ${role.members.includes(p.uid)?'checked':''}></label>`).join('')}
        <p class="hint" id="noMembers" hidden>No matching members.</p>
      </section>
    </div>
    <div class="err" role="alert" id="roleError"></div>
    <div class="ft">${existing && !base?'<button class="btn sec dangerText" type="button" id="deleteRole">Delete</button>':''}
      <button class="btn sec" type="button" id="roleCancel">Cancel</button><button class="btn" id="roleSave">Save role</button></div>`;
  roleTab(tabs[0]);
  showModal('mRole');
  const preview = ()=>{
    const color = $('#roleColor').value;
    $('#rolePreview').innerHTML = chip({color,name:$('#roleName').value.trim() || 'Role preview'});
    roleForm.querySelectorAll('[data-color]').forEach(b=>b.classList.toggle('picked',b.dataset.color===color));
  };
  $('#roleName').oninput = $('#roleColor').oninput = preview;
  $('#findMember').oninput = e => {
    const rows = [...roleForm.querySelectorAll('.roleCheck')];
    for (const row of rows) row.hidden = !row.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase());
    $('#noMembers').hidden = rows.some(r=>!r.hidden);
  };
  preview();
  if (!id && innerWidth > 820) $('#roleName').focus();
}
roleForm.onclick = e=>{
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.roleTab) roleTab(b.dataset.roleTab);
  if (b.dataset.color) { $('#roleColor').value = b.dataset.color; $('#roleColor').oninput(); }
  if (b.id === 'roleCancel') openRoom('roles');
  if (b.id === 'deleteRole' && confirm('Delete this role and remove it from all members?')){
    const id = roleForm.dataset.id;
    saveRoles(roles=>{ const i=roles.findIndex(r=>r.id===id); if (i>=0 && id!=='everyone') roles.splice(i,1); });
  }
};
roleForm.onsubmit = async e=>{
  e.preventDefault();
  if (!isOwner() || roleForm.dataset.room !== S.dbKey) return;
  const id = roleForm.dataset.id;
  const name = $('#roleName').value.trim();
  const fail = msg=>{roleTab('Display'); $('#roleError').textContent=msg; $('#roleName').focus();};
  if (!name) return fail('Enter a role name.');
  if (roomRoles().some(r=>r.id!==id && r.name.toLowerCase()===name.toLowerCase())) return fail('Choose a different role name.');
  const checked = key=>[...roleForm.querySelectorAll(`[data-${key}]:checked`)].map(el=>el.dataset[key]);
  const role = {id:id || 'r'+rid(6),name,color:$('#roleColor').value,hoist:$('#roleHoist').checked,
    permissions:checked('permission'),members:id==='everyone' ? [] : checked('member')};
  $('#roleSave').disabled=true;
  try {
    await saveRoles(roles=>{
      if (id) roles[roles.findIndex(r=>r.id===id)] = role;
      else roles.unshift(role);
    });
  } finally { $('#roleSave').disabled=false; }
};

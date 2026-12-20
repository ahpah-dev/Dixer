/* Custom bots share the signed responder configuration, with no executable
   code or remote integrations. Only the owner processes incoming triggers. */
function renderCustomDirectory(single){
  $('#createBot').hidden = !isOwner();
  if (single || !S.cfg) return;
  const roomBots = S.cfg.bots.filter(b => ['responder','utility','quiz','poll'].includes(b.type));
  if (!roomBots.length) return;
  $('#botList').insertAdjacentHTML('beforeend',`<div class="cat">Custom room bots</div>` + roomBots.map(b => {
    const scope = b.scope ? '#' + esc(b.scope) : 'All channels';
    const status = !b.on ? 'Off' : onlineUids().has(ownerUid()) ? 'Online' : 'Owner offline';
    const prefix = b.prefix || '!';
    return `<section class="appEntry">${avatarHtml(b.name,ownerUid()+b.id,'botav')}<div>
      <b>${esc(b.name)}</b> <span class="tag bot">BOT</span><p>${status} · ${scope} · Prefix: ${esc(prefix)}</p>
      <div class="actions">${(b.rules || []).slice(0, 8).map(r => `<button data-trigger="${esc(r.t)}" ${!b.on || (b.scope && b.scope !== S.ch) ? 'disabled':''}>${esc(r.t)}</button>`).join('')}
      ${(b.rules || []).length > 8 ? `<span class="hint">+${(b.rules || []).length - 8} more</span>` : ''}
      ${isOwner() ? `<button data-edit-bot="${b.id}">Edit</button>` : ''}</div></div></section>`;
  }).join(''));
}
let editingBot = null;
function addRule(trigger='',reply=''){
  const row = document.createElement('div'); row.className = 'customRule';
  row.innerHTML = `<div><input required aria-label="Trigger" maxlength="100" placeholder="!hello" value="${esc(trigger)}"><button class="ibtn" type="button" aria-label="Remove trigger">${ico('trash')}</button></div>
    <textarea required aria-label="Reply text" placeholder="Hey {user}, welcome to #{channel}! Use {time}, {date}, {members} too." maxlength="500">${esc(reply)}</textarea>`;
  row.querySelector('button').onclick = () => {
    if ($('#customRules').childElementCount === 1) return toast('Keep at least one trigger.');
    row.remove();
  };
  $('#customRules').append(row);
  return row;
}
function editCustom(id){
  if (!isOwner()) return;
  const b = id ? botOf(S.cfg,id) : null;
  editingBot = {id,room:S.dbKey};
  $('#customTitle').textContent = b ? 'Edit bot' : 'Create a bot';
  $('#botName').value = b?.name || '';
  $('#botColor').value = b?.color || '#6366f1';
  $('#botPrefix').value = b?.prefix || '!';
  $('#botCooldown').value = b?.cooldown || 0;
  $('#botScope').innerHTML = '<option value="">All channels</option>' + channels().map(c =>
    `<option value="${c.id}">#${esc(c.name)}</option>`).join('');
  if (b?.scope) $('#botScope').value = b.scope;
  $('#customError').textContent = '';
  $('#customRules').replaceChildren();
  if (b?.rules?.length) b.rules.forEach(r => addRule(r.t,r.r)); else addRule();
  showModal('mCustom'); $('#botName').focus();
}
$('#createBot').onclick = () => editCustom('');
$('#cancelBot').onclick = () => directory();
$('#newRule').onclick = () => {
  if ($('#customRules').childElementCount >= 50) return toast('A bot can have up to 50 triggers.');
  addRule().querySelector('input').focus();
};
document.addEventListener('click',e => {
  const edit = e.target.closest('[data-edit-bot]');
  if (edit) editCustom(edit.dataset.editBot);
  const launch = e.target.closest('[data-trigger]');
  if (launch) {
    if (input.value.trim()) return toast('Send or clear your draft first.');
    hideModal(); input.value = launch.dataset.trigger + ' '; grow(); input.focus();
  }
});
$('#mCustom').onsubmit = async e => {
  e.preventDefault();
  if (!isOwner() || editingBot.room !== S.dbKey) return;
  const name = $('#botName').value.trim(), scope = $('#botScope').value;
  const color = $('#botColor').value, prefix = $('#botPrefix').value.trim() || '!';
  const cooldown = Math.max(0, Math.min(3600, +$('#botCooldown').value || 0));
  const rules = [...document.querySelectorAll('.customRule')].map(row =>
    ({t:row.querySelector('input').value.trim(),r:row.querySelector('textarea').value.trim()}));
  const fail = msg => { $('#customError').textContent = msg; };
  const id = editingBot.id;
  if (!id && S.cfg.bots.length >= 25) return fail('Room limit reached (25 bots). Remove a bot before adding another.');
  if (id && !botOf(S.cfg,id)) return fail('This bot was removed.');
  if (!name || !rules.length || rules.some(r => !r.t || !r.r)) return fail('Enter a name and complete each rule.');
  if (rules.some(r => /^[!/]/.test(r.t) && !/^[!/][\w-]+$/.test(r.t))) return fail('Commands must be one word, like !hello.');
  if (rules.some(r => /^\/(help|vote)$/i.test(r.t) || parseCommand(r.t))) return fail('Choose a command that is not already built in.');
  if (new Set(rules.map(r => r.t.toLowerCase())).size !== rules.length) return fail('Each trigger must be different.');
  $('#saveBot').disabled = true;
  try {
    const ok = await updateCfg(c => {
      const b = id ? botOf(c,id) : {id:'b'+rid(4),type:'responder',on:true};
      Object.assign(b,{name,rules,custom:true,color,prefix,cooldown});
      if (scope) b.scope = scope; else delete b.scope;
      if (!id) c.bots.push(b);
    });
    if (!ok) return fail('Could not save your bot.');
    renderAll(); directory(); toast(name + ' saved');
  } catch { fail('Could not save your bot.'); }
  finally { $('#saveBot').disabled = false; }
};

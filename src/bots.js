/* Built-in apps and slash commands */
const botFace = (key, online=false) => {
  const faces = {
    orbit:'<path d="M8 13h24v15a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6Z"/><path d="M19 14V8" stroke="white" stroke-width="2.5"/><circle cx="19" cy="7" r="3"/><rect x="11" y="17" width="18" height="11" rx="5" fill="#302664"/><path d="M16 21v3m8-3v3" stroke="#98fff5" stroke-width="2.7" stroke-linecap="round"/>',
    tally:'<path d="M7 8l8 5h10l8-5v17c0 12-26 12-26 0Z"/><path d="M13 22l4-2m6 0 4 2m-9 4q2 3 4 0" fill="none" stroke="#0f5351" stroke-width="2.4" stroke-linecap="round"/>',
    nova:'<path d="m20 4 5 9 11 3-7 8 1 11-10-5-10 5 1-11-7-8 11-3Z"/><path d="M16 19v3m8-3v3" stroke="#642d4d" stroke-width="2.8" stroke-linecap="round"/>'
  };
  return `<div class="avatar botFace ${key}"><svg viewBox="0 0 40 40" fill="white" aria-hidden="true">${faces[key]}</svg>${online ? '<span class="st"></span>' : ''}</div>`;
};

function directory(key){
  const entries = Object.entries(APPS).filter(([k]) => !key || key === k);
  $('#botList').innerHTML = entries.map(([k, app]) =>
    `<section class="appEntry">${botFace(k)}<div><b>${app.name}</b> <span class="tag bot">BOT</span><p>${app.about}</p>
      <div class="actions">${COMMANDS.filter(c => c.app === k).map(c =>
        `<button data-command="${c.cmd}" title="${c.hint}">/${c.cmd}</button>`).join('')}</div></div></section>`
  ).join('') + `<p class="hint">Built-in bots run on each device. Your commands and poll votes are shared with the channel.</p>`;
  renderCustomDirectory(key);
  $('#manageBots').textContent = S.commons ? 'Create a room with bots' : isOwner() ? 'Manage room bots' : 'Room settings';
  showModal('mBots');
}

$('#botsBtn').onclick = $('#botsTop').onclick = () => directory();
$('#manageBots').onclick = () => {
  if (S.commons) {
    openJoin(); $('#jRoom').value = ''; $('#jCreate').checked = true; $('#jRoom').focus();
  } else {
    openRoom();
    $('#botSettings')?.scrollIntoView({block:'start'});
  }
};

function botMembers(){
  return `<div class="cat">Built-in bots — <span>${Object.keys(APPS).length}</span></div>` + Object.entries(APPS).map(([k, app]) =>
    `<button class="mrow appMember" data-app="${k}">${botFace(k,true)}<span><b>${app.name}</b> <span class="tag bot">BOT</span><small>${app.about}</small></span></button>`
  ).join('');
}
$('#memList').addEventListener('click', e => {
  const btn = e.target.closest('[data-app]');
  if (btn) directory(btn.dataset.app);
});

const quizPicks = new Map();
function botResult(m, command){
  const {app,cmd,question,options,votes} = command;
  let output;
  if (cmd === 'poll') {
    const counts = options.map(() => 0);
    for (const v of votes.values()) counts[v.index]++;
    const current = votes.get(S.uid);
    output = `<strong>${esc(question)}</strong>` + options.map((o,i) => {
      const selected = current?.index === i;
      return `<button data-vote="${i}" aria-pressed="${selected}" style="--share:${100*counts[i]/(votes.size || 1)}%">
        <span>${selected ? ico('check') : ''}${esc(o)}</span><b>${counts[i]}</b></button>`;
    }).join('') + `<small>${votes.size} vote${votes.size === 1 ? '' : 's'} · Public votes · Choose one</small>`;
  } else if (cmd === 'trivia') {
    const quiz = orbitAnswer(m, command), picked = quizPicks.get(m.id);
    output = `<strong>${quiz[0]}</strong>` + quiz.slice(1,4).map((o,i) =>
      `<button data-answer="${i}" ${picked == null ? '' : 'disabled'} class="${picked == null ? '' : i === quiz[4] ? 'correct' : picked === i ? 'wrong' : ''}">${o}</button>`
    ).join('') + `<small>${picked == null ? 'Only you can see your answer.' : picked === quiz[4] ? 'Correct!' : 'The answer is ' + quiz[1+quiz[4]] + '.'}</small>`;
  } else output = `<strong>${esc(orbitAnswer(m, command))}</strong>`;
  return `<div class="botResult ${app}"><div class="botTitle">${botFace(app)}${APPS[app].name} <span class="tag bot">BOT</span></div>${output}</div>`;
}

let voting = false;
msgsEl.addEventListener('click', async e => {
  const btn = e.target.closest('[data-vote],[data-answer]');
  if (!btn || !S.roomName) return;
  const row = btn.closest('.msg'), m = S.msgs.get(row.dataset.id);
  if (!visibleHere(m) || m.del) return;
  if (btn.dataset.answer != null) {
    quizPicks.set(m.id, +btn.dataset.answer);
    row.querySelector('.botResult').outerHTML = botResult(m, parseCommand(m.text));
    return;
  }
  if (voting || btn.getAttribute('aria-pressed') === 'true') return;
  voting = true;
  try { await sendMessage('/vote ' + (+btn.dataset.vote + 1), null, {replyTo:m.id, stick:false}); }
  finally { voting = false; }
});

const picker = $('#commands');
let choices = [], active = 0;
function selectCommand(i){
  active = (i + choices.length) % choices.length;
  picker.querySelectorAll('button').forEach((btn,n) => btn.classList.toggle('active', n === active));
  picker.querySelector('.active')?.scrollIntoView({block:'nearest'});
}
function showCommands(all=false){
  const prefix = input.value.toLowerCase();
  if (!all && !/^\/\w*$/.test(prefix)) { picker.hidden = true; return; }
  choices = COMMANDS.filter(c => all || ('/'+c.cmd).startsWith(prefix));
  picker.hidden = !choices.length;
  if (picker.hidden) return;
  $('#emoji').classList.remove('on');
  picker.innerHTML = '<div class="cat">Bot commands</div>' + choices.map(c =>
    `<button data-command="${c.cmd}">${botFace(c.app)}<b>/${c.cmd}</b><span>${c.hint}</span><small>${APPS[c.app].name}</small></button>`
  ).join('');
  selectCommand(0);
}
function insertCommand(cmd){
  const spec = COMMANDS.find(c => c.cmd === cmd);
  if (!spec) return;
  hideModal(); closeDrawers(); picker.hidden = true;
  const draft = input.value.replace(/^\/\w*\s*/, '');
  if (draft && !spec.example) {
    input.focus();
    return toast('Send or clear your draft before using /' + cmd);
  }
  const arg = draft || spec.example || '';
  const prefix = '/' + cmd;
  input.value = prefix + (arg ? ' ' + arg : '');
  input.focus(); grow();
  input.setSelectionRange(!draft && arg ? prefix.length + 1 : input.value.length, input.value.length);
}
$('#cmdBtn').onclick = () => { if (picker.hidden) showCommands(true); else picker.hidden = true; };
input.addEventListener('input', () => showCommands());
input.addEventListener('keydown', e => {
  if (picker.hidden || e.isComposing || e.shiftKey) return;
  if (!['ArrowDown','ArrowUp','Escape','Enter','Tab'].includes(e.key)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.key === 'Escape') picker.hidden = true;
  else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') selectCommand(active + (e.key === 'ArrowUp' ? -1 : 1));
  else if (e.key === 'Enter' && input.value.toLowerCase() === '/' + choices[active].cmd && !parseCommand(input.value).error) {
    if (innerWidth > 820) submit(); else insertCommand(choices[active].cmd);
  } else insertCommand(choices[active].cmd);
}, true);
document.addEventListener('click', e => {
  const cmd = e.target.closest('[data-command]');
  if (cmd) insertCommand(cmd.dataset.command);
  if (!e.target.closest('#cmdBtn,#commands,#input')) picker.hidden = true;
  if (e.target.closest('[data-directory]')) directory();
  if (e.target.closest('[data-invite]')) $('#shareBtn').click();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#mBots').hidden && scrim.classList.contains('on')) hideModal();
});

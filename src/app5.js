/* ---------- boot ---------- */
(async function boot(){
  applyLook(); renderAll();
  if (!crypto.subtle) { toast('Dixer needs HTTPS or localhost for encryption.'); return; }
  try { await withTimeout(DB.init(), 4000); } catch(e){ toast('Storage unavailable (private mode?) — history will not be saved'); console.error(e); }
  try { if (await loadIdentity() === 'locked') await askUnlock(); }
  catch(e){ console.error(e); toast('Could not load your account key'); return; }
  renderAll();
  // Start the public room discovery listener in the background
  Discovery.start().catch(e => console.warn('discovery', e));
  const last = LS.get('dixer.last', null);
  const first = !S.name;
  if (first) { S.name = guestName(); LS.set('dixer.name', S.name); }
  let target = {room: COMMONS.room, strat: 'auto'};
  if (last && !last.hasPass && !first) target = {room: last.room, strat: last.strat || 'auto'};
  else if (last && last.hasPass) { openJoin(); return; }
  try {
    await connect({name: S.name, room: target.room, pass: '', strat: target.strat, create: false});
    if (first) toast(`You're in Dixer Commons as ${S.name} — change your name in Settings`);
    return;
  } catch(e){ console.error(e); }
  openJoin();
})();

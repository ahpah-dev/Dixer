// Run with node --test tests/replies.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';

// Load the browser's protocol code with no network, UI, or persistent storage.
async function peer(name){
  const src = ['app1', 'app2'].map(file =>
    readFileSync(new URL(`../src/${file}.js`, import.meta.url), 'utf8')).join('\n');
  const p = runInNewContext(src + '\n({S, activate, genIdentity, makeMsg, msgPayload, ingest, historyPacket, deriveKey, seal, open})',
    {crypto: webcrypto, btoa, atob, TextEncoder, TextDecoder});
  await p.activate(await p.genIdentity());
  Object.assign(p.S, {name, dbKey: 'test-room'});
  return p;
}

test('ordinary messages use the original signature format', async () => {
  const p = await peer('Maya');
  const m = await p.makeMsg('general', 'hello');
  assert.equal(p.msgPayload(p.S.dbKey, m),
    JSON.stringify(['m', 'test-room', m.id, 'general', m.ts, 'Maya', 'hello', '', '']));
});

test('replies survive newest-first history sync and reject changed or removed references', async () => {
  const a = await peer('Maya'), b = await peer('Sam');
  const original = await a.makeMsg('general', 'original text');
  await b.ingest(original);
  const reply = await b.makeMsg('general', 'answer', null, null, original.id);
  await b.ingest(reply);
  const packet = b.historyPacket().msgs.find(m => m.id === reply.id);
  assert.equal(packet.replyTo, original.id);
  assert.ok(!JSON.stringify(packet).includes(original.text));
  for (const replyTo of [undefined, reply.id, 'invalid', ['bad'], '000000000000-abcdef']) {
    assert.equal(await a.ingest({...packet, replyTo}), false);
  }
  assert.equal((await a.ingest(packet)).replyTo, original.id);
  assert.ok(await a.ingest(original));
  assert.equal(a.S.msgs.get(a.S.msgs.get(reply.id).replyTo).text, original.text);
});

test('the room key protects both the reply and the target ID', async () => {
  const p = await peer('Maya');
  const parent = await p.makeMsg('general', 'hello');
  const reply = await p.makeMsg('general', 'private answer', null, null, parent.id);
  const key = await p.deriveKey('test-room', 'test password');
  const packet = await p.seal(key, reply);
  assert.ok(!JSON.stringify(packet).includes(parent.id));
  assert.ok(!JSON.stringify(packet).includes(reply.text));
  assert.equal(await p.open(null, packet), null);
  assert.equal((await p.open(key, packet)).replyTo, parent.id);
});

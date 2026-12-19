import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';

const code = ['app1','app2','direct'].map(file =>
  readFileSync(new URL(`../src/${file}.js`,import.meta.url),'utf8')).join('\n');

async function member(name){
  const api = runInNewContext(code + `
    ({S,activate,genIdentity,claimRoom,updateCfg,acceptCfg,validCfg,EVERYONE,
      allowed,canModerate,assignedRoles,handleModeration,postingError,
      presence,checkHello,makeMsg,ingest})`,
    {crypto:webcrypto,btoa,atob,TextEncoder,TextDecoder,structuredClone,renderAll(){}});
  await api.activate(await api.genIdentity());
  Object.assign(api.S,{dbKey:'room1',name});
  return api;
}

const role = (uid,permissions) => ({
  id:'r123456789abc',name:'Moderator',color:'#34d399',hoist:true,members:[uid],permissions
});

test('bios are signed, scoped to the room and optional for older peers',async()=>{
  const a = await member('A'), b = await member('B');
  a.S.bio = 'I like jazz.';
  const hello = await a.presence();
  assert.ok(await b.checkHello(hello));
  assert.equal(await b.checkHello({...hello,bio:'edited'}),false);
  const {bio,bioSig,...legacy} = hello;
  assert.ok(await b.checkHello(legacy));
  b.S.dbKey = 'other room';
  assert.equal(await b.checkHello(hello),false);
});

test('legacy rooms gain signed roles and retain them through later settings changes',async()=>{
  const a = await member('A'), b = await member('B');
  await a.claimRoom();
  assert.equal(a.S.cfg.roles,undefined);
  assert.ok(await b.acceptCfg(structuredClone(a.S.cfg)));
  assert.equal(await b.updateCfg(c=>c.roles=[]),false);
  assert.ok(await a.updateCfg(c=>c.roles=[role(b.S.uid,['remove']),a.EVERYONE]));
  const forged = structuredClone(a.S.cfg);
  forged.roles[0].permissions.push('ban');
  assert.equal(await b.acceptCfg(forged),false);
  assert.ok(await b.acceptCfg(structuredClone(a.S.cfg)));
  assert.ok(await a.updateCfg(c=>c.channels[0].topic='News'));
  assert.ok(await b.acceptCfg(structuredClone(a.S.cfg)));
  assert.ok(b.allowed(b.S.uid,'remove'));
  assert.equal(b.allowed(b.S.uid,'ban'),false);
  for (const invalid of [{color:'red'},{id:'everyone'},{members:['bad']},{permissions:['unknown']}]) {
    const c = structuredClone(a.S.cfg);
    Object.assign(c.roles[0],invalid);
    assert.equal(a.validCfg(c),false);
  }
  assert.equal(await a.updateCfg(c=>c.roles.at(-1).permissions.push('ban')),false);
});

test('permission grants combine while rank limits moderation and stale requests fail',async()=>{
  const a = await member('A'), b = await member('B'), c = await member('C');
  const guest = '0000000000000000';
  await a.claimRoom();
  const lower = {...role(b.S.uid,['ban']),name:'Helper',id:'r111111111111',members:[b.S.uid,c.S.uid]};
  await a.updateCfg(cfg=>cfg.roles=[role(b.S.uid,['remove']),lower,a.EVERYONE]);
  assert.equal(a.assignedRoles(b.S.uid)[0].name,'Moderator');
  assert.ok(a.canModerate(b.S.uid,c.S.uid,'ban'));
  assert.ok(a.canModerate(b.S.uid,guest,'remove'));
  assert.equal(a.canModerate(b.S.uid,a.S.uid,'ban'),false);
  const request = {moderate:'ban',target:c.S.uid,version:a.S.cfg.v};
  await a.handleModeration(b.S.uid,{...request,version:request.version-1});
  assert.equal(a.S.cfg.banned.length,0);
  await a.handleModeration(b.S.uid,request);
  assert.ok(a.S.cfg.banned.includes(c.S.uid));
  assert.equal(a.allowed(c.S.uid,'send'),false);
  await a.updateCfg(cfg=>{cfg.roles.shift(); cfg.banned=[];});
  assert.equal(a.canModerate(b.S.uid,c.S.uid,'ban'),false);
});

test('posting rules reject new restricted actions without hiding earlier history',async()=>{
  const a = await member('A'), b = await member('B');
  await a.claimRoom();
  const before = await b.makeMsg('general','before');
  await a.updateCfg(c=>c.roles=[{...a.EVERYONE,permissions:['send']}]);
  for (const action of [{img:'image'},{text:'/poll Lunch? | Yes | No'},{reaction:'👍'}])
    assert.ok(a.postingError(b.S.uid,action));
  assert.equal(a.postingError(b.S.uid,{text:'Hi'}),'');
  await a.updateCfg(c=>c.roles[0].permissions=[]);
  assert.equal(await a.ingest(await b.makeMsg('general','new')),false);
  assert.ok(await a.ingest(before,true));
  assert.ok(a.allowed(a.S.uid,'send'));
});

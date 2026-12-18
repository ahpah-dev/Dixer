import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';

const source = file => readFileSync(new URL(`../src/${file}.js`,import.meta.url),'utf8');
async function peer(name){
  const code = ['app1','app2','direct'].map(source).join('\n');
  const p = runInNewContext(code + `
    ({S,activate,genIdentity,startDirect,presence,checkHello,session:()=>direct,peerKey,
      makeMsg,ingest,historyPacket,reactionIndex,seal,open,sendDirect,receiveDirect})`,
    {crypto:webcrypto,btoa,atob,TextEncoder,TextDecoder,renderInbox(){},inboxOpen:()=>false});
  await p.activate(await p.genIdentity());
  Object.assign(p.S,{dbKey:'room1',name});
  await p.startDirect();
  return p;
}

test('only the two participants derive matching DM keys and altered offers fail',async () => {
  const a = await peer('A'), b = await peer('B'), c = await peer('C');
  const hello = await a.presence(), other = await b.presence();
  assert.ok(await b.checkHello(hello));
  const ab = await a.peerKey(a.session(),other);
  const ba = await b.peerKey(b.session(),hello);
  const ca = await c.peerKey(c.session(),hello);
  const message = await a.seal(ab,{text:'private'});
  assert.equal((await b.open(ba,message)).text,'private');
  assert.equal(await c.open(ca,message),null);
  assert.equal(await b.peerKey(b.session(),{...hello,dm:other.dm}),null);
  assert.equal(await b.peerKey({...b.session(),room:'room2'},hello),null);
});

test('private messages use one intended peer and stay out of channel history',async () => {
  const a = await peer('A'), b = await peer('B'), c = await peer('C');
  const route = async (sender,recipient,id,other) => {
    const directKey = await sender.peerKey(sender.session(),await recipient.presence());
    sender.S.peers.set(id,{uid:recipient.S.uid,name:recipient.S.name,directKey,
      sendDirect:packet => recipient.receiveDirect(packet,other)});
  };
  await route(a,b,'ab','ba'); await route(b,a,'ba','ab');
  await route(a,c,'ac','ca'); await route(c,a,'ca','ac');
  assert.ok(await a.sendDirect(b.S.uid,{text:'only B',img:null}));
  assert.equal([...b.session().threads.get(a.S.uid).values()][0].text,'only B');
  assert.equal([...a.session().threads.get(b.S.uid).values()][0].delivered,true);
  assert.equal(c.session().threads.size,0);
  for (const p of [a,b,c]) assert.equal(p.historyPacket().msgs.length,0);
});

test('reaction identity, emoji, target and removal are signed and replayable',async () => {
  const a = await peer('A'), b = await peer('B');
  const post = await a.makeMsg('general','hi');
  const add = await b.makeMsg('general','',null,null,post.id,'❤️',true);
  await new Promise(resolve => setTimeout(resolve,5));
  const remove = await b.makeMsg('general','',null,null,post.id,'❤️',false);
  for (const changed of [{reaction:'🔥'},{on:false},{uid:a.S.uid},{reaction:'bad'},{replyTo:remove.id}]) {
    assert.equal(await a.ingest({...add,...changed}),false);
  }
  await a.ingest(post);
  assert.ok(await a.ingest(add));
  assert.equal(a.reactionIndex([add,add]).get(post.id).get('❤️').size,1);
  assert.ok(await a.ingest(remove));
  assert.equal(a.reactionIndex([add,remove]).get(post.id).get('❤️').size,0);
  const history = a.historyPacket().msgs.filter(m => m.reaction);
  assert.equal(history.length,1);
  assert.equal(history[0].on,false);
});

test('custom commands honor channel scope and treat user input as literal text',() => {
  const output = [];
  const run = runInNewContext(source('app4').split('/* ---------- room settings')[0] + '\nrunBot',
    {dn:(_,name)=>name,channels:()=>[{id:'games',name:'Games'}],postBot:(_b,_ch,t)=>output.push(t)});
  const bot = {type:'responder',scope:'games',rules:[{t:'/join',r:'{user} joined {channel} with {args}'}]};
  const msg = {name:'Sam',text:'/join $& {channel}',ch:'games'};
  run(bot,{...msg,ch:'general'});
  run(bot,{...msg,text:'/joining'});
  run(bot,msg);
  assert.deepEqual(output,['Sam joined Games with $& {channel}']);
});

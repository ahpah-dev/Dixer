import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// Run the real markup renderer without booting the network or account UI.
const read = name => readFileSync(new URL(`../src/${name}.js`, import.meta.url), 'utf8');
const code = [read('app1'),read('app2'),read('commands'),read('app3').split('function renderMembers()')[0]].join('\n');
function view(){
  const log = {querySelector:() => null};
  const document = {querySelector:s => s === '#msgs' ? log : {value:''},documentElement:{dataset:{}}};
  const api = runInNewContext(code + '\nID = {uid:"viewer"}; ({S,renderMsgs,continuesGroup,updateUnread})',
    {document,TextEncoder,TextDecoder,reactionBar:()=>''});
  api.S.roomName = 'test';
  return {...api,render(...messages){
    api.S.msgs = new Map(messages.map(m => [m.id,m]));
    api.renderMsgs(true);
    return log.innerHTML;
  }};
}

const post = {id:'a',ch:'general',uid:'alice',name:'Alice',text:'Hello',ts:new Date(2026,0,1,12).getTime()};
const deleted = {...post,id:'b',uid:'bob',name:'Bob',ts:post.ts+1000,del:true,text:''};
const next = {...post,id:'c',text:'Follow-up',ts:post.ts+2000};

test('a deleted row and its reply preview leave no gap or extra header', () => {
  const {render} = view();
  assert.equal(render(post,deleted,{...next,replyTo:deleted.id}),render(post,next));
  assert.equal(render(deleted,next),render(next));
  assert.equal(render(deleted),render());
  assert.match(render(post,next),/class="gut"/);
});

test('grouping respects authors, bots, time gaps and day boundaries', () => {
  const {continuesGroup} = view();
  assert.ok(continuesGroup(post,next));
  for (const change of [{uid:'bob'},{bot:'helper'},{ts:post.ts+300001}]) {
    assert.equal(continuesGroup(post,{...next,...change}),false);
  }
  const midnight = new Date(2026,0,2).getTime();
  assert.equal(continuesGroup({...post,ts:midnight-1},{...next,ts:midnight}),false);
});

test('deleting an unread message only removes its own badge count', () => {
  const {S,updateUnread} = view();
  S.ch = 'media';
  updateUnread(post);
  updateUnread(next);
  updateUnread(deleted);
  assert.equal(S.unread.get('general').size,2);
  updateUnread({...post,del:true});
  assert.deepEqual([...S.unread.get('general')],[next.id]);
});

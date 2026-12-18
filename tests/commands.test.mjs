import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../src/commands.js', import.meta.url), 'utf8');
const {parseCommand, channelCommands, orbitAnswer, isPollVote} = runInNewContext(
  source + '\n({parseCommand, channelCommands, orbitAnswer, isPollVote})', {BALL:['Yes', 'No']}
);

test('validate commands without interpreting everyday chat or unknown commands', () => {
  for (const text of ['hello /coin', '/something', '!roll', '']) assert.equal(parseCommand(text), null);
  for (const text of ['/roll 21d6', '/roll d1', '/roll 0d8', '/poll Q | A', '/poll Q | A | a', '/choose A || C', '/8ball']) {
    assert.ok(parseCommand(text).error, text);
  }
  assert.equal(parseCommand('/ROLL d12').sides, 12);
  assert.equal(parseCommand('/roll').count, 1);
});

test('peers replay the same dice, coin, choice and trivia results', () => {
  const m = {id:'abc123456789-mxw23567abd'};
  for (const text of ['/roll 3d6', '/coin', '/choose one | two', '/8ball Are we there?', '/trivia']) {
    assert.deepEqual(orbitAnswer(m,parseCommand(text)), orbitAnswer({...m},parseCommand(text)));
  }
  assert.match(orbitAnswer(m, parseCommand('/roll 2d6')), /^2d6  →  [1-6] \+ [1-6] = \d+$/);
  assert.equal(orbitAnswer(m, parseCommand('/trivia')).length, 5);
});

test('a poll counts the last valid vote per identity, even after out-of-order delivery', () => {
  const poll = {id:'p',text:'/poll Game night? | Friday | Saturday'};
  const vote = (id,uid,n) => ({id,uid,replyTo:'p',text:'/vote '+n});
  const channel = [vote('a','one',1), poll, vote('b','two',1), vote('c','one',2),
    vote('d','one',6), {...vote('e','one',1),del:true}, {...vote('f','bot',1),bot:'bot'}];
  const tally = channelCommands(channel).get('p').votes;
  assert.equal(tally.size, 2);
  assert.equal(tally.get('one').index, 1);
  assert.equal(tally.get('two').index, 0);
  poll.del = true;
  assert.equal(channelCommands(channel).size, 0);
  assert.ok(isPollVote(channel[0]));
  assert.ok(!isPollVote({text:'/vote 1'}));
});

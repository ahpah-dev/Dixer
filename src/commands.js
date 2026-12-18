// Every peer derives the same bot result from the sender's signed command.
// No bot account, extra network call, or duplicate reply when peers reconnect.
const APPS = {
  orbit: {name:'Orbit', about:'Dice and decisions', icon:'dice'},
  tally: {name:'Tally', about:'Live channel polls', icon:'poll'},
  nova: {name:'Nova', about:'Quick trivia games', icon:'spark'}
};
const COMMANDS = [
  {cmd:'roll', app:'orbit', hint:'Roll dice', example:'2d6'},
  {cmd:'poll', app:'tally', hint:'Start a poll', example:'Game night? | Friday | Saturday'},
  {cmd:'trivia', app:'nova', hint:'Ask a trivia question'},
  {cmd:'coin', app:'orbit', hint:'Flip a coin'},
  {cmd:'choose', app:'orbit', hint:'Pick one option', example:'pizza | tacos'},
  {cmd:'8ball', app:'orbit', hint:'Ask the magic 8 ball', example:'Will we win?'}
];
// Keep the order stable so old trivia messages still show the same question.
const QUIZ = [
  ['Which planet has the shortest day?', 'Jupiter', 'Mars', 'Mercury', 0],
  ['How many hearts does an octopus have?', 'One', 'Two', 'Three', 2],
  ['What is the largest ocean on Earth?', 'Indian', 'Pacific', 'Atlantic', 1],
  ['Which element has the symbol W?', 'Tin', 'Tungsten', 'Zinc', 1],
  ['Which animal is the fastest on land?', 'Cheetah', 'Lion', 'Pronghorn', 0],
  ['What is the capital of Canada?', 'Toronto', 'Montreal', 'Ottawa', 2],
  ['How many bits are in a byte?', '4', '8', '16', 1],
  ['Which instrument usually has 88 keys?', 'Piano', 'Violin', 'Clarinet', 0],
  ['What is the smallest prime number?', '0', '1', '2', 2],
  ['Which planet is home to Olympus Mons?', 'Venus', 'Mars', 'Saturn', 1],
  ['How many sides does a dodecagon have?', '12', '10', '20', 0],
  ['What is the most abundant gas in Earth’s atmosphere?', 'Oxygen', 'Hydrogen', 'Nitrogen', 2]
];

function parseCommand(text){
  if (!text.startsWith('/')) return null;
  const word = text.split(/\s/, 1)[0].slice(1).toLowerCase();
  const spec = COMMANDS.find(c => c.cmd === word);
  if (!spec) return null;
  const arg = text.slice(word.length + 1).trim();
  const result = {...spec, arg};
  if (word === 'poll' || word === 'choose') {
    const options = arg.split('|').map(x => x.trim());
    if (word === 'poll') result.question = options.shift();
    if (options.length < 2 || options.length > 6 || options.some(x => !x || x.length > 80)
        || new Set(options.map(x => x.toLowerCase())).size !== options.length
        || (word === 'poll' && (!result.question || result.question.length > 180))) {
      result.error = `Use /${word} ${spec.example} with 2–6 distinct options (80 characters each).`;
    }
    result.options = options;
  } else if (word === 'roll') {
    const match = /^(\d{1,2})?d(\d{1,4})$/i.exec(arg || 'd6');
    result.count = Number(match?.[1] ?? 1);
    result.sides = Number(match?.[2]);
    if (!match || result.count < 1 || result.count > 20 || result.sides < 2)
      result.error = 'Try /roll 2d6. Roll 1–20 dice with 2–9999 sides.';
  } else if (!spec.example && arg) result.error = `Use /${word} on its own.`;
  else if (word === '8ball' && !arg) result.error = 'Ask a question after /8ball.';
  return result;
}

function orbitAnswer(m, command){
  // The random suffix comes from crypto.getRandomValues when the message is made.
  // This is for casual games. The sender controls their message ID.
  let seed = 0;
  for (const c of m.id) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  const pick = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed * n / 4294967296);
  };
  const {cmd, options, count, sides} = command;
  if (cmd === 'coin') return pick(2) ? 'Heads' : 'Tails';
  if (cmd === 'choose') return options[pick(options.length)];
  if (cmd === '8ball') return BALL[pick(BALL.length)];
  if (cmd === 'trivia') return QUIZ[pick(QUIZ.length)];
  const rolls = Array.from({length:count}, () => pick(sides) + 1);
  return `${count}d${sides}  →  ${rolls.join(' + ')}${count > 1 ? ' = ' + rolls.reduce((a,b) => a+b, 0) : ''}`;
}

// Votes are ordinary signed replies. Resolve them from the full, sorted channel
// before applying search. A member's latest non-deleted vote counts once.
function channelCommands(list){
  const results = new Map();
  for (const m of list) {
    if (m.del || m.bot) continue;
    const command = parseCommand(m.text);
    if (!command || command.error) continue;
    if (command.cmd === 'poll') command.votes = new Map();
    results.set(m.id, command);
  }
  for (const m of list) {
    if (!isPollVote(m)) continue;
    const poll = results.get(m.replyTo);
    if (!poll?.votes) continue;
    const index = Number(m.text.slice(-1)) - 1;
    if (index < poll.options.length) poll.votes.set(m.uid, {id:m.id,index});
  }
  return results;
}

function isPollVote(m){
  // Don't surface orphaned votes as messages when their poll is deleted or muted.
  return !m.del && !m.bot && !m.img && !!m.replyTo && /^\/vote [1-6]$/.test(m.text);
}

import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.js';

const makePlayers = roles => {
  const s = G.create('ABCD', 1_000);
  s.host = 'p1';
  s.players = roles.map((role, i) => ({
    id: `p${i + 1}`, tok: `token-${i + 1}-abcdefghijklmnop`, name: `Player ${i + 1}`,
    av: G.AVATARS[i % G.AVATARS.length], role, alive: true, wins: 0, notes: []
  }));
  return s;
};
const night = (roles, overrides = {}) => {
  const s = makePlayers(roles);
  s.phase = 'night';
  s.round = 1;
  s.g = {
    day: 1, night: 1, deadline: 50_000,
    mafiaVotes: {}, doctorTarget: null, sheriffTarget: null,
    votes: {}, lastSaved: null, nightOutcome: null, voteOutcome: null,
    ...overrides
  };
  return s;
};
const ids = s => Object.fromEntries(s.players.map(p => [p.name, p.id]));
const living = s => s.players.filter(p => p.alive).map(p => p.id);

test('lobby creation starts with empty roster and no secret game state', () => {
  const s = G.create('QWER', 100);
  assert.equal(s.phase, 'lobby');
  assert.equal(s.players.length, 0);
  assert.equal(s.g, null);
});

test('role layouts are balanced and valid for every supported player count', () => {
  for (let n = 6; n <= 12; n++) {
    const roles = G.roleLayout(n);
    assert.equal(roles.length, n);
    assert.equal(roles.filter(r => r === 'sheriff').length, 1);
    assert.equal(roles.filter(r => r === 'doctor').length, 1);
    assert.equal(roles.filter(r => G.isMafiaRole(r)).length, n === 6 ? 1 : n <= 9 ? 2 : n <= 11 ? 3 : 4);
    assert.ok(roles.every(r => G.ROLES[r]));
  }
});

test('role layout refuses player counts outside 6–12', () => {
  assert.equal(G.roleLayout(5), null);
  assert.equal(G.roleLayout(13), null);
  assert.equal(G.roleLayout(6.5), null);
});

test('game cannot start with fewer than six players', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen']);
  assert.match(G.start(s, new Set(s.players.map(p => p.id)), 2_000), /kamida 6/);
});

test('starting a round drops disconnected lobby seats and uses six or more connected players', () => {
  const s = makePlayers(['mafia', 'mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  const online = new Set(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
  assert.equal(G.start(s, online, 2_000), null);
  assert.equal(s.players.length, 6);
  assert.equal(s.players.some(p => p.id === 'p7'), false);
});

test('start assigns one secret role to every player and enters reveal phase', () => {
  const s = makePlayers(['citizen', 'citizen', 'citizen', 'citizen', 'citizen', 'citizen']);
  assert.equal(G.start(s, new Set(s.players.map(p => p.id)), 2_000), null);
  assert.equal(s.phase, 'reveal');
  assert.equal(s.players.every(p => G.ROLES[p.role]), true);
  assert.equal(s.players.every(p => p.alive), true);
  assert.equal(s.g.deadline, 2_000 + G.durations.reveal);
});

test('public player view hides living players’ roles', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  const v = G.view(s, 'p1', new Set(s.players.map(p => p.id)));
  assert.ok(v.players.every(p => p.role === null));
});

test('each player view reveals only that player’s own role', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  const mafiaView = G.view(s, 'p1', new Set(s.players.map(p => p.id)));
  const townView = G.view(s, 'p2', new Set(s.players.map(p => p.id)));
  assert.equal(mafiaView.role, 'mafia');
  assert.equal(townView.role, 'sheriff');
  assert.ok(mafiaView.players.every(p => p.role === null));
});

test('mafia members see their living teammates privately', () => {
  const s = makePlayers(['don', 'mafia', 'sheriff', 'doctor', 'citizen', 'citizen']);
  const v = G.view(s, 'p1', new Set(s.players.map(p => p.id)));
  assert.deepEqual(v.allies.map(p => p.id), ['p2']);
  assert.equal(G.view(s, 'p3', new Set()).allies.length, 0);
});

test('eliminated roles and all roles at game end are revealed', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.players[0].alive = false;
  assert.equal(G.view(s, 'p2', new Set()).players[0].role, 'mafia');
  s.phase = 'over';
  assert.equal(G.view(s, 'p2', new Set()).players[1].role, 'sheriff');
});

test('mafia cannot target another mafia member', () => {
  const s = night(['don', 'mafia', 'sheriff', 'doctor', 'citizen', 'citizen']);
  assert.match(G.action(s, 'p1', 'p2', 10_000), /o‘z jamoasiga/);
});

test('mafia cannot target itself', () => {
  const s = night(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  assert.match(G.action(s, 'p1', 'p1', 10_000), /O‘zingizni/);
});

test('citizen cannot submit a night action', () => {
  const s = night(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  assert.match(G.action(s, 'p4', 'p5', 10_000), /maxfiy harakat/);
});

test('night action rejects dead players and invalid targets', () => {
  const s = night(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.players[4].alive = false;
  assert.match(G.action(s, 'p1', 'p5', 10_000), /o‘yinda emas/);
});

test('doctor may protect self or another living player', () => {
  const s = night(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  assert.equal(G.action(s, 'p3', 'p3', 10_000), null);
  assert.equal(s.g.doctorTarget, 'p3');
});

test('doctor cannot protect the same person two nights in a row', () => {
  const s = night(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen'], { lastSaved: 'p4' });
  assert.match(G.action(s, 'p3', 'p4', 10_000), /ketma-ket ikki kecha/);
});

test('sheriff cannot inspect self', () => {
  const s = night(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  assert.match(G.action(s, 'p2', 'p2', 10_000), /O‘zingizni/);
});

test('mafia, doctor and sheriff actions resolve the night once complete', () => {
  const s = night(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  assert.equal(G.action(s, 'p1', 'p4', 10_000), null);
  assert.equal(s.phase, 'night');
  assert.equal(G.action(s, 'p2', 'p1', 10_100), null);
  assert.equal(s.phase, 'night');
  assert.equal(G.action(s, 'p3', 'p5', 10_200), null);
  assert.equal(s.phase, 'nightResult');
  assert.equal(s.players.find(p => p.id === 'p4').alive, false);
});

test('doctor successfully protects the mafia target', () => {
  const s = night(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  G.action(s, 'p1', 'p4', 10_000);
  G.action(s, 'p2', 'p5', 10_000);
  G.action(s, 'p3', 'p4', 10_000);
  assert.equal(s.phase, 'nightResult');
  assert.equal(s.players.find(p => p.id === 'p4').alive, true);
  assert.equal(s.event.quiet, true);
});

test('sheriff receives a private result without exposing it to other players', () => {
  const s = night(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  G.action(s, 'p1', 'p4', 10_000);
  G.action(s, 'p2', 'p1', 10_000);
  G.action(s, 'p3', 'p5', 10_000);
  const sheriffView = G.view(s, 'p2', new Set());
  const citizenView = G.view(s, 'p4', new Set());
  assert.equal(sheriffView.notes.at(-1).result, 'mafia');
  assert.equal(citizenView.notes.length, 0);
  assert.equal(citizenView.players.find(p => p.id === 'p1').role, null);
});

test('Sheriff identifies Don as mafia', () => {
  const s = night(['don', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  G.action(s, 'p1', 'p4', 10_000);
  G.action(s, 'p2', 'p1', 10_000);
  G.action(s, 'p3', 'p5', 10_000);
  assert.equal(s.players[1].notes[0].result, 'mafia');
});

test('night tie produces no elimination', () => {
  const s = night(['don', 'mafia', 'mafia', 'mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen', 'citizen', 'citizen', 'citizen']);
  G.action(s, 'p1', 'p7', 10_000);
  G.action(s, 'p2', 'p8', 10_000);
  G.action(s, 'p3', 'p7', 10_000);
  G.action(s, 'p4', 'p8', 10_000);
  G.action(s, 'p5', 'p9', 10_000);
  G.action(s, 'p6', 'p10', 10_000);
  assert.equal(s.phase, 'nightResult');
  assert.equal(s.event.eliminated, null);
});

test('night timeout advances even when special roles do not act', () => {
  const s = night(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  G.advance(s, s.g.deadline + 1);
  assert.equal(s.phase, 'nightResult');
  assert.equal(s.event.eliminated, null);
});

test('day discussion can be ended only by the host', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.phase = 'day'; s.g = { day: 1, deadline: 99_000, votes: {} };
  assert.match(G.endDiscussion(s, 'p2', 10_000), /xona egasi/);
  assert.equal(G.endDiscussion(s, 'p1', 10_000), null);
  assert.equal(s.phase, 'vote');
});

test('players cannot vote for themselves or eliminated players', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.phase = 'vote'; s.g = { day: 1, deadline: 99_000, votes: {} };
  assert.match(G.vote(s, 'p1', 'p1', 10_000), /tanlab bo‘lmaydi/);
  s.players[2].alive = false;
  assert.match(G.vote(s, 'p1', 'p3', 10_000), /tanlab bo‘lmaydi/);
});

test('abstain is accepted as a valid ballot', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.phase = 'vote'; s.g = { day: 1, deadline: 99_000, votes: {} };
  assert.equal(G.vote(s, 'p1', 'abstain', 10_000), null);
  assert.equal(s.g.votes.p1, 'abstain');
});

test('a player may submit only one vote', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.phase = 'vote'; s.g = { day: 1, deadline: 99_000, votes: {} };
  G.vote(s, 'p1', 'abstain', 10_000);
  assert.match(G.vote(s, 'p1', 'p2', 10_100), /allaqachon/);
});

test('simple majority is required to expel a player', () => {
  const s = makePlayers(['mafia', 'mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.phase = 'vote'; s.g = { day: 1, deadline: 99_000, votes: {} };
  for (const [voter, target] of [['p1','p2'],['p2','p1'],['p3','p1'],['p4','p1'],['p5','p1'],['p6','p2'],['p7','p2']]) G.vote(s, voter, target, 10_000);
  assert.equal(s.phase, 'exileResult');
  assert.equal(s.players[0].alive, false);
  assert.equal(s.event.eliminated, 'p1');
  assert.equal(s.event.threshold, 4);
});

test('tied day vote eliminates nobody', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.phase = 'vote'; s.g = { day: 1, deadline: 99_000, votes: {} };
  for (const [voter, target] of [['p1','p2'],['p2','p1'],['p3','p2'],['p4','p1'],['p5','p2'],['p6','p1']]) G.vote(s, voter, target, 10_000);
  assert.equal(s.phase, 'exileResult');
  assert.equal(s.event.eliminated, null);
  assert.equal(s.players.every(p => p.alive), true);
});

test('vote deadline resolves all ballots cast before timeout', () => {
  const s = makePlayers(['mafia', 'mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.phase = 'vote'; s.g = { day: 1, deadline: 10_000, votes: { p1: 'p2', p2: 'p1', p3: 'p1', p4: 'p1', p5: 'p1' } };
  G.advance(s, 10_001);
  assert.equal(s.phase, 'exileResult');
  assert.equal(s.players[0].alive, false);
});

test('town wins when the last mafia player is eliminated', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.players[0].alive = false;
  assert.equal(G.start(s, new Set(s.players.map(p => p.id)), 20_000), null);
  // Force a known round end state for the faction condition.
  s.players.forEach(p => { p.role = 'citizen'; p.alive = true; });
  s.players[0].role = 'mafia';
  s.players[0].alive = false;
  s.phase = 'night'; s.g = { day: 1, night: 1, deadline: 90_000, mafiaVotes: {}, doctorTarget: 'p2', sheriffTarget: 'p3', votes: {}, lastSaved: null, nightOutcome: null, voteOutcome: null };
  // With no living mafia left, the winner is settled by the night check.
  G.advance(s, s.g.deadline + 1);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'town');
});

test('mafia wins at parity with the town', () => {
  const s = makePlayers(['mafia', 'mafia', 'sheriff', 'doctor', 'citizen', 'citizen']);
  s.players[2].alive = false; s.players[3].alive = false;
  s.phase = 'night'; s.g = { day: 2, night: 3, deadline: 10_000, mafiaVotes: {}, doctorTarget: null, sheriffTarget: null, votes: {}, lastSaved: null, nightOutcome: null, voteOutcome: null };
  G.advance(s, 10_001);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'mafia');
});

test('winner score increments for the winning faction', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.players[0].alive = false;
  // Force the town victory check through an expired night.
  s.phase = 'night'; s.g = { day: 1, night: 1, deadline: 1_000, mafiaVotes: {}, doctorTarget: null, sheriffTarget: null, votes: {}, lastSaved: null, nightOutcome: null, voteOutcome: null };
  G.advance(s, 1_001);
  assert.equal(s.winner, 'town');
  assert.equal(s.players.filter(p => p.role !== 'mafia').every(p => p.wins === 1), true);
  assert.equal(s.players[0].wins, 0);
});

test('phase timer progresses reveal → night → dawn → day → vote → next night', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  G.start(s, new Set(s.players.map(p => p.id)), 1_000);
  G.advance(s, s.g.deadline + 1);
  assert.equal(s.phase, 'night');
  G.advance(s, s.g.deadline + 1);
  assert.equal(s.phase, 'nightResult');
  G.advance(s, s.g.deadline + 1);
  assert.equal(s.phase, 'day');
  G.advance(s, s.g.deadline + 1);
  assert.equal(s.phase, 'vote');
  G.advance(s, s.g.deadline + 1);
  assert.equal(s.phase, 'exileResult');
  G.advance(s, s.g.deadline + 1);
  assert.equal(s.phase, 'night');
  assert.equal(s.g.night, 2);
});

test('dead players cannot submit actions or votes', () => {
  const s = night(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.players[1].alive = false;
  assert.match(G.action(s, 'p2', 'p4', 10_000), /o‘yinda emas/);
  s.phase = 'vote'; s.g.votes = {};
  assert.match(G.vote(s, 'p2', 'p4', 10_000), /Faqat tirik/);
});


test('public day chat is visible to living players only', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.phase = 'day';
  s.chat = [];
  assert.equal(G.sendChat(s, 'p4', 'Menimcha p2 shubhali', 11_000), null);
  assert.equal(G.view(s, 'p1', new Set()).chat.length, 1);
  s.players[3].alive = false;
  assert.equal(G.view(s, 'p4', new Set()).chat.length, 0);
  assert.match(G.sendChat(s, 'p4', 'Yana bir xabar', 11_100), /chiqqan/);
});

test('mafia night chat is private to the living mafia team', () => {
  const s = night(['don', 'mafia', 'sheriff', 'doctor', 'citizen', 'citizen']);
  s.chat = [];
  assert.equal(G.sendChat(s, 'p1', 'p6 ni tekshiramiz', 12_000), null);
  assert.equal(G.view(s, 'p2', new Set()).chat.length, 1);
  assert.equal(G.view(s, 'p3', new Set()).chat.length, 0);
  s.players[1].alive = false;
  assert.equal(G.view(s, 'p2', new Set()).chat.length, 0);
});

test('chat is disabled outside day discussion or mafia night', () => {
  const s = night(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.chat = [];
  assert.match(G.sendChat(s, 'p2', 'Tekshiruv bor', 13_000), /yopiq/);
  s.phase = 'vote';
  assert.match(G.sendChat(s, 'p1', 'Ovoz bering', 13_100), /yopiq/);
});

test('chat strips control characters, trims content and caps message length', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.phase = 'day';
  s.chat = [];
  assert.equal(G.sendChat(s, 'p4', '  Hello\n  city\u0000!  ' + 'x'.repeat(240), 14_000), null);
  assert.equal(s.chat[0].text.length, 180);
  assert.equal(s.chat[0].text.startsWith('Hello city !'), true);
});


test('submitting a secret night action does not expose the actor role in public state', () => {
  const s = night(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  G.action(s, 'p1', 'p4', 10_000);
  const publicView = G.view(s, 'p4', new Set());
  assert.deepEqual(publicView.event, { type: 'actionSent' });
  assert.equal('nightDone' in publicView.g, false);
  assert.equal(publicView.players.find(p => p.id === 'p1').role, null);
});

test('night chat messages never appear in the sheriff view', () => {
  const s = night(['don', 'mafia', 'sheriff', 'doctor', 'citizen', 'citizen']);
  s.chat = [];
  G.sendChat(s, 'p1', 'Maxfiy nishon', 15_000);
  assert.equal(G.view(s, 'p3', new Set()).chat.length, 0);
  assert.equal(G.view(s, 'p1', new Set()).chat.length, 1);
});


test('Sheriff completes a submitted investigation even if eliminated during that night', () => {
  const s = night(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  G.action(s, 'p1', 'p2', 10_000);
  G.action(s, 'p2', 'p1', 10_000);
  G.action(s, 'p3', 'p5', 10_000);
  assert.equal(s.players[1].alive, false);
  assert.equal(s.players[1].notes[0].result, 'mafia');
});

test('chat messages have a short per-player cooldown', () => {
  const s = makePlayers(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  s.phase = 'day'; s.chat = [];
  assert.equal(G.sendChat(s, 'p4', 'Birinchi xabar', 20_000), null);
  assert.match(G.sendChat(s, 'p4', 'Juda tez ikkinchi xabar', 20_500), /biroz kuting/);
  assert.equal(G.sendChat(s, 'p4', 'Ikkinchi xabar', 20_700), null);
});


test('starting a round still requires six connected players after dropping offline seats', () => {
  const s = makePlayers(['mafia', 'mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen']);
  const online = new Set(['p1', 'p2', 'p3', 'p4', 'p5']);
  assert.match(G.start(s, online, 2_000), /kamida 6/);
  assert.equal(s.players.length, 7);
  assert.equal(s.phase, 'lobby');
});

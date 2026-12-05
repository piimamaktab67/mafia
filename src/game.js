// MAFIA — server-authoritative social deduction game.
// All secret roles and night actions stay on the server; view() only exposes
// information the requesting player is allowed to see.

export const AVATARS = ['🦊', '🐺', '🦉', '🐈‍⬛', '🦌', '🦝', '🐻', '🦚', '🐯', '🦇', '🦢', '🐍'];
export const ROLES = Object.freeze({
  don: { team: 'mafia', label: 'Don', icon: '♛' },
  mafia: { team: 'mafia', label: 'Mafiya', icon: '♠' },
  sheriff: { team: 'town', label: 'Sherif', icon: '⌕' },
  doctor: { team: 'town', label: 'Doktor', icon: '✚' },
  citizen: { team: 'town', label: 'Tinch aholi', icon: '✦' }
});

const DAY_MS = 90_000;
const VOTE_MS = 40_000;
const NIGHT_MS = 45_000;
const REVEAL_MS = 13_000;
const RESULT_MS = 7_000;

const isMafia = role => role === 'mafia' || role === 'don';
const player = (s, id) => s.players.find(p => p.id === id);
const alivePlayers = s => s.players.filter(p => p.alive);
const aliveMafia = s => s.players.filter(p => p.alive && isMafia(p.role));
const aliveRole = (s, role) => s.players.find(p => p.alive && p.role === role);
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key);

const randomInt = max => {
  const range = 0x1_0000_0000;
  const limit = range - (range % max);
  const value = new Uint32Array(1);
  do crypto.getRandomValues(value); while (value[0] >= limit);
  return value[0] % max;
};

const shuffle = items => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

export const create = (code, now = Date.now()) => ({
  code,
  phase: 'lobby',
  host: null,
  players: [],
  round: 0,
  winner: null,
  g: null,
  event: { type: 'lobby' },
  chat: [],
  seq: 0,
  createdAt: now,
  emptySince: now
});

export const getPlayer = player;
export const isMafiaRole = isMafia;

export const roleLayout = count => {
  if (!Number.isInteger(count) || count < 6 || count > 12) return null;
  const roles = ['sheriff', 'doctor'];
  if (count === 6) roles.push('mafia');
  else if (count <= 9) roles.push('mafia', 'mafia');
  else if (count <= 11) roles.push('don', 'mafia', 'mafia');
  else roles.push('don', 'mafia', 'mafia', 'mafia');
  while (roles.length < count) roles.push('citizen');
  return roles;
};

export const start = (s, online, now = Date.now()) => {
  if (s.phase !== 'lobby' && s.phase !== 'over') return 'Hozir yangi raund boshlanmaydi';
  // Only connected participants enter a new round. Stale disconnected seats are
  // dropped here so one abandoned browser cannot block the next game.
  const activePlayers = online instanceof Set
    ? s.players.filter(p => online.has(p.id))
    : s.players.slice(0, Math.max(0, Number(online) || 0));
  if (activePlayers.length < 6 || activePlayers.length > 12) return 'Boshlash uchun kamida 6 nafar o‘yinchi onlayn bo‘lishi kerak';
  s.players = activePlayers;
  if (!s.players.some(p => p.id === s.host)) s.host = s.players[0].id;

  const roles = shuffle(roleLayout(s.players.length));
  const order = shuffle(s.players.map(p => p.id));
  const roleById = new Map(order.map((id, i) => [id, roles[i]]));
  for (const p of s.players) {
    p.role = roleById.get(p.id);
    p.alive = true;
    p.notes = [];
  }

  s.round++;
  s.phase = 'reveal';
  s.winner = null;
  s.g = {
    day: 0,
    night: 0,
    deadline: now + REVEAL_MS,
    mafiaVotes: {},
    doctorTarget: null,
    sheriffTarget: null,
    votes: {},
    lastSaved: null,
    nightOutcome: null,
    voteOutcome: null
  };
  s.chat = [];
  s.event = { type: 'start', round: s.round };
  return null;
};

const mafiaCounts = s => {
  const living = alivePlayers(s);
  const mafia = living.filter(p => isMafia(p.role)).length;
  return { mafia, town: living.length - mafia };
};

const finish = (s, winner, event = {}) => {
  s.phase = 'over';
  s.winner = winner;
  s.g.deadline = null;
  for (const p of s.players) {
    if ((winner === 'mafia' && isMafia(p.role)) || (winner === 'town' && !isMafia(p.role))) p.wins++;
  }
  s.event = { type: 'over', winner, ...event };
};

const checkWinner = (s, event = {}) => {
  const { mafia, town } = mafiaCounts(s);
  if (mafia === 0) {
    finish(s, 'town', event);
    return true;
  }
  if (mafia >= town) {
    finish(s, 'mafia', event);
    return true;
  }
  return false;
};

const beginNight = (s, now) => {
  s.phase = 'night';
  s.g.night++;
  s.g.deadline = now + NIGHT_MS;
  s.g.mafiaVotes = {};
  s.g.doctorTarget = null;
  s.g.sheriffTarget = null;
  s.g.votes = {};
  s.event = { type: 'nightStart', night: s.g.night };
};

const beginDay = (s, now) => {
  s.phase = 'day';
  s.g.day++;
  s.g.deadline = now + DAY_MS;
  s.g.votes = {};
  s.event = { type: 'dayStart', day: s.g.day, outcome: s.g.nightOutcome };
};

const beginVote = (s, now) => {
  s.phase = 'vote';
  s.g.deadline = now + VOTE_MS;
  s.g.votes = {};
  s.event = { type: 'voteStart', day: s.g.day };
};

const countNightActions = s => {
  const mafias = aliveMafia(s);
  const doctor = aliveRole(s, 'doctor');
  const sheriff = aliveRole(s, 'sheriff');
  return {
    mafia: mafias.every(p => own(s.g.mafiaVotes, p.id)),
    doctor: !doctor || s.g.doctorTarget !== null,
    sheriff: !sheriff || s.g.sheriffTarget !== null
  };
};

const nightComplete = s => {
  const done = countNightActions(s);
  return done.mafia && done.doctor && done.sheriff;
};

const resolveNight = (s, now) => {
  if (s.phase !== 'night') return false;
  const tally = new Map();
  for (const target of Object.values(s.g.mafiaVotes)) {
    if (target && player(s, target)?.alive) tally.set(target, (tally.get(target) || 0) + 1);
  }
  const ranked = [...tally.entries()].sort((a, b) => b[1] - a[1]);
  const tied = ranked.length > 1 && ranked[0][1] === ranked[1][1];
  const targetId = ranked.length && !tied ? ranked[0][0] : null;
  const savedId = s.g.doctorTarget;
  const victim = targetId && targetId !== savedId ? player(s, targetId) : null;
  if (victim) victim.alive = false;

  // A Sheriff who is eliminated on the same night still completes the already submitted check.
  const sheriff = s.players.find(p => p.role === 'sheriff');
  if (sheriff && s.g.sheriffTarget) {
    const checked = player(s, s.g.sheriffTarget);
    if (checked) {
      sheriff.notes.push({
        night: s.g.night,
        name: checked.name,
        result: isMafia(checked.role) ? 'mafia' : 'town'
      });
      sheriff.notes = sheriff.notes.slice(-8);
    }
  }

  s.g.lastSaved = savedId;
  s.g.nightOutcome = victim
    ? { eliminated: victim.id, peaceful: false }
    : { eliminated: null, peaceful: true };

  const event = {
    type: 'nightResult',
    night: s.g.night,
    eliminated: victim?.id || null,
    quiet: !victim
  };
  if (checkWinner(s, event)) return true;
  s.phase = 'nightResult';
  s.g.deadline = now + RESULT_MS;
  s.event = event;
  return true;
};

const resolveVote = (s, now) => {
  if (s.phase !== 'vote') return false;
  const living = alivePlayers(s);
  const tally = new Map();
  for (const target of Object.values(s.g.votes)) {
    if (target !== 'abstain' && player(s, target)?.alive) tally.set(target, (tally.get(target) || 0) + 1);
  }
  const ranked = [...tally.entries()].sort((a, b) => b[1] - a[1]);
  const tie = ranked.length > 1 && ranked[0][1] === ranked[1][1];
  const top = ranked[0];
  const threshold = Math.floor(living.length / 2) + 1;
  const expelled = top && !tie && top[1] >= threshold ? player(s, top[0]) : null;
  if (expelled) expelled.alive = false;

  s.g.voteOutcome = {
    eliminated: expelled?.id || null,
    votes: top && !tie ? top[1] : 0,
    threshold,
    tie: !!tie,
    noMajority: !expelled
  };
  const event = { type: 'voteResult', ...s.g.voteOutcome };
  if (checkWinner(s, event)) return true;
  s.phase = 'exileResult';
  s.g.deadline = now + RESULT_MS;
  s.event = event;
  return true;
};

export const action = (s, pid, targetId, now = Date.now()) => {
  if (s.phase !== 'night') return 'Maxfiy harakat faqat tunda bajariladi';
  const actor = player(s, pid);
  const target = player(s, targetId);
  if (!actor?.alive || !target?.alive) return 'Bu o‘yinchi endi o‘yinda emas';
  if (actor.id === target.id && actor.role !== 'doctor') return 'O‘zingizni nishon qilib tanlay olmaysiz';

  if (isMafia(actor.role)) {
    if (isMafia(target.role)) return 'Mafiya o‘z jamoasiga hujum qilmaydi';
    if (own(s.g.mafiaVotes, pid)) return 'Sizning tungi ovozingiz allaqachon qabul qilingan';
    s.g.mafiaVotes[pid] = targetId;
  } else if (actor.role === 'doctor') {
    if (s.g.doctorTarget !== null) return 'Doktor himoya tanlovini allaqachon yuborgan';
    if (targetId === s.g.lastSaved) return 'Bir o‘yinchini ketma-ket ikki kecha himoya qilib bo‘lmaydi';
    s.g.doctorTarget = targetId;
  } else if (actor.role === 'sheriff') {
    if (s.g.sheriffTarget !== null) return 'Sherif tekshiruvini allaqachon yuborgan';
    if (targetId === pid) return 'Sherif o‘zini tekshira olmaydi';
    s.g.sheriffTarget = targetId;
  } else {
    return 'Sizda bu tunda maxfiy harakat yo‘q';
  }

  // Never publish which special role has already acted: that would identify the role.
  s.event = { type: 'actionSent' };
  if (nightComplete(s)) resolveNight(s, now);
  return null;
};

export const endDiscussion = (s, pid, now = Date.now()) => {
  if (s.phase !== 'day') return 'Hozir muhokama bosqichi emas';
  if (pid !== s.host) return 'Ovoz berishni faqat xona egasi boshlashi mumkin';
  beginVote(s, now);
  return null;
};

export const vote = (s, pid, targetId, now = Date.now()) => {
  if (s.phase !== 'vote') return 'Hozir ovoz berish bosqichi emas';
  const voter = player(s, pid);
  if (!voter?.alive) return 'Faqat tirik o‘yinchilar ovoz bera oladi';
  if (own(s.g.votes, pid)) return 'Ovozingiz allaqachon qabul qilingan';
  if (targetId !== 'abstain') {
    const target = player(s, targetId);
    if (!target?.alive || target.id === pid) return 'Bu o‘yinchini tanlab bo‘lmaydi';
  }
  s.g.votes[pid] = targetId;
  s.event = { type: 'voteSubmitted' };
  if (alivePlayers(s).every(p => own(s.g.votes, p.id))) resolveVote(s, now);
  return null;
};

export const advance = (s, now = Date.now()) => {
  // Handle overdue transitions safely after a sleeping/restarted Durable Object.
  for (let i = 0; i < 6; i++) {
    if (!s.g?.deadline || s.g.deadline > now || s.phase === 'over' || s.phase === 'lobby') break;
    if (s.phase === 'reveal') beginNight(s, now);
    else if (s.phase === 'night') resolveNight(s, now);
    else if (s.phase === 'nightResult') beginDay(s, now);
    else if (s.phase === 'day') beginVote(s, now);
    else if (s.phase === 'vote') resolveVote(s, now);
    else if (s.phase === 'exileResult') beginNight(s, now);
    else break;
  }
};


export const sendChat = (s, pid, rawText, now = Date.now()) => {
  const p = player(s, pid);
  if (!p?.alive) return 'O‘yindan chiqqan o‘yinchi chatga yozolmaydi';
  let scope;
  if (s.phase === 'day') scope = 'public';
  else if (s.phase === 'night' && isMafia(p.role)) scope = 'mafia';
  else return 'Chat bu bosqichda yopiq';
  const text = String(rawText || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  if (!text) return 'Bo‘sh xabar yuborib bo‘lmaydi';
  const previous = [...(s.chat || [])].reverse().find(message => message.player === pid && message.scope === scope);
  if (previous && now - previous.at < 650) return 'Yana xabar yuborishdan oldin biroz kuting';
  s.chat.push({
    id: crypto.randomUUID().slice(0, 8),
    player: p.id,
    name: p.name,
    av: p.av,
    scope,
    text,
    at: now
  });
  s.chat = s.chat.slice(-100);
  return null;
};

export const view = (s, pid, online) => {
  const me = player(s, pid);
  if (!me) return null;
  const g = s.g;
  const mafiaTeam = me.role && isMafia(me.role)
    ? s.players.filter(p => p.id !== me.id && p.alive && isMafia(p.role)).map(p => ({ id: p.id, name: p.name, av: p.av, role: p.role }))
    : [];
  const ownDone = !!(g && (
    (isMafia(me.role) && own(g.mafiaVotes, me.id)) ||
    (me.role === 'doctor' && g.doctorTarget !== null) ||
    (me.role === 'sheriff' && g.sheriffTarget !== null) ||
    own(g.votes, me.id)
  ));
  const votesCount = g ? Object.keys(g.votes || {}).length : 0;
  return {
    t: 'st',
    seq: s.seq,
    code: s.code,
    phase: s.phase,
    host: s.host,
    me: me.id,
    round: s.round,
    winner: s.winner,
    event: s.event,
    role: me.role,
    allies: mafiaTeam,
    notes: me.notes || [],
    chat: (s.chat || []).filter(message => message.scope === 'public' ? s.phase === 'day' && me.alive : message.scope === 'mafia' && s.phase === 'night' && me.alive && isMafia(me.role)).slice(-28),
    forbiddenSaveTarget: me.role === 'doctor' ? g?.lastSaved || null : null,
    ownDone,
    players: s.players.map(p => ({
      id: p.id,
      name: p.name,
      av: p.av,
      alive: p.alive,
      on: online.has(p.id),
      wins: p.wins,
      role: (!p.alive || s.phase === 'over') ? p.role : null,
      voted: s.phase === 'vote' ? own(g?.votes, p.id) : false
    })),
    g: g ? {
      day: g.day,
      night: g.night,
      deadline: g.deadline,
      votesCount,
      aliveCount: alivePlayers(s).length,
      nightOutcome: g.nightOutcome,
      voteOutcome: g.voteOutcome
    } : null
  };
};

export const durations = Object.freeze({
  reveal: REVEAL_MS,
  night: NIGHT_MS,
  day: DAY_MS,
  vote: VOTE_MS,
  result: RESULT_MS
});

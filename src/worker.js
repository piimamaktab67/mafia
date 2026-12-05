import { DurableObject } from 'cloudflare:workers';
import * as G from './game.js';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const ROOM_TTL = 12 * 60 * 60 * 1000;

const makeCode = () => {
  const result = [];
  const limit = 256 - (256 % ALPHABET.length);
  while (result.length < 4) {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte < limit) result.push(ALPHABET[byte % ALPHABET.length]);
      if (result.length === 4) break;
    }
  }
  return result.join('');
};
const getRoom = (env, code) => env.ROOM.get(env.ROOM.idFromName(code));

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/api\/(ws|has)\/([A-Z]{4})$/);

    if (url.pathname === '/api/new') {
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = makeCode();
        if (await getRoom(env, code).make(code)) return Response.json({ code });
      }
      return Response.json({ error: 'Xona yaratib bo‘lmadi. Qayta urinib ko‘ring.' }, { status: 503 });
    }

    if (match && match[1] === 'has') {
      return Response.json({ ok: await getRoom(env, match[2]).has() });
    }

    if (match && match[1] === 'ws' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      return getRoom(env, match[2]).fetch(request);
    }

    return new Response('Not found', { status: 404 });
  }
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      this.s = (await ctx.storage.get('s')) || null;
      if (this.s) {
        if (!('emptySince' in this.s)) this.s.emptySince = Date.now();
        if (!('seq' in this.s)) this.s.seq = 0;
        await this.schedule();
      }
    });
  }

  async make(code) {
    if (this.s) return false;
    this.s = G.create(code);
    await this.save();
    await this.schedule();
    return true;
  }

  has() { return !!this.s; }
  save() { return this.ctx.storage.put('s', this.s); }

  online() {
    return new Set(this.ctx.getWebSockets()
      .filter(socket => socket.readyState === 1)
      .map(socket => (socket.deserializeAttachment() || {}).pid)
      .filter(Boolean));
  }

  async schedule() {
    if (!this.s) return;
    const times = [];
    if (this.s.g?.deadline) times.push(this.s.g.deadline);
    if (this.s.emptySince) times.push(this.s.emptySince + ROOM_TTL);
    if (times.length) await this.ctx.storage.setAlarm(Math.max(Date.now() + 500, Math.min(...times)));
  }

  pub() {
    const online = this.online();
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment();
      if (!attachment?.pid || socket.readyState !== 1) continue;
      try {
        socket.send(JSON.stringify(G.view(this.s, attachment.pid, online)));
      } catch { /* Connection may close between state check and send. */ }
    }
  }

  async fetch() {
    if (!this.s) return new Response('Xona topilmadi', { status: 404 });
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  fail(socket, message) {
    try { socket.send(JSON.stringify({ t: 'err', m: message })); } catch {}
  }

  async webSocketMessage(socket, raw) {
    let message;
    try {
      if (typeof raw !== 'string' || raw.length > 800) return;
      message = JSON.parse(raw);
    } catch { return; }

    const s = this.s;
    if (!s || !message || typeof message.t !== 'string') return;
    const attachment = socket.deserializeAttachment();
    let pid = attachment?.pid || null;
    let error = null;

    if (message.t === 'hi') {
      const token = typeof message.tok === 'string' ? message.tok.slice(0, 100) : '';
      if (token.length < 20) {
        this.fail(socket, 'Qayta kirish kaliti yaroqsiz. Sahifani yangilang.');
        return socket.close(4001, 'invalid token');
      }

      let p = s.players.find(item => item.tok === token);
      if (!p) {
        if (s.phase !== 'lobby' && s.phase !== 'over') {
          this.fail(socket, 'O‘yin boshlangan. Bu xonaga yangi o‘yinchi qo‘shib bo‘lmaydi.');
          return socket.close(4001, 'game started');
        }
        if (s.players.length >= 12) {
          this.fail(socket, 'Xona to‘la (12 kishigacha).');
          return socket.close(4001, 'full');
        }

        const cleanName = String(message.name || '')
          .replace(/[\u0000-\u001f\u007f]/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 16) || 'Mehmon';
        let name = cleanName;
        let suffix = 2;
        while (s.players.some(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
          name = `${cleanName.slice(0, 12)} ${suffix++}`;
        }

        p = {
          id: crypto.randomUUID().slice(0, 8),
          tok: token,
          name,
          av: G.AVATARS.includes(message.av) ? message.av : G.AVATARS[0],
          role: null,
          alive: true,
          wins: 0,
          notes: []
        };
        s.players.push(p);
        if (!s.host) s.host = p.id;
      }

      // A reconnect replaces the prior tab for the same participant token.
      for (const other of this.ctx.getWebSockets()) {
        const otherAttachment = other.deserializeAttachment();
        if (otherAttachment?.pid === p.id && other !== socket) {
          try { other.close(4000, 'replaced'); } catch {}
        }
      }
      socket.serializeAttachment({ pid: p.id });
      pid = p.id;
      s.emptySince = null;
      if (!this.online().has(s.host)) {
        const replacement = s.players.find(item => this.online().has(item.id));
        if (replacement) s.host = replacement.id;
      }
    } else if (!pid) {
      return;
    } else if (message.t === 'start') {
      if (pid === s.host) error = G.start(s, this.online(), Date.now());
    } else if (message.t === 'action') {
      error = G.action(s, pid, String(message.target || ''), Date.now());
    } else if (message.t === 'vote') {
      error = G.vote(s, pid, String(message.target || ''), Date.now());
    } else if (message.t === 'voteStart') {
      error = G.endDiscussion(s, pid, Date.now());
    } else if (message.t === 'chat') {
      error = G.sendChat(s, pid, message.text, Date.now());
    } else if (message.t === 'react') {
      const emote = Math.max(0, Math.min(5, Number(message.e) | 0));
      s.event = { type: 'react', player: pid, emote };
    } else {
      return;
    }

    if (error) return this.fail(socket, error);
    s.seq++;
    await this.save();
    this.pub();
    await this.schedule();
  }

  async webSocketClose(socket) {
    try { socket.close(); } catch {}
    if (!this.s) return;
    const online = this.online();
    if (this.s.host && !online.has(this.s.host)) {
      const replacement = this.s.players.find(p => online.has(p.id));
      if (replacement) this.s.host = replacement.id;
    }
    if (!online.size && !this.s.emptySince) this.s.emptySince = Date.now();
    this.s.seq++;
    await this.save();
    this.pub();
    await this.schedule();
  }

  async webSocketError() {
    if (this.s) this.pub();
  }

  async alarm() {
    if (!this.s) return;
    const now = Date.now();
    if (!this.online().size && !this.s.emptySince) {
      this.s.emptySince = now;
      await this.save();
    }
    if (this.s.emptySince && now >= this.s.emptySince + ROOM_TTL) {
      await this.ctx.storage.deleteAll();
      this.s = null;
      return;
    }
    const previousPhase = this.s.phase;
    G.advance(this.s, now);
    if (this.s.phase !== previousPhase || (this.s.g?.deadline && this.s.g.deadline <= now)) {
      this.s.seq++;
      await this.save();
      this.pub();
    }
    await this.schedule();
  }
}

import { normalizeChannel, RecentIds } from '../public/channel.js';
import { normalizeChat, preciseId } from './chat.js';
import { createTikTokConnection, LiveAdapter } from './connector.js';
import { classify, issue } from './errors.js';
import { randomUUID } from 'node:crypto';

const RETRY_SECONDS = [2, 5, 10, 20, 30];
const CONNECT_TIMEOUT = 30000;
const weakKeys = new WeakMap();

function windowFor(channel) {
  return { seen: new RecentIds(2048, 'tiktok:' + channel), stats: {
    input: 0, duplicate: 0, missing: 0, wrongRoom: 0, accepted: 0, sent: 0
  } };
}

// Mỗi socket sở hữu một phiên. Mỗi lần thử có một adapter riêng để cô lập cả
// các callback đến muộn từ lần kết nối trước của cùng một username.
export class LiveSession {
  #current = null;

  constructor({ send, createConnection = createTikTokConnection, authorize = () => ({}) }) {
    this.send = send;
    this.createConnection = createConnection;
    this.authorize = authorize;
  }

  track(enabled) {
    this.tracking = enabled === true;
    const session = this.#current;
    if (session && this.tracking) this.send('live:trace', { id: session.id, stats: session.stats });
  }

  resetWindow() {
    const session = this.#current;
    if (session) Object.assign(session, windowFor(session.channel));
  }

  start(request) {
    const id = request?.id;
    if (!Number.isSafeInteger(id) || id < 1) return;
    const channel = normalizeChannel(request.username);
    if (!channel) {
      this.send('live:state', { id, phase: 'error', issue: issue('INVALID_ID') });
      return;
    }
    if (this.#current?.channel === channel && this.#current.id === id) return;
    this.stop();
    this.#current = { id, channel, mode: request.mode, retryCount: 0, ...windowFor(channel) };
    this.#connect(this.#current);
  }

  stop() {
    const session = this.#current;
    if (!session) return;
    this.#current = null;
    clearTimeout(session.timer);
    return session.adapter?.close();
  }

  #status(session, phase, details = {}) {
    const { id, channel, retryCount } = session;
    this.send('live:state', { id, channel, phase, retryCount, ...details });
  }

  #fail(session, problem) {
    clearTimeout(session.timer);
    const { adapter } = session;
    session.adapter = null;
    adapter?.close();
    const retryIn = RETRY_SECONDS[session.retryCount];
    if (problem.retryable && retryIn) {
      this.#status(session, 'retrying', { issue: problem, retryIn });
      session.timer = setTimeout(() => {
        if (this.#current !== session) return;
        session.retryCount++;
        this.#connect(session);
      }, retryIn * 1000);
    } else {
      this.#current = null;
      this.#status(session, 'error', { issue: problem });
    }
  }

  async #connect(session) {
    this.#status(session, 'connecting');
    let adapter;
    let connected = false;
    let roomId;
    const pending = [];
    const active = () => this.#current === session && session.adapter === adapter;
    const deliver = chat => {
      // Tin chờ cũng phải qua kiểm tra này sau khi biết phòng chính thức.
      roomId ??= chat.roomId;
      chat.roomId ??= roomId;
      const { stats } = session;
      stats.input++;
      const weak = !chat.messageId || !chat.roomId;
      if (weak) stats.missing++;
      const trace = result => {
        if (this.tracking) this.send('live:trace', { id: session.id, stats, ref: chat.ref, weak,
          room: chat.roomId?.slice(-5), receivedAt: chat.receivedAt, result });
      };
      if (roomId && chat.roomId !== roomId) {
        stats.wrongRoom++;
        return trace('Server bỏ sai phòng');
      }
      if (!session.seen.accept(chat)) {
        stats.duplicate++;
        chat.ref = session.seen.reference(chat);
        return trace('Server bỏ trùng');
      }
      stats.accepted++;
      this.send('live:chat', { id: session.id, chat });
      stats.sent++;
      trace('Đã phát');
    };
    const fail = problem => {
      if (active()) this.#fail(session, problem);
    };
    const end = () => {
      if (!active()) return;
      this.stop();
      this.#status(session, 'ended');
    };

    try {
      const connection = this.createConnection(session.channel);
      adapter = new LiveAdapter(connection, {
        chat: data => {
          if (!active()) return;
          const chat = normalizeChat(data, roomId);
          if (!chat) return;
          if (!chat.messageId && !weakKeys.has(data)) weakKeys.set(data, 'w:' + randomUUID());
          chat.key = chat.messageId ? 'm:' + chat.messageId : weakKeys.get(data);
          chat.ref = randomUUID().slice(0, 8);
          if (connected) deliver(chat);
          else if (pending.length < 500) pending.push(chat);
        },
        end,
        disconnected: event => {
          if (!active()) return;
          if (/\b(?:stream|live|broadcast) (?:has )?(?:ended|finished)\b/i.test(event?.reason)) return end();
          const problem = classify(event);
          fail(problem.code === 'UNKNOWN' && (!event?.code || event.code === 1000)
            ? issue('NETWORK') : problem);
        },
        error: error => fail(classify(error))
      });
      session.adapter = adapter;
      session.timer = setTimeout(() => fail(issue('TIMEOUT')), CONNECT_TIMEOUT);
      const state = await adapter.connect();
      if (!active()) {
        await adapter.close();
        return;
      }
      if (!state?.isConnected) return fail(issue('UNKNOWN'));
      clearTimeout(session.timer);
      connected = true;
      roomId = preciseId(state.roomId);
      const permissions = this.authorize(session, roomId, state);
      this.#status(session, 'connected', { roomId, connectedAt: new Date().toISOString(), ...permissions });
      for (const chat of pending) deliver(chat);
      pending.length = 0;
    } catch (error) {
      if (this.#current === session && (!adapter || active())) this.#fail(session, classify(error));
    }
  }
}

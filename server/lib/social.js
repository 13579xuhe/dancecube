import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MAX_MESSAGES = 20000;
const MAX_CONTENT = 1000;
const MAX_NAME = 40;

function fail(status, message, code, extra = {}) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  Object.assign(err, extra);
  return err;
}

function cleanId(value) {
  return String(value ?? '').trim();
}

function validId(value) {
  return /^\d{3,}$/.test(value);
}

function cleanText(value, limit) {
  return String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, limit);
}

function cleanUser(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = cleanId(raw.id ?? raw.ID ?? raw.userId);
  if (!validId(id)) return null;
  const name = cleanText(raw.name ?? raw.UserName, MAX_NAME);
  const avatar = String(raw.avatar ?? raw.HeadimgURL ?? '').trim();
  return { id, name, avatar, updatedAt: Number(raw.updatedAt) || Date.now() };
}

function emptyState() {
  return { version: 1, users: {}, follows: {}, messages: [] };
}

/**
 * 本机社区社交数据：关注关系 + 私信。
 * 私信只在本工具用户之间生效，不会写入官方数据。
 *
 * 发送规则：
 * - 互相关注：无限发送；
 * - 未互关：对方回复后，才允许再发下一条；否则同一方只能先发一条。
 */
export class SocialStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.file = path.join(dataDir, 'social.json');
    this.state = this.load();
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (!raw || typeof raw !== 'object') return emptyState();
      const state = emptyState();

      if (raw.users && typeof raw.users === 'object') {
        for (const item of Object.values(raw.users)) {
          const user = cleanUser(item);
          if (user) state.users[user.id] = user;
        }
      }

      if (raw.follows && typeof raw.follows === 'object') {
        for (const [fromId, targets] of Object.entries(raw.follows)) {
          const from = cleanId(fromId);
          if (!validId(from) || !targets || typeof targets !== 'object') continue;
          for (const [toId, createdAt] of Object.entries(targets)) {
            const to = cleanId(toId);
            if (validId(to) && to !== from) {
              state.follows[from] = state.follows[from] || {};
              state.follows[from][to] = Number(createdAt) || Date.now();
            }
          }
        }
      }

      if (Array.isArray(raw.messages)) {
        state.messages = raw.messages
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const from = cleanId(item.from);
            const to = cleanId(item.to);
            const content = cleanText(item.content, MAX_CONTENT);
            if (!validId(from) || !validId(to) || from === to || !content) return null;
            return {
              id: String(item.id || crypto.randomUUID()),
              from,
              to,
              content,
              createdAt: Number(item.createdAt) || Date.now(),
              readAt: item.readAt ? Number(item.readAt) : null,
            };
          })
          .filter(Boolean)
          .sort((a, b) => a.createdAt - b.createdAt)
          .slice(-MAX_MESSAGES);
      }

      return state;
    } catch {
      return emptyState();
    }
  }

  save() {
    try {
      fs.mkdirSync(this.dataDir, { recursive: true });
      const tmp = `${this.file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('[私信] 写入失败:', err.message);
    }
  }

  getUser(userId) {
    return this.state.users[cleanId(userId)] || null;
  }

  touchUser(user) {
    const id = cleanId(user?.id);
    if (!validId(id)) return false;
    const current = this.state.users[id] || null;
    const name = cleanText(user?.name, MAX_NAME) || current?.name || '';
    const avatar = String(user?.avatar || '').trim() || current?.avatar || '';
    if (current && current.name === name && current.avatar === avatar) return false;
    this.state.users[id] = { id, name, avatar, updatedAt: Date.now() };
    return true;
  }

  relation(fromId, toId) {
    const from = cleanId(fromId);
    const to = cleanId(toId);
    const following = Boolean(this.state.follows[from]?.[to]);
    const followedBy = Boolean(this.state.follows[to]?.[from]);
    const followingCount = Object.keys(this.state.follows[from] || {}).length;
    const followerCount = Object.values(this.state.follows).filter((targets) => Boolean(targets?.[to])).length;
    return {
      following,
      followedBy,
      mutual: following && followedBy,
      followingCount,
      followerCount,
    };
  }

  follow(fromId, toId, targetMeta = {}, actorMeta = {}) {
    const from = cleanId(fromId);
    const to = cleanId(toId);
    if (!validId(from) || !validId(to)) throw fail(400, '玩家 ID 不正确', 'BAD_USER');
    if (from === to) throw fail(400, '不能关注自己', 'SELF_FOLLOW');
    let changed = this.touchUser({ id: from, ...actorMeta });
    if (this.touchUser({ id: to, ...targetMeta })) changed = true;
    this.state.follows[from] = this.state.follows[from] || {};
    if (!this.state.follows[from][to]) {
      this.state.follows[from][to] = Date.now();
      changed = true;
    }
    if (changed) this.save();
    return this.relation(from, to);
  }

  unfollow(fromId, toId) {
    const from = cleanId(fromId);
    const to = cleanId(toId);
    if (!validId(from) || !validId(to)) throw fail(400, '玩家 ID 不正确', 'BAD_USER');
    if (this.state.follows[from]?.[to]) {
      delete this.state.follows[from][to];
      if (!Object.keys(this.state.follows[from]).length) delete this.state.follows[from];
      this.save();
    }
    return this.relation(from, to);
  }

  messagesBetween(userId, peerId) {
    const me = cleanId(userId);
    const peer = cleanId(peerId);
    return this.state.messages
      .filter((item) => (item.from === me && item.to === peer) || (item.from === peer && item.to === me))
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  /**
   * 是否允许继续发送。
   * 未互关时，必须等对方回复后才能发送下一条；互关则不受限制。
   */
  permission(fromId, toId) {
    const from = cleanId(fromId);
    const to = cleanId(toId);
    const relation = this.relation(from, to);
    if (relation.mutual) {
      return {
        allowed: true,
        unlimited: true,
        reason: 'mutual',
        remaining: null,
        peerReplied: true,
        message: '互相关注，可无限发送',
      };
    }

    const list = this.messagesBetween(from, to);
    let lastMine = null;
    let lastPeer = null;
    let lastMineIndex = -1;
    let lastPeerIndex = -1;
    list.forEach((item, index) => {
      if (item.from === from) { lastMine = item; lastMineIndex = index; }
      if (item.from === to) { lastPeer = item; lastPeerIndex = index; }
    });
    const peerReplied = Boolean(lastPeer);

    if (!lastMine) {
      return {
        allowed: true,
        unlimited: false,
        reason: 'first',
        remaining: 1,
        peerReplied,
        message: '未互关：对方回复前只能发送一条',
      };
    }

    if (lastPeer && lastPeerIndex > lastMineIndex) {
      return {
        allowed: true,
        unlimited: false,
        reason: 'replied',
        remaining: 1,
        peerReplied: true,
        message: '对方已回复，可发送下一条',
      };
    }

    return {
      allowed: false,
      unlimited: false,
      reason: 'awaiting_reply',
      remaining: 0,
      peerReplied: false,
      message: '对方回复后才能继续发送',
    };
  }

  unread(userId) {
    const me = cleanId(userId);
    let total = 0;
    const byPeer = {};
    for (const item of this.state.messages) {
      if (item.to !== me || item.readAt) continue;
      total += 1;
      byPeer[item.from] = (byPeer[item.from] || 0) + 1;
    }
    return { total, byPeer };
  }

  markRead(userId, peerId) {
    const me = cleanId(userId);
    const peer = cleanId(peerId);
    let changed = false;
    const now = Date.now();
    for (const item of this.state.messages) {
      if (item.to === me && item.from === peer && !item.readAt) {
        item.readAt = now;
        changed = true;
      }
    }
    if (changed) this.save();
    return this.unread(me);
  }

  send(fromId, toId, content, peerMeta = {}, actorMeta = {}) {
    const from = cleanId(fromId);
    const to = cleanId(toId);
    if (!validId(from) || !validId(to)) throw fail(400, '玩家 ID 不正确', 'BAD_USER');
    if (from === to) throw fail(400, '不能给自己发私信', 'SELF_MESSAGE');
    const permission = this.permission(from, to);
    if (!permission.allowed) {
      throw fail(403, permission.message || '对方回复后才能继续发送', 'DM_LIMIT', { permission });
    }
    const text = cleanText(content, MAX_CONTENT);
    if (!text) throw fail(400, '私信内容不能为空', 'EMPTY_MESSAGE');

    this.touchUser({ id: from, ...actorMeta });
    this.touchUser({ id: to, ...peerMeta });

    const message = {
      id: crypto.randomUUID(),
      from,
      to,
      content: text,
      createdAt: Date.now(),
      readAt: null,
    };
    this.state.messages.push(message);
    if (this.state.messages.length > MAX_MESSAGES) {
      this.state.messages = this.state.messages
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(-MAX_MESSAGES);
    }
    this.save();

    return {
      message,
      permission: this.permission(from, to),
      unread: this.unread(from),
      peer: this.getUser(to) || { id: to, name: '', avatar: '' },
    };
  }

  threads(userId) {
    const me = cleanId(userId);
    const map = new Map();
    for (const item of this.state.messages) {
      const peer = item.from === me ? item.to : item.to === me ? item.from : null;
      if (!peer) continue;
      let thread = map.get(peer);
      if (!thread) {
        thread = { peerId: peer, lastMessage: null, unread: 0, count: 0 };
        map.set(peer, thread);
      }
      thread.count += 1;
      if (!thread.lastMessage || item.createdAt > thread.lastMessage.createdAt) {
        thread.lastMessage = item;
      }
      if (item.to === me && !item.readAt) thread.unread += 1;
    }

    const threads = [...map.values()].map((thread) => {
      const user = this.getUser(thread.peerId) || { id: thread.peerId, name: '', avatar: '' };
      return {
        ...thread,
        user,
        relation: this.relation(me, thread.peerId),
        permission: this.permission(me, thread.peerId),
      };
    });
    threads.sort((a, b) => (b.lastMessage?.createdAt || 0) - (a.lastMessage?.createdAt || 0));
    return threads;
  }
}

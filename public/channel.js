export function normalizeChannel(input) {
  if (typeof input !== 'string') return null;
  const id = input.trim().replace(/^@/, '');
  if (!/^[a-z0-9._]{1,24}$/i.test(id) || id.endsWith('.')) return null;
  return id.toLowerCase();
}

// Giữ cả ở tab để còn nhận ra tin lặp sau khi socket web được tạo lại.
export class RecentIds {
  #keys = new Map();

  constructor(limit = 2048, scope = 'tiktok') {
    this.limit = limit;
    this.scope = scope;
  }

  reference({roomId,messageId}) {
    return this.#keys.get(this.scope + ':' + roomId + ':' + messageId);
  }

  accept({ roomId, messageId, ref }) {
    if (!roomId || !messageId) return true;
    const key = this.scope + ':' + roomId + ':' + messageId;
    if (this.#keys.has(key)) return false;
    this.#keys.set(key,ref);
    if (this.#keys.size > this.limit) this.#keys.delete(this.#keys.keys().next().value);
    return true;
  }
}

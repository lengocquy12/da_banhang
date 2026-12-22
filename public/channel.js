export function normalizeChannel(input) {
  if (typeof input !== 'string') return null;
  const id = input.trim().replace(/^@/, '');
  if (!/^[a-z0-9._]{1,24}$/i.test(id) || id.endsWith('.')) return null;
  return id.toLowerCase();
}

// Giữ cả ở tab để còn nhận ra tin lặp sau khi socket web được tạo lại.
export class RecentIds {
  #keys = new Set();

  constructor(limit = 2048) {
    this.limit = limit;
  }

  accept({ roomId, messageId }) {
    if (!roomId || !messageId) return true;
    const key = roomId + ':' + messageId;
    if (this.#keys.has(key)) return false;
    this.#keys.add(key);
    if (this.#keys.size > this.limit) this.#keys.delete(this.#keys.values().next().value);
    return true;
  }
}

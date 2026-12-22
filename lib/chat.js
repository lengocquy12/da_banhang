export function preciseId(value) {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return null;
  if (!['bigint', 'string', 'number'].includes(typeof value)) return null;
  const id = String(value);
  return /^[1-9]\d*$/.test(id) ? id : null;
}

function avatar(user) {
  for (const image of [user.avatarThumb, user.avatarMedium, user.avatarLarge]) {
    if (!Array.isArray(image?.urlList)) continue;
    for (const item of image.urlList) {
      if (typeof item !== 'string' || !/^https:\/\//i.test(item)) continue;
      const url = URL.parse(item);
      if (url?.hostname && !url.username && !url.password) return url.href;
    }
  }
  return null;
}

// tiktok-live-connector 2.6.0 xuất WebcastChatMessage theo protobuf v3.
export function normalizeChat(data, currentRoom) {
  if (typeof data?.content !== 'string' || !data.content.trim()) return null;
  const { common, user = {} } = data;
  return {
    roomId: preciseId(common?.roomId) ?? preciseId(currentRoom),
    messageId: preciseId(common?.msgId),
    userId: preciseId(user?.id),
    username: typeof user?.displayId === 'string' ? user.displayId : '',
    nickname: typeof user?.nickname === 'string' ? user.nickname : '',
    avatarUrl: avatar(user ?? {}),
    comment: data.content,
    receivedAt: new Date().toISOString(),
    sourceTime: preciseId(common?.createTime)
  };
}

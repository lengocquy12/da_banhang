import {
  ControlEvent, SignConfig, TikTokLiveConnection, WebcastDeserializeConfig, WebcastEvent
} from 'tiktok-live-connector';

// Hai loại gói cần thiết là chat và thông báo kết thúc LIVE.
WebcastDeserializeConfig.includeMessageTypes = ['WebcastChatMessage', 'WebcastControlMessage'];
WebcastDeserializeConfig.showBase64OnDecodeError = false;
SignConfig.baseOptions.timeout = 10000;

export function createTikTokConnection(username) {
  return new TikTokLiveConnection(username, {
    apiKey: process.env.EULER_API_KEY?.trim() || undefined,
    processInitialData: false,
    fetchRoomInfoOnConnect: true,
    webClientOptions: { timeout: { request: 10000 }, retry: { limit: 0 } },
    wsClientOptions: { handshakeTimeout: 12000 }
  });
}

export class LiveAdapter {
  constructor(connection, handlers) {
    this.connection = connection;
    this.listeners = [
      [WebcastEvent.CHAT, handlers.chat],
      [WebcastEvent.STREAM_END, handlers.end],
      [ControlEvent.DISCONNECTED, handlers.disconnected],
      [ControlEvent.ERROR, event => {
        // Một gói riêng lẻ có thể không giải mã được trong khi socket vẫn hoạt động.
        if (/decoding failed|process decoded data/i.test(event?.info)) return;
        handlers.error(event?.exception ?? event);
      }]
    ];
    for (const [event, listener] of this.listeners) connection.on(event, listener);
  }

  connect() {
    // Luôn để connector của lần thử này tự tìm phòng từ username.
    return this.connection.connect();
  }

  async close() {
    for (const [event, listener] of this.listeners) this.connection.off(event, listener);
    this.listeners = [];
    try {
      await this.connection.disconnect();
    } catch {
      // Không chuyển lỗi đóng socket hoặc dữ liệu nội bộ của phiên cũ sang phiên mới.
    }
  }
}

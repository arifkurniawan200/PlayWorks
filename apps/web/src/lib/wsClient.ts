import {
  WS_PATH,
  type ClientWsMessage,
  type ServerWsMessage,
} from '@playworks/shared';

export interface OfficeWsClient {
  send: (msg: ClientWsMessage) => void;
  close: () => void;
}

export function connectOfficeWs(
  workspaceSlug: string,
  floorIndex: number,
  handlers: {
    onMessage: (msg: ServerWsMessage) => void;
    onStatusChange?: (connected: boolean) => void;
  },
): OfficeWsClient {
  let ws: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  let retryTimer: number | null = null;

  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${window.location.host}${WS_PATH}?workspace=${encodeURIComponent(workspaceSlug)}&floor=${floorIndex}`;

  function open() {
    if (closed) return;
    const sock = new WebSocket(url);
    ws = sock;

    sock.addEventListener('open', () => {
      attempt = 0;
      handlers.onStatusChange?.(true);
    });

    sock.addEventListener('message', (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as ServerWsMessage;
        handlers.onMessage(parsed);
      } catch {
        // ignore malformed frames
      }
    });

    sock.addEventListener('close', () => {
      handlers.onStatusChange?.(false);
      if (closed) return;
      const delay = Math.min(8000, 1000 * Math.pow(1.6, attempt));
      attempt += 1;
      retryTimer = window.setTimeout(open, delay);
    });

    sock.addEventListener('error', () => {
      sock.close();
    });
  }

  open();

  return {
    send(msg) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
      }
    },
    close() {
      closed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      ws?.close();
      ws = null;
    },
  };
}

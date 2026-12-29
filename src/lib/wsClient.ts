import { AppState } from '../types';
import { AppAction } from './stateActions';

export type ConnectionStatus = 'connecting' | 'connected' | 'offline';

interface GatewayMessage {
  type: 'init' | 'action:applied' | 'presence' | 'pong' | 'error';
  state?: AppState;
  connectedClients?: number;
  error?: string;
}

interface WsClientOptions {
  onState: (state: AppState, connectedClients: number) => void;
  onPresence: (connectedClients: number) => void;
  onStatus: (status: ConnectionStatus) => void;
}

export class ZiglineWsClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private attempts = 0;
  private closed = false;
  private readonly opts: WsClientOptions;

  constructor(opts: WsClientOptions) {
    this.opts = opts;
  }

  connect(): void {
    this.closed = false;
    this.openSocket();
  }

  private getWsUrl(): string {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  }

  private openSocket(): void {
    if (this.closed) return;
    this.opts.onStatus('connecting');

    try {
      const ws = new WebSocket(this.getWsUrl());
      this.ws = ws;

      ws.onopen = () => {
        this.attempts = 0;
        this.opts.onStatus('connected');
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as GatewayMessage;
          if ((msg.type === 'init' || msg.type === 'action:applied') && msg.state) {
            this.opts.onState(msg.state, msg.connectedClients ?? 1);
          } else if (msg.type === 'presence' && typeof msg.connectedClients === 'number') {
            this.opts.onPresence(msg.connectedClients);
          }
        } catch {
          // Ignore malformed payloads
        }
      };

      ws.onclose = () => {
        this.ws = null;
        if (this.closed) return;
        this.opts.onStatus('offline');
        this.scheduleReconnect();
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      this.opts.onStatus('offline');
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null || this.closed) return;
    const delay = Math.min(10_000, 1000 * Math.pow(1.6, this.attempts));
    this.attempts += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  sendAction(action: AppAction): boolean {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'action', action }));
      return true;
    }
    return false;
  }

  disconnect(): void {
    this.closed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

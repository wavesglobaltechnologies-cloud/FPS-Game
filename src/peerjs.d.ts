export interface PeerDataConnection {
  readonly peer: string;
  readonly open: boolean;
  send(data: unknown): void;
  close(): void;
  on(event: 'open', cb: () => void): void;
  on(event: 'data', cb: (data: unknown) => void): void;
  on(event: 'close', cb: () => void): void;
  on(event: 'error', cb: (err: Error & { type?: string }) => void): void;
}

export interface PeerMediaConnection {
  readonly peer: string;
  readonly open: boolean;
  answer(stream?: MediaStream): void;
  close(): void;
  on(event: 'stream', cb: (remoteStream: MediaStream) => void): void;
  on(event: 'close', cb: () => void): void;
  on(event: 'error', cb: (err: Error) => void): void;
}

export interface PeerInstance {
  readonly id: string;
  readonly destroyed: boolean;
  readonly disconnected?: boolean;
  connect(
    id: string,
    options?: { reliable?: boolean; serialization?: string; metadata?: unknown }
  ): PeerDataConnection;
  call(id: string, stream: MediaStream, options?: { metadata?: unknown }): PeerMediaConnection;
  reconnect(): void;
  destroy(): void;
  on(event: 'open', cb: (id: string) => void): void;
  on(event: 'connection', cb: (conn: PeerDataConnection) => void): void;
  on(event: 'call', cb: (call: PeerMediaConnection) => void): void;
  on(event: 'error', cb: (err: Error & { type?: string }) => void): void;
  on(event: 'disconnected', cb: () => void): void;
}

export interface PeerConstructor {
  new (id?: string, options?: Record<string, unknown>): PeerInstance;
}

declare global {
  interface Window {
    Peer?: PeerConstructor;
  }
}

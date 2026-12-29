import type {
  PeerConstructor,
  PeerDataConnection,
  PeerInstance,
  PeerMediaConnection,
} from '../peerjs';
import type { RemotePlayerState } from './remotePlayersManager';
import type {
  CityTheme,
  GameMode,
  KillFeedItem,
  MultiplayerStatusSnapshot,
  RoomMemberInfo,
  WeaponId,
  ZombieWeather,
} from './types';

const SOLDIER_COLORS = [
  '#3b82f6',
  '#ef4444',
  '#10b981',
  '#f59e0b',
  '#a855f7',
  '#06b6d4',
] as const;

const MAX_PLAYERS = 6;

const PEER_ID_PREFIX = 'lpcity-fps-';

function toPeerRoomId(roomId: string): string {
  const normalized = roomId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return normalized.startsWith(PEER_ID_PREFIX) ? normalized : `${PEER_ID_PREFIX}${normalized}`;
}

const PEER_OPTIONS: Record<string, unknown> = {
  debug: 0,
  pingInterval: 5000,
  config: {
    iceCandidatePoolSize: 4,
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun3.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      { urls: 'stun:global.stun.twilio.com:3478' },
      {
        urls: 'turn:openrelay.metered.ca:80',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turn:openrelay.metered.ca:443',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turn:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
    ],
  },
};

export interface MultiplayerCallbacks {
  onStatusChange: (status: MultiplayerStatusSnapshot) => void;
  onMapConfigSync: (seed: number, theme: CityTheme, gameMode?: GameMode) => void;
  onRemotePlayersSync: (players: RemotePlayerState[]) => void;
  onWorldSync: (
    trafficStates: number[],
    npcStates: number[],
    zombieStates?: number[],
    weather?: ZombieWeather,
    windStrength?: number
  ) => void;
  onRemoteShotFx: (
    shooterId: string,
    start: [number, number, number],
    end: [number, number, number],
    weaponId: WeaponId
  ) => void;
  onRemoteGrenadeFx: (
    pos: [number, number, number],
    vel: [number, number, number]
  ) => void;
  onRemoteRocketFx: (
    start: [number, number, number],
    dir: [number, number, number]
  ) => void;
  onRemoteBarrelHit: (barrelId: number) => void;
  onRemoteNpcHit: (npcId: number, damage: number) => void;
  onRemoteZombieHit?: (zombieId: number, damage: number) => void;
  onRemoteGlooWall: (id: string, x: number, y: number, z: number, yaw: number) => void;
  onRemoteVehicleClaim: (vehicleId: number, peerId: string | null) => void;
  onRemoteVehicleDrive: (
    vehicleId: number,
    x: number,
    z: number,
    yaw: number,
    speed: number
  ) => void;
  onRemoteAirdropSpawn: (id: number, x: number, z: number) => void;
  onRemoteAirdropClaim: (id: number, playerName: string) => void;
  onLocalDamage: (amount: number, killerName: string, weaponName: string, isHeadshot: boolean) => void;
  onKillFeed: (item: KillFeedItem) => void;
}

type NetPacket =
  | { type: 'join'; name: string; voicePeerId?: string }
  | {
      type: 'welcome';
      assignedId: string;
      assignedColor: string;
      seed: number;
      theme: CityTheme;
      gameMode?: GameMode;
      deadBarrels: number[];
      hostVoicePeerId?: string;
    }
  | { type: 'room_full' }
  | { type: 'map_config'; seed: number; theme: CityTheme; gameMode?: GameMode }
  | { type: 'player_state'; state: RemotePlayerState }
  | {
      type: 'players_roster';
      members: RoomMemberInfo[];
      states: RemotePlayerState[];
      voiceMap?: Record<string, string>;
    }
  | {
      type: 'world_sync';
      traffic: number[];
      npcs: number[];
      zombies?: number[];
      weather?: ZombieWeather;
      wind?: number;
    }
  | {
      type: 'shot_fx';
      shooterId: string;
      start: [number, number, number];
      end: [number, number, number];
      weaponId: WeaponId;
    }
  | { type: 'grenade_fx'; pos: [number, number, number]; vel: [number, number, number] }
  | { type: 'rocket_fx'; start: [number, number, number]; dir: [number, number, number] }
  | { type: 'barrel_hit'; barrelId: number }
  | { type: 'npc_hit'; npcId: number; damage: number }
  | { type: 'zombie_hit'; zombieId: number; damage: number }
  | { type: 'gloo_wall'; id: string; x: number; y: number; z: number; yaw: number }
  | { type: 'vehicle_claim'; vehicleId: number; peerId: string | null }
  | {
      type: 'vehicle_drive';
      vehicleId: number;
      x: number;
      z: number;
      yaw: number;
      speed: number;
    }
  | { type: 'airdrop_spawn'; id: number; x: number; z: number }
  | { type: 'airdrop_claim'; id: number; playerName: string }
  | {
      type: 'damage_player';
      targetId: string;
      amount: number;
      attackerName: string;
      weaponName: string;
      headshot: boolean;
    }
  | { type: 'kill_feed'; item: KillFeedItem };

type BcEnvelope =
  | { kind: 'bc_probe'; senderId: string }
  | { kind: 'bc_pong'; targetId: string; roomId: string }
  | { kind: 'bc_leave'; senderId: string }
  | { kind: 'bc_pkt'; senderId: string; targetId?: string; pkt: NetPacket };

function generateRoomId(): string {
  const num = Math.floor(1000 + Math.random() * 8999);
  return `FF-${num}`;
}

export function normalizeRoomId(raw: string): string {
  let extracted = raw.trim();
  if (!extracted) return '';

  // Support pasting an invite link directly into the input box
  if (/^https?:\/\//i.test(extracted) || extracted.includes('room=')) {
    try {
      const url = extracted.startsWith('http')
        ? new URL(extracted)
        : new URL(`https://local.invalid/?${extracted.replace(/^.*\?/, '')}`);
      const roomParam = url.searchParams.get('room');
      if (roomParam) extracted = roomParam.trim();
    } catch {
      const match = extracted.match(/room=([A-Za-z0-9_-]+)/i);
      if (match?.[1]) extracted = match[1];
    }
  }

  const clean = extracted.replace(/\s+/g, '');
  if (!clean) return '';
  if (/^\d{4,6}$/.test(clean)) {
    return `FF-${clean}`;
  }
  const upper = clean.toUpperCase();
  if (upper.startsWith('FF-') || upper.startsWith('LPCITY-')) {
    return upper;
  }
  return upper;
}

function getWsRoomUrl(): string | null {
  if (typeof window === 'undefined' || !window.location?.host) return null;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws-room`;
}

let peerLoadPromise: Promise<PeerConstructor | null> | null = null;

function ensurePeerJsLoaded(): Promise<PeerConstructor | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.Peer) return Promise.resolve(window.Peer);
  if (peerLoadPromise) return peerLoadPromise;

  peerLoadPromise = new Promise((resolve) => {
    const startWait = Date.now();
    const checkExisting = () => {
      if (window.Peer) {
        resolve(window.Peer);
        return true;
      }
      return false;
    };

    const loadScript = (src: string, onFail: () => void) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => {
        if (!checkExisting()) onFail();
      };
      s.onerror = onFail;
      document.head.appendChild(s);
    };

    const poll = window.setInterval(() => {
      if (checkExisting()) {
        window.clearInterval(poll);
        return;
      }
      if (Date.now() - startWait > 400) {
        window.clearInterval(poll);
        loadScript('https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js', () => {
          loadScript('https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js', () => {
            resolve(window.Peer ?? null);
          });
        });
      }
    }, 100);

    window.setTimeout(() => {
      window.clearInterval(poll);
      resolve(window.Peer ?? null);
    }, 8000);
  });

  return peerLoadPromise;
}

export class MultiplayerManager {
  private callbacks: MultiplayerCallbacks;
  private peer: PeerInstance | null = null;
  private peerOpen = false;
  private mode: 'solo' | 'host' | 'client' = 'solo';
  private roomId = '';
  private localId = 'local';
  private tabId = `tab-${Math.random().toString(36).slice(2, 9)}`;
  private localName = 'Player';
  private localColor: string = SOLDIER_COLORS[0];
  private localSuitColor = '#f97316';
  private localVisorColor = '#22d3ee';
  private connecting = false;
  private errorMsg: string | null = null;
  private disposed = false;

  // Live Squad Voice Chat (WebRTC Audio)
  private micEnabled = false;
  private voiceError: string | null = null;
  private localAudioStream: MediaStream | null = null;
  private mediaCalls = new Map<string, PeerMediaConnection>();
  private remoteAudioEls = new Map<string, HTMLAudioElement>();
  private knownRosterIds: string[] = [];
  private voicePeerIds = new Map<string, string>();

  // Express WebSocket (/ws-room) reliable server relay
  private ws: WebSocket | null = null;
  private wsReady = false;
  private wsConnectedAsClient = false;
  private wsClientIds = new Set<string>();
  private wsReconnectTimer: number | null = null;
  private hostSeq = 0;

  // PeerJS connections (cross-origin fallback + voice calls)
  private hostConn: PeerDataConnection | null = null;
  private clientConns = new Map<string, PeerDataConnection>();
  private clientColors = new Map<string, string>();
  private playerStates = new Map<string, RemotePlayerState>();
  private memberOrder: string[] = [];

  // Same-browser BroadcastChannel fallback / local bridge
  private bc: BroadcastChannel | null = null;
  private bcClientIds = new Set<string>();
  private bcHostFound = false;
  private usingBroadcastClient = false;
  private joinAttemptSeq = 0;
  private hostRetryCount = 0;
  private connectWatchdogTimer: number | null = null;

  private currentSeed: number;
  private currentTheme: CityTheme;
  private currentGameMode: GameMode;
  private deadBarrels = new Set<number>();
  private syncTimer = 0;
  private worldSyncTimer = 0;
  private vehicleSyncTimer = 0;
  private killCounter = 1;

  private localState: RemotePlayerState = {
    id: 'local',
    name: 'Player',
    color: SOLDIER_COLORS[0],
    suitColor: '#f97316',
    visorColor: '#22d3ee',
    x: 0,
    y: 0,
    z: 4.5,
    yaw: 0,
    pitch: 0,
    weaponId: 'assault',
    isAds: false,
    hp: 100,
    speed: 0,
    emoteTime: 0,
    inVehicle: false,
    flashlightOn: false,
  };

  constructor(
    initialSeed: number,
    initialTheme: CityTheme,
    initialGameMode: GameMode,
    callbacks: MultiplayerCallbacks
  ) {
    this.currentSeed = initialSeed;
    this.currentTheme = initialTheme;
    this.currentGameMode = initialGameMode;
    this.callbacks = callbacks;
    this.startHosting();
  }

  private bindPeerVoiceHandlers(peer: PeerInstance) {
    peer.on('call', (call) => {
      if (this.peer !== peer) return;
      try {
        call.answer(this.localAudioStream ?? undefined);
      } catch {
        // ignore answer failures
      }
      this.attachMediaCall(call);
    });
  }

  private attachMediaCall(call: PeerMediaConnection) {
    const prev = this.mediaCalls.get(call.peer);
    if (prev && prev !== call) {
      try {
        prev.close();
      } catch {
        // ignore
      }
    }
    this.mediaCalls.set(call.peer, call);

    call.on('stream', (remoteStream) => {
      let audio = this.remoteAudioEls.get(call.peer);
      if (!audio) {
        audio = new Audio();
        audio.autoplay = true;
        this.remoteAudioEls.set(call.peer, audio);
      }
      audio.srcObject = remoteStream;
      audio.play().catch(() => {});
    });

    const cleanup = () => {
      if (this.mediaCalls.get(call.peer) === call) {
        this.mediaCalls.delete(call.peer);
      }
      const audio = this.remoteAudioEls.get(call.peer);
      if (audio) {
        audio.srcObject = null;
        this.remoteAudioEls.delete(call.peer);
      }
    };

    call.on('close', cleanup);
    call.on('error', cleanup);
  }

  private getVoicePeerId(): string | undefined {
    return this.peerOpen && this.peer && !this.peer.destroyed && this.peer.id
      ? this.peer.id
      : undefined;
  }

  private syncVoiceCallsWithMembers(memberIds: string[]) {
    if (!this.micEnabled || !this.localAudioStream || !this.peer || !this.peerOpen || this.peer.destroyed) return;
    for (const memberId of memberIds) {
      if (!memberId || memberId === this.localId || memberId === 'local') continue;
      const targetPeerId = this.voicePeerIds.get(memberId) ?? memberId;
      if (
        !targetPeerId ||
        targetPeerId === this.peer.id ||
        targetPeerId.startsWith('ws-') ||
        targetPeerId.startsWith('bc-')
      ) {
        continue;
      }
      if (this.mediaCalls.has(targetPeerId)) continue;
      try {
        const call = this.peer.call(targetPeerId, this.localAudioStream);
        this.attachMediaCall(call);
      } catch {
        // ignore call errors
      }
    }
  }

  private stopVoiceStream() {
    this.micEnabled = false;
    for (const call of this.mediaCalls.values()) {
      try {
        call.close();
      } catch {
        // ignore
      }
    }
    this.mediaCalls.clear();
    for (const audio of this.remoteAudioEls.values()) {
      audio.srcObject = null;
    }
    this.remoteAudioEls.clear();
    if (this.localAudioStream) {
      this.localAudioStream.getTracks().forEach((t) => t.stop());
      this.localAudioStream = null;
    }
  }

  public async toggleMic(): Promise<boolean> {
    if (this.micEnabled) {
      this.stopVoiceStream();
      this.voiceError = null;
      this.emitStatus();
      return false;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      this.voiceError = 'Microphone unavailable in this browser.';
      this.emitStatus();
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.localAudioStream = stream;
      this.micEnabled = true;
      this.voiceError = null;
      const targets =
        this.mode === 'host'
          ? [
              ...Array.from(this.clientConns.keys()),
              ...Array.from(this.wsClientIds),
            ]
          : this.knownRosterIds;
      this.syncVoiceCallsWithMembers(targets);
      this.emitStatus();
      return true;
    } catch {
      this.micEnabled = false;
      this.voiceError = 'Mic permission denied.';
      this.emitStatus();
      return false;
    }
  }

  private openBroadcastChannelForHost(roomId: string) {
    if (typeof BroadcastChannel === 'undefined') return;
    if (this.bc) {
      try {
        this.bc.close();
      } catch {
        // ignore
      }
    }
    const bc = new BroadcastChannel(`lpcity_bc_${roomId}`);
    this.bc = bc;
    bc.onmessage = (ev: MessageEvent<BcEnvelope>) => {
      if (this.mode !== 'host' || this.bc !== bc) return;
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.kind === 'bc_probe') {
        bc.postMessage({
          kind: 'bc_pong',
          targetId: msg.senderId,
          roomId: this.roomId,
        } satisfies BcEnvelope);
      } else if (msg.kind === 'bc_leave') {
        const sid = msg.senderId;
        if (this.bcClientIds.delete(sid)) {
          this.playerStates.delete(sid);
          this.clientColors.delete(sid);
          this.voicePeerIds.delete(sid);
          this.memberOrder = this.memberOrder.filter((id) => id !== sid);
          this.broadcastRoster();
          this.callbacks.onRemotePlayersSync(Array.from(this.playerStates.values()));
          this.emitStatus();
        }
      } else if (msg.kind === 'bc_pkt') {
        const sid = msg.senderId;
        if (msg.pkt.type === 'join' && !this.bcClientIds.has(sid)) {
          if (this.totalRemoteClientCount() + 1 >= MAX_PLAYERS) {
            bc.postMessage({
              kind: 'bc_pkt',
              senderId: this.localId,
              targetId: sid,
              pkt: { type: 'room_full' },
            } satisfies BcEnvelope);
            return;
          }
          const colorIdx = (this.totalRemoteClientCount() + 1) % SOLDIER_COLORS.length;
          const assignedColor = SOLDIER_COLORS[colorIdx];
          this.bcClientIds.add(sid);
          this.clientColors.set(sid, assignedColor);
          if (!this.memberOrder.includes(sid)) this.memberOrder.push(sid);
          bc.postMessage({
            kind: 'bc_pkt',
            senderId: this.localId,
            targetId: sid,
            pkt: {
              type: 'welcome',
              assignedId: sid,
              assignedColor,
              seed: this.currentSeed,
              theme: this.currentTheme,
              gameMode: this.currentGameMode,
              deadBarrels: Array.from(this.deadBarrels),
              hostVoicePeerId: this.getVoicePeerId(),
            },
          } satisfies BcEnvelope);
        }
        const assignedColor = this.clientColors.get(sid) ?? SOLDIER_COLORS[1];
        this.handlePacketOnHost(sid, assignedColor, msg.pkt);
      }
    };
  }

  private totalRemoteClientCount(): number {
    return this.clientConns.size + this.wsClientIds.size + this.bcClientIds.size;
  }

  private connectWsHost(roomId: string, hostSeq: number) {
    const wsUrl = getWsRoomUrl();
    if (!wsUrl) return;

    if (this.wsReconnectTimer !== null) {
      window.clearTimeout(this.wsReconnectTimer);
      this.wsReconnectTimer = null;
    }

    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        if (this.disposed || this.ws !== ws || this.mode !== 'host' || this.hostSeq !== hostSeq) {
          try {
            ws.close();
          } catch {
            // ignore
          }
          return;
        }
        ws.send(JSON.stringify({ type: 'ws_host', roomId }));
      };

      ws.onmessage = (ev) => {
        if (this.ws !== ws || this.mode !== 'host' || this.hostSeq !== hostSeq) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'ws_hosted') {
          this.wsReady = true;
          this.connecting = false;
          this.errorMsg = null;
          if (!this.memberOrder.includes(this.localId)) {
            this.memberOrder.unshift(this.localId);
          }
          this.emitStatus();
        } else if (msg.type === 'ws_peer_joined') {
          const peerId = String(msg.peerId || '');
          if (!peerId || this.wsClientIds.has(peerId)) return;
          const colorIdx = (this.totalRemoteClientCount() + 1) % SOLDIER_COLORS.length;
          const assignedColor = SOLDIER_COLORS[colorIdx];
          this.wsClientIds.add(peerId);
          this.clientColors.set(peerId, assignedColor);
          if (!this.memberOrder.includes(peerId)) {
            this.memberOrder.push(peerId);
          }
          const welcome: NetPacket = {
            type: 'welcome',
            assignedId: peerId,
            assignedColor,
            seed: this.currentSeed,
            theme: this.currentTheme,
            gameMode: this.currentGameMode,
            deadBarrels: Array.from(this.deadBarrels),
            hostVoicePeerId: this.getVoicePeerId(),
          };
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ws_relay', targetId: peerId, pkt: welcome }));
          }
          this.emitStatus();
        } else if (msg.type === 'ws_peer_left') {
          const peerId = String(msg.peerId || '');
          if (this.wsClientIds.delete(peerId)) {
            this.clientColors.delete(peerId);
            this.voicePeerIds.delete(peerId);
            this.playerStates.delete(peerId);
            this.memberOrder = this.memberOrder.filter((id) => id !== peerId);
            this.broadcastRoster();
            this.callbacks.onRemotePlayersSync(Array.from(this.playerStates.values()));
            this.emitStatus();
          }
        } else if (msg.type === 'ws_pkt') {
          const fromId = String(msg.fromId || '');
          const pkt = msg.pkt as NetPacket;
          if (!fromId || !pkt || typeof pkt !== 'object') return;
          const assignedColor = this.clientColors.get(fromId) ?? SOLDIER_COLORS[1];
          this.handlePacketOnHost(fromId, assignedColor, pkt);
        }
      };

      const scheduleReconnect = () => {
        if (this.ws === ws) {
          this.ws = null;
          this.wsReady = false;
        }
        if (this.disposed || this.mode !== 'host' || this.hostSeq !== hostSeq) return;
        if (this.wsReconnectTimer === null) {
          this.wsReconnectTimer = window.setTimeout(() => {
            this.wsReconnectTimer = null;
            if (!this.disposed && this.mode === 'host' && this.hostSeq === hostSeq) {
              this.connectWsHost(this.roomId, hostSeq);
            }
          }, 1500);
        }
      };

      ws.onclose = scheduleReconnect;
      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      };
    } catch {
      // Fall back to PeerJS / BroadcastChannel cleanly
    }
  }

  public startHosting() {
    this.teardownConnections();
    const seq = ++this.hostSeq;
    this.mode = 'host';
    this.roomId = generateRoomId();
    this.localId = this.roomId;
    this.localState.id = this.roomId;
    this.localColor = SOLDIER_COLORS[0];
    this.localState.color = this.localColor;
    this.errorMsg = null;
    this.hostRetryCount = 0;
    this.connecting = true;
    this.memberOrder = [this.roomId];
    this.openBroadcastChannelForHost(this.roomId);
    this.connectWsHost(this.roomId, seq);
    this.emitStatus();

    ensurePeerJsLoaded().then((PeerCtor) => {
      if (this.disposed || this.mode !== 'host' || this.hostSeq !== seq) return;
      if (!PeerCtor) {
        this.connecting = false;
        if (!this.wsReady) {
          this.errorMsg = null;
        }
        this.emitStatus();
        return;
      }
      this.createHostPeer(PeerCtor, this.roomId);
    });
  }

  private createHostPeer(PeerCtor: PeerConstructor, requestedPeerId: string | undefined) {
    try {
      const peerIdToClaim = requestedPeerId ? toPeerRoomId(requestedPeerId) : undefined;
      const peer = peerIdToClaim
        ? new PeerCtor(peerIdToClaim, PEER_OPTIONS)
        : new PeerCtor(undefined, PEER_OPTIONS);
      this.peer = peer;
      this.bindPeerVoiceHandlers(peer);

      peer.on('open', (id) => {
        if (this.peer !== peer) return;
        this.peerOpen = true;
        this.voicePeerIds.set(this.localId, id);
        this.connecting = false;
        this.errorMsg = null;
        this.emitStatus();
      });

      peer.on('disconnected', () => {
        if (this.peer !== peer || peer.destroyed) return;
        try {
          peer.reconnect();
        } catch {
          // ignore reconnect failure
        }
      });

      peer.on('connection', (conn) => {
        if (this.peer !== peer) return;
        if (this.totalRemoteClientCount() + 1 >= MAX_PLAYERS) {
          conn.on('open', () => {
            conn.send({ type: 'room_full' } satisfies NetPacket);
            setTimeout(() => conn.close(), 150);
          });
          return;
        }
        this.setupClientConnectionOnHost(conn);
      });

      peer.on('error', (err) => {
        if (this.peer !== peer) return;
        if (err.type === 'unavailable-id') {
          try {
            peer.destroy();
          } catch {
            // ignore
          }
          // If WebSocket room is already live under this.roomId, keep roomId stable and open anonymous PeerJS for voice
          if (this.wsReady || this.wsClientIds.size > 0 || this.bcClientIds.size > 0) {
            this.createHostPeer(PeerCtor, undefined);
            return;
          }
          if (this.hostRetryCount < 3) {
            this.hostRetryCount++;
            this.roomId = generateRoomId();
            this.localId = this.roomId;
            this.localState.id = this.roomId;
            this.memberOrder = [this.roomId];
            this.openBroadcastChannelForHost(this.roomId);
            this.connectWsHost(this.roomId, this.hostSeq);
            this.createHostPeer(PeerCtor, this.roomId);
            return;
          }
        }
        this.connecting = false;
        // Keep host completely clean if Express WebSocket room relay is active
        if (this.wsReady) {
          this.errorMsg = null;
        } else {
          this.errorMsg =
            err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error'
              ? null
              : err.message || 'WebRTC signaling error';
        }
        this.emitStatus();
      });
    } catch {
      this.connecting = false;
      if (!this.wsReady) {
        this.errorMsg = null;
      }
      this.emitStatus();
    }
  }

  private setupClientConnectionOnHost(conn: PeerDataConnection) {
    const peerId = conn.peer;
    const colorIdx = (this.totalRemoteClientCount() + 1) % SOLDIER_COLORS.length;
    const assignedColor = SOLDIER_COLORS[colorIdx];
    this.clientColors.set(peerId, assignedColor);
    this.voicePeerIds.set(peerId, peerId);

    const registerOpen = () => {
      if (this.clientConns.get(peerId) === conn) return;
      this.clientConns.set(peerId, conn);
      if (!this.memberOrder.includes(peerId)) {
        this.memberOrder.push(peerId);
      }
      const welcome: NetPacket = {
        type: 'welcome',
        assignedId: peerId,
        assignedColor,
        seed: this.currentSeed,
        theme: this.currentTheme,
        gameMode: this.currentGameMode,
        deadBarrels: Array.from(this.deadBarrels),
        hostVoicePeerId: this.getVoicePeerId(),
      };
      conn.send(welcome);
      this.syncVoiceCallsWithMembers([peerId]);
      this.emitStatus();
    };

    if (conn.open) {
      registerOpen();
    } else {
      conn.on('open', registerOpen);
    }

    conn.on('data', (raw) => {
      const pkt = raw as NetPacket;
      if (!pkt || typeof pkt !== 'object') return;
      this.handlePacketOnHost(peerId, assignedColor, pkt);
    });

    const handleLeave = () => {
      this.clientConns.delete(peerId);
      this.clientColors.delete(peerId);
      this.voicePeerIds.delete(peerId);
      this.playerStates.delete(peerId);
      this.memberOrder = this.memberOrder.filter((id) => id !== peerId);
      this.broadcastRoster();
      this.callbacks.onRemotePlayersSync(Array.from(this.playerStates.values()));
      this.emitStatus();
    };

    conn.on('close', handleLeave);
    conn.on('error', handleLeave);
  }

  private handlePacketOnHost(senderId: string, assignedColor: string, pkt: NetPacket) {
    if (pkt.type === 'join') {
      if (pkt.voicePeerId) {
        this.voicePeerIds.set(senderId, pkt.voicePeerId);
        this.syncVoiceCallsWithMembers([senderId]);
      }
      const existing = this.playerStates.get(senderId);
      this.playerStates.set(senderId, {
        id: senderId,
        name: pkt.name.slice(0, 16) || 'Player',
        color: assignedColor,
        suitColor: existing?.suitColor ?? assignedColor,
        visorColor: existing?.visorColor ?? '#22d3ee',
        x: existing?.x ?? 0,
        y: existing?.y ?? 0,
        z: existing?.z ?? 4.5,
        yaw: existing?.yaw ?? 0,
        pitch: existing?.pitch ?? 0,
        weaponId: existing?.weaponId ?? 'assault',
        isAds: existing?.isAds ?? false,
        hp: existing?.hp ?? 100,
        speed: existing?.speed ?? 0,
        emoteTime: existing?.emoteTime ?? 0,
        inVehicle: existing?.inVehicle ?? false,
      });
      this.broadcastRoster();
      this.emitStatus();
    } else if (pkt.type === 'player_state') {
      const prev = this.playerStates.get(senderId);
      const next: RemotePlayerState = {
        ...pkt.state,
        id: senderId,
        color: prev?.color ?? assignedColor,
      };
      this.playerStates.set(senderId, next);
      this.callbacks.onRemotePlayersSync(Array.from(this.playerStates.values()));
    } else if (pkt.type === 'shot_fx') {
      this.callbacks.onRemoteShotFx(senderId, pkt.start, pkt.end, pkt.weaponId);
      this.broadcastFromHost(pkt, senderId);
    } else if (pkt.type === 'grenade_fx') {
      this.callbacks.onRemoteGrenadeFx(pkt.pos, pkt.vel);
      this.broadcastFromHost(pkt, senderId);
    } else if (pkt.type === 'rocket_fx') {
      this.callbacks.onRemoteRocketFx(pkt.start, pkt.dir);
      this.broadcastFromHost(pkt, senderId);
    } else if (pkt.type === 'barrel_hit') {
      this.deadBarrels.add(pkt.barrelId);
      this.callbacks.onRemoteBarrelHit(pkt.barrelId);
      this.broadcastFromHost(pkt, senderId);
    } else if (pkt.type === 'npc_hit') {
      this.callbacks.onRemoteNpcHit(pkt.npcId, pkt.damage);
    } else if (pkt.type === 'zombie_hit') {
      this.callbacks.onRemoteZombieHit?.(pkt.zombieId, pkt.damage);
    } else if (pkt.type === 'gloo_wall') {
      this.callbacks.onRemoteGlooWall(pkt.id, pkt.x, pkt.y, pkt.z, pkt.yaw);
      this.broadcastFromHost(pkt, senderId);
    } else if (pkt.type === 'vehicle_claim') {
      this.callbacks.onRemoteVehicleClaim(pkt.vehicleId, pkt.peerId);
      this.broadcastFromHost(pkt, senderId);
    } else if (pkt.type === 'vehicle_drive') {
      this.callbacks.onRemoteVehicleDrive(
        pkt.vehicleId,
        pkt.x,
        pkt.z,
        pkt.yaw,
        pkt.speed
      );
      this.broadcastFromHost(pkt, senderId);
    } else if (pkt.type === 'airdrop_claim') {
      this.callbacks.onRemoteAirdropClaim(pkt.id, pkt.playerName);
      this.broadcastFromHost(pkt, senderId);
    } else if (pkt.type === 'damage_player') {
      if (this.currentGameMode === 'zombie' && pkt.attackerName !== 'Zombie') {
        return;
      }
      if (pkt.targetId === this.localId) {
        this.callbacks.onLocalDamage(
          pkt.amount,
          pkt.attackerName,
          pkt.weaponName,
          pkt.headshot
        );
      } else {
        this.sendDirectFromHost(pkt.targetId, pkt);
      }
    } else if (pkt.type === 'kill_feed') {
      this.callbacks.onKillFeed(pkt.item);
      this.broadcastFromHost(pkt, senderId);
    }
  }

  private sendDirectFromHost(targetId: string, pkt: NetPacket) {
    if (this.wsClientIds.has(targetId) && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ws_relay', targetId, pkt }));
      return;
    }
    const targetConn = this.clientConns.get(targetId);
    if (targetConn?.open) {
      targetConn.send(pkt);
      return;
    }
    if (this.bc && this.bcClientIds.has(targetId)) {
      this.bc.postMessage({
        kind: 'bc_pkt',
        senderId: this.localId,
        targetId,
        pkt,
      } satisfies BcEnvelope);
    }
  }

  private clearWatchdog() {
    if (this.connectWatchdogTimer !== null) {
      window.clearTimeout(this.connectWatchdogTimer);
      this.connectWatchdogTimer = null;
    }
  }

  public joinRoom(targetRoomId: string) {
    const cleanId = normalizeRoomId(targetRoomId);
    if (!cleanId) return;
    if (cleanId === this.roomId && this.mode === 'host') return;

    this.teardownConnections();
    const attemptSeq = ++this.joinAttemptSeq;
    this.mode = 'client';
    this.roomId = cleanId;
    this.connecting = true;
    this.errorMsg = null;
    this.bcHostFound = false;
    this.usingBroadcastClient = false;
    this.wsConnectedAsClient = false;
    this.emitStatus();

    const bcId = `bc-${this.tabId}`;
    let settled = false;
    let wsDone = false;
    let peerDone = false;
    let peerFailureMsg: string | null = null;
    const joinStart = Date.now();

    const activateBroadcastClient = () => {
      if (this.joinAttemptSeq !== attemptSeq || this.mode !== 'client' || !this.bc) return false;
      if (!this.bcHostFound) return false;
      settled = true;
      this.clearWatchdog();
      if (this.hostConn) {
        try {
          this.hostConn.close();
        } catch {
          // ignore
        }
        this.hostConn = null;
      }
      if (this.ws) {
        try {
          this.ws.onclose = null;
          this.ws.close();
        } catch {
          // ignore
        }
        this.ws = null;
      }
      this.usingBroadcastClient = true;
      this.localId = bcId;
      this.localState.id = bcId;
      this.bc.postMessage({
        kind: 'bc_pkt',
        senderId: bcId,
        pkt: {
          type: 'join',
          name: this.localName,
          voicePeerId: this.getVoicePeerId(),
        },
      } satisfies BcEnvelope);
      return true;
    };

    const maybeReportFailure = () => {
      if (settled || this.joinAttemptSeq !== attemptSeq || this.mode !== 'client') return;
      if (this.wsConnectedAsClient || this.hostConn?.open || this.usingBroadcastClient) return;
      if (this.bcHostFound) {
        activateBroadcastClient();
        return;
      }
      if (!wsDone || !peerDone) return;

      const elapsed = Date.now() - joinStart;
      if (elapsed < 450 && this.bc) {
        window.setTimeout(maybeReportFailure, 450 - elapsed);
        return;
      }

      this.clearWatchdog();
      this.connecting = false;
      this.errorMsg =
        peerFailureMsg || `Room "${cleanId}" not found. Check code or host must stay online.`;
      this.emitStatus();
    };

    // 1. BroadcastChannel probe for instant same-browser multi-tab join
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(`lpcity_bc_${cleanId}`);
      this.bc = bc;
      bc.onmessage = (ev: MessageEvent<BcEnvelope>) => {
        if (this.joinAttemptSeq !== attemptSeq || this.mode !== 'client') return;
        const msg = ev.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.kind === 'bc_pong' && msg.targetId === bcId) {
          this.bcHostFound = true;
        } else if (msg.kind === 'bc_pkt' && this.usingBroadcastClient) {
          if (msg.targetId && msg.targetId !== bcId) return;
          this.handlePacketOnClient(msg.pkt);
        }
      };
      bc.postMessage({ kind: 'bc_probe', senderId: bcId } satisfies BcEnvelope);
    }

    // 2. Express WebSocket (/ws-room) — primary zero-NAT reliable server room transport
    const wsUrl = getWsRoomUrl();
    if (wsUrl) {
      try {
        const ws = new WebSocket(wsUrl);
        this.ws = ws;

        ws.onopen = () => {
          if (this.joinAttemptSeq !== attemptSeq || this.mode !== 'client' || settled) {
            try {
              ws.close();
            } catch {
              // ignore
            }
            return;
          }
          ws.send(JSON.stringify({ type: 'ws_join', roomId: cleanId }));
        };

        ws.onmessage = (ev) => {
          if (this.joinAttemptSeq !== attemptSeq || this.mode !== 'client') return;
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          } catch {
            return;
          }
          if (!msg || typeof msg !== 'object') return;

          if (msg.type === 'ws_joined') {
            if (settled) {
              try {
                ws.close();
              } catch {
                // ignore
              }
              return;
            }
            settled = true;
            this.clearWatchdog();
            this.wsConnectedAsClient = true;
            const assignedId = String(msg.assignedId || `ws-${this.tabId}`);
            this.localId = assignedId;
            this.localState.id = assignedId;

            if (this.hostConn) {
              try {
                this.hostConn.close();
              } catch {
                // ignore
              }
              this.hostConn = null;
            }
            if (this.bc) {
              try {
                this.bc.close();
              } catch {
                // ignore
              }
              this.bc = null;
            }

            const joinPkt: NetPacket = {
              type: 'join',
              name: this.localName,
              voicePeerId: this.getVoicePeerId(),
            };
            ws.send(JSON.stringify({ type: 'ws_relay', pkt: joinPkt }));
          } else if (msg.type === 'ws_pkt' && this.wsConnectedAsClient) {
            const pkt = msg.pkt as NetPacket;
            if (pkt && typeof pkt === 'object') {
              this.handlePacketOnClient(pkt);
            }
          } else if (msg.type === 'ws_room_not_found') {
            wsDone = true;
            try {
              ws.onclose = null;
              ws.close();
            } catch {
              // ignore
            }
            if (this.ws === ws) this.ws = null;
            maybeReportFailure();
          } else if (msg.type === 'ws_room_full') {
            settled = true;
            this.clearWatchdog();
            this.errorMsg = 'Room is full (Max 6 Players).';
            this.connecting = false;
            this.teardownConnections();
            this.mode = 'solo';
            this.emitStatus();
          } else if (msg.type === 'ws_host_closed' && this.wsConnectedAsClient) {
            this.clearWatchdog();
            this.wsConnectedAsClient = false;
            this.connecting = false;
            this.errorMsg = 'Disconnected: Host closed the room.';
            this.playerStates.clear();
            this.callbacks.onRemotePlayersSync([]);
            this.emitStatus();
          }
        };

        ws.onerror = () => {
          wsDone = true;
          maybeReportFailure();
        };

        ws.onclose = () => {
          if (this.ws === ws) this.ws = null;
          if (this.wsConnectedAsClient && this.joinAttemptSeq === attemptSeq && this.mode === 'client') {
            this.wsConnectedAsClient = false;
            this.connecting = false;
            this.errorMsg = 'Lost connection to room server.';
            this.playerStates.clear();
            this.callbacks.onRemotePlayersSync([]);
            this.emitStatus();
          } else if (!settled) {
            wsDone = true;
            maybeReportFailure();
          }
        };
      } catch {
        wsDone = true;
      }
    } else {
      wsDone = true;
    }

    // If a same-browser tab host answered probe and neither WS nor PeerJS settled in 1.2s, switch to BC
    window.setTimeout(() => {
      if (this.joinAttemptSeq !== attemptSeq || this.mode !== 'client' || settled) return;
      if (this.connecting && !this.wsConnectedAsClient && !this.hostConn?.open && this.bcHostFound) {
        activateBroadcastClient();
      }
    }, 1200);

    // 3. PeerJS WebRTC fallback (cross-origin) + voice audio endpoint
    ensurePeerJsLoaded().then((PeerCtor) => {
      if (this.disposed || this.joinAttemptSeq !== attemptSeq || this.mode !== 'client') return;
      if (!PeerCtor) {
        peerDone = true;
        maybeReportFailure();
        return;
      }

      this.connectViaPeerJs(
        PeerCtor,
        cleanId,
        attemptSeq,
        () => settled,
        () => {
          settled = true;
        },
        activateBroadcastClient,
        (msg) => {
          peerDone = true;
          peerFailureMsg = msg;
          maybeReportFailure();
        }
      );
    });
  }

  private connectViaPeerJs(
    PeerCtor: PeerConstructor,
    cleanId: string,
    attemptSeq: number,
    isSettled: () => boolean,
    markSettled: () => void,
    activateBroadcastClient: () => boolean,
    onPeerAttemptFailed: (msg: string) => void
  ) {
    try {
      const peer = new PeerCtor(undefined, PEER_OPTIONS);
      this.peer = peer;
      this.bindPeerVoiceHandlers(peer);

      let triedLowercaseFallback = false;
      let connOpened = false;

      const openDataChannel = (targetPeerId: string, reliable: boolean) => {
        if (this.peer !== peer || this.joinAttemptSeq !== attemptSeq || isSettled()) return;
        const conn = peer.connect(targetPeerId, { reliable, serialization: 'json' });
        this.hostConn = conn;

        const onOpen = () => {
          if (this.hostConn !== conn || this.usingBroadcastClient || this.wsConnectedAsClient) {
            try {
              conn.close();
            } catch {
              // ignore
            }
            return;
          }
          connOpened = true;
          markSettled();
          this.clearWatchdog();
          if (this.bc) {
            try {
              this.bc.close();
            } catch {
              // ignore
            }
            this.bc = null;
          }
          if (this.ws) {
            try {
              this.ws.onclose = null;
              this.ws.close();
            } catch {
              // ignore
            }
            this.ws = null;
          }
          conn.send({
            type: 'join',
            name: this.localName,
            voicePeerId: peer.id,
          } satisfies NetPacket);
        };

        if (conn.open) {
          onOpen();
        } else {
          conn.on('open', onOpen);
        }

        conn.on('data', (raw) => {
          if (this.usingBroadcastClient || this.wsConnectedAsClient) return;
          const pkt = raw as NetPacket;
          if (!pkt || typeof pkt !== 'object') return;
          this.handlePacketOnClient(pkt);
        });

        conn.on('close', () => {
          if (this.hostConn !== conn || this.usingBroadcastClient || this.wsConnectedAsClient) return;
          if (!connOpened) {
            onPeerAttemptFailed(`Room "${cleanId}" not found. Check code or host must stay online.`);
            return;
          }
          this.clearWatchdog();
          this.errorMsg = 'Disconnected from host.';
          this.connecting = false;
          this.playerStates.clear();
          this.callbacks.onRemotePlayersSync([]);
          this.emitStatus();
        });

        conn.on('error', () => {
          if (this.hostConn !== conn || this.usingBroadcastClient || this.wsConnectedAsClient) return;
          if (activateBroadcastClient()) return;
          onPeerAttemptFailed(`Could not connect to "${cleanId}". Check code & try again.`);
        });
      };

      peer.on('open', (id) => {
        if (this.peer !== peer || this.joinAttemptSeq !== attemptSeq) return;
        this.peerOpen = true;

        // If WebSocket already joined, keep PeerJS open purely for squad voice chat and tell host our voicePeerId
        if (this.wsConnectedAsClient) {
          this.sendFromClient({
            type: 'join',
            name: this.localName,
            voicePeerId: id,
          });
          return;
        }

        if (this.usingBroadcastClient) {
          this.sendFromClient({
            type: 'join',
            name: this.localName,
            voicePeerId: id,
          });
          return;
        }

        this.localId = id;
        this.localState.id = id;
        const primaryTargetId = toPeerRoomId(cleanId);
        openDataChannel(primaryTargetId, true);

        this.clearWatchdog();
        this.connectWatchdogTimer = window.setTimeout(() => {
          if (this.joinAttemptSeq !== attemptSeq || this.mode !== 'client') return;
          if (!this.connecting || connOpened || isSettled()) return;

          if (activateBroadcastClient()) return;

          try {
            this.hostConn?.close();
          } catch {
            // ignore
          }
          openDataChannel(primaryTargetId, false);

          this.connectWatchdogTimer = window.setTimeout(() => {
            if (this.joinAttemptSeq !== attemptSeq || this.mode !== 'client') return;
            if (this.connecting && !connOpened && !isSettled()) {
              if (!activateBroadcastClient()) {
                onPeerAttemptFailed(`Timed out joining ${cleanId}. Ensure host is online.`);
              }
            }
          }, 7000);
        }, 7000);
      });

      peer.on('disconnected', () => {
        if (this.peer !== peer || peer.destroyed) return;
        try {
          peer.reconnect();
        } catch {
          // ignore
        }
      });

      peer.on('error', (err) => {
        if (this.peer !== peer || this.joinAttemptSeq !== attemptSeq) return;
        if (this.usingBroadcastClient || this.wsConnectedAsClient) return;

        if (err.type === 'peer-unavailable' && !triedLowercaseFallback) {
          triedLowercaseFallback = true;
          openDataChannel(cleanId, true);
          return;
        }

        if (
          (err.type === 'network' || err.type === 'socket-error' || err.type === 'server-error') &&
          !peer.destroyed
        ) {
          try {
            peer.reconnect();
          } catch {
            // ignore
          }
          return;
        }

        if (activateBroadcastClient()) return;

        onPeerAttemptFailed(
          err.type === 'peer-unavailable'
            ? `Room "${cleanId}" not found. Check code or host must stay online.`
            : err.message || 'Failed to join room.'
        );
      });
    } catch {
      onPeerAttemptFailed('Failed to initialize PeerJS connection.');
    }
  }

  private handlePacketOnClient(pkt: NetPacket) {
    if (pkt.type === 'room_full') {
      this.clearWatchdog();
      this.errorMsg = 'Room is full (Max 6 Players).';
      this.connecting = false;
      this.teardownConnections();
      this.mode = 'solo';
      this.emitStatus();
      return;
    }

    if (pkt.type === 'welcome') {
      this.clearWatchdog();
      this.connecting = false;
      this.errorMsg = null;
      this.localId = pkt.assignedId;
      this.localColor = pkt.assignedColor;
      this.localState.id = pkt.assignedId;
      this.localState.color = pkt.assignedColor;
      if (pkt.hostVoicePeerId) {
        this.voicePeerIds.set(this.roomId, pkt.hostVoicePeerId);
      }
      this.currentSeed = pkt.seed;
      this.currentTheme = pkt.theme;
      if (pkt.gameMode) {
        this.currentGameMode = pkt.gameMode;
      }
      this.callbacks.onMapConfigSync(pkt.seed, pkt.theme, pkt.gameMode);
      for (const bId of pkt.deadBarrels) {
        this.callbacks.onRemoteBarrelHit(bId);
      }
      this.emitStatus();
      return;
    }

    if (pkt.type === 'map_config') {
      this.currentSeed = pkt.seed;
      this.currentTheme = pkt.theme;
      if (pkt.gameMode) {
        this.currentGameMode = pkt.gameMode;
      }
      this.deadBarrels.clear();
      this.callbacks.onMapConfigSync(pkt.seed, pkt.theme, pkt.gameMode);
      return;
    }

    if (pkt.type === 'players_roster') {
      if (pkt.voiceMap) {
        for (const [mid, vpid] of Object.entries(pkt.voiceMap)) {
          this.voicePeerIds.set(mid, vpid);
        }
      }
      const remotes = pkt.states.filter((s) => s.id !== this.localId);
      this.playerStates.clear();
      for (const r of remotes) {
        this.playerStates.set(r.id, r);
      }
      this.knownRosterIds = pkt.members.map((m) => m.id);
      this.syncVoiceCallsWithMembers(this.knownRosterIds);
      this.callbacks.onRemotePlayersSync(remotes);
      this.emitMembersFromRoster(pkt.members);
      return;
    }

    if (pkt.type === 'world_sync') {
      this.callbacks.onWorldSync(pkt.traffic, pkt.npcs, pkt.zombies, pkt.weather, pkt.wind);
      return;
    }

    if (pkt.type === 'shot_fx') {
      if (pkt.shooterId !== this.localId) {
        this.callbacks.onRemoteShotFx(pkt.shooterId, pkt.start, pkt.end, pkt.weaponId);
      }
    } else if (pkt.type === 'grenade_fx') {
      this.callbacks.onRemoteGrenadeFx(pkt.pos, pkt.vel);
    } else if (pkt.type === 'rocket_fx') {
      this.callbacks.onRemoteRocketFx(pkt.start, pkt.dir);
    } else if (pkt.type === 'barrel_hit') {
      this.callbacks.onRemoteBarrelHit(pkt.barrelId);
    } else if (pkt.type === 'gloo_wall') {
      this.callbacks.onRemoteGlooWall(pkt.id, pkt.x, pkt.y, pkt.z, pkt.yaw);
    } else if (pkt.type === 'vehicle_claim') {
      this.callbacks.onRemoteVehicleClaim(pkt.vehicleId, pkt.peerId);
    } else if (pkt.type === 'vehicle_drive') {
      this.callbacks.onRemoteVehicleDrive(
        pkt.vehicleId,
        pkt.x,
        pkt.z,
        pkt.yaw,
        pkt.speed
      );
    } else if (pkt.type === 'airdrop_spawn') {
      this.callbacks.onRemoteAirdropSpawn(pkt.id, pkt.x, pkt.z);
    } else if (pkt.type === 'airdrop_claim') {
      this.callbacks.onRemoteAirdropClaim(pkt.id, pkt.playerName);
    } else if (pkt.type === 'damage_player') {
      if (pkt.targetId === this.localId) {
        this.callbacks.onLocalDamage(
          pkt.amount,
          pkt.attackerName,
          pkt.weaponName,
          pkt.headshot
        );
      }
    } else if (pkt.type === 'kill_feed') {
      this.callbacks.onKillFeed(pkt.item);
    }
  }

  private sendFromClient(pkt: NetPacket) {
    if (this.wsConnectedAsClient && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ws_relay', pkt }));
    } else if (this.usingBroadcastClient && this.bc) {
      this.bc.postMessage({
        kind: 'bc_pkt',
        senderId: this.localId,
        pkt,
      } satisfies BcEnvelope);
    } else if (this.hostConn?.open) {
      this.hostConn.send(pkt);
    }
  }

  public setLocalName(name: string) {
    this.localName = name.trim().slice(0, 16) || 'Player';
    this.localState.name = this.localName;
    if (this.mode === 'client') {
      this.sendFromClient({
        type: 'join',
        name: this.localName,
        voicePeerId: this.getVoicePeerId(),
      });
    }
    this.emitStatus();
  }

  public setLocalAppearance(suitColor: string, visorColor: string) {
    this.localSuitColor = suitColor;
    this.localVisorColor = visorColor;
    this.localState.suitColor = suitColor;
    this.localState.visorColor = visorColor;
  }

  public broadcastMapConfig(seed: number, theme: CityTheme, gameMode?: GameMode) {
    this.currentSeed = seed;
    this.currentTheme = theme;
    if (gameMode) {
      this.currentGameMode = gameMode;
    }
    this.deadBarrels.clear();
    if (this.mode === 'host') {
      this.broadcastFromHost({
        type: 'map_config',
        seed,
        theme,
        gameMode: this.currentGameMode,
      });
    }
  }

  private relayPacket(pkt: NetPacket) {
    if (this.mode === 'host') {
      this.broadcastFromHost(pkt);
    } else if (this.mode === 'client') {
      this.sendFromClient(pkt);
    }
  }

  public sendShotFx(
    start: [number, number, number],
    end: [number, number, number],
    weaponId: WeaponId
  ) {
    this.relayPacket({
      type: 'shot_fx',
      shooterId: this.localId,
      start,
      end,
      weaponId,
    });
  }

  public sendGrenadeFx(
    pos: [number, number, number],
    vel: [number, number, number]
  ) {
    this.relayPacket({ type: 'grenade_fx', pos, vel });
  }

  public sendRocketFx(
    start: [number, number, number],
    dir: [number, number, number]
  ) {
    this.relayPacket({ type: 'rocket_fx', start, dir });
  }

  public sendGlooWall(id: string, x: number, y: number, z: number, yaw: number) {
    this.relayPacket({ type: 'gloo_wall', id, x, y, z, yaw });
  }

  public sendVehicleClaim(vehicleId: number, claimed: boolean) {
    this.relayPacket({
      type: 'vehicle_claim',
      vehicleId,
      peerId: claimed ? this.localId : null,
    });
  }

  public sendVehicleDrive(
    dt: number,
    vehicleId: number,
    x: number,
    z: number,
    yaw: number,
    speed: number
  ) {
    this.vehicleSyncTimer += dt;
    if (this.vehicleSyncTimer < 0.05) return;
    this.vehicleSyncTimer = 0;
    this.relayPacket({
      type: 'vehicle_drive',
      vehicleId,
      x: Math.round(x * 100) / 100,
      z: Math.round(z * 100) / 100,
      yaw: Math.round(yaw * 1000) / 1000,
      speed: Math.round(speed * 10) / 10,
    });
  }

  public sendAirdropSpawn(id: number, x: number, z: number) {
    if (this.mode === 'host') {
      this.broadcastFromHost({ type: 'airdrop_spawn', id, x, z });
    }
  }

  public sendAirdropClaim(id: number) {
    this.relayPacket({ type: 'airdrop_claim', id, playerName: this.localName });
  }

  public sendBarrelHit(barrelId: number) {
    this.deadBarrels.add(barrelId);
    this.relayPacket({ type: 'barrel_hit', barrelId });
  }

  public sendNpcHit(npcId: number, damage: number) {
    if (this.mode === 'client') {
      this.sendFromClient({ type: 'npc_hit', npcId, damage });
    }
  }

  public sendZombieHit(zombieId: number, damage: number) {
    if (this.mode === 'client') {
      this.sendFromClient({ type: 'zombie_hit', zombieId, damage });
    }
  }

  public sendZombieDamageToPlayer(targetId: string, damage: number) {
    if (this.mode !== 'host') return;
    const pkt: NetPacket = {
      type: 'damage_player',
      targetId,
      amount: damage,
      attackerName: 'Zombie',
      weaponName: 'Claws',
      headshot: false,
    };
    this.sendDirectFromHost(targetId, pkt);
  }

  public sendDamagePlayer(
    targetId: string,
    amount: number,
    weaponName: string,
    headshot: boolean
  ) {
    if (this.currentGameMode === 'zombie') return;
    const pkt: NetPacket = {
      type: 'damage_player',
      targetId,
      amount,
      attackerName: this.localName,
      weaponName,
      headshot,
    };
    if (this.mode === 'host') {
      this.sendDirectFromHost(targetId, pkt);
    } else if (this.mode === 'client') {
      this.sendFromClient(pkt);
    }
  }

  public pushKillFeed(killer: string, victim: string, weapon: string, headshot: boolean) {
    const item: KillFeedItem = {
      id: this.killCounter++,
      killer,
      victim,
      weapon,
      headshot,
      timestamp: Date.now(),
    };
    this.callbacks.onKillFeed(item);
    this.relayPacket({ type: 'kill_feed', item });
  }

  public getLocalName(): string {
    return this.localName;
  }

  public isAuthoritativeHost(): boolean {
    return this.mode !== 'client';
  }

  public update(
    dt: number,
    localSnapshot: Omit<RemotePlayerState, 'id' | 'name' | 'color'>,
    exportWorld?: () => {
      traffic: number[];
      npcs: number[];
      zombies?: number[];
      weather?: ZombieWeather;
      wind?: number;
    }
  ) {
    this.localState = {
      ...localSnapshot,
      id: this.localId,
      name: this.localName,
      color: this.localColor,
      suitColor: this.localSuitColor,
      visorColor: this.localVisorColor,
    };

    const hasRemoteClients = this.totalRemoteClientCount() > 0;

    this.syncTimer += dt;
    if (this.syncTimer >= 0.05) {
      this.syncTimer = 0;
      if (this.mode === 'host' && hasRemoteClients) {
        this.broadcastRoster();
      } else if (this.mode === 'client') {
        this.sendFromClient({ type: 'player_state', state: this.localState });
      }
    }

    if (this.mode === 'host' && hasRemoteClients && exportWorld) {
      this.worldSyncTimer += dt;
      if (this.worldSyncTimer >= 0.1) {
        this.worldSyncTimer = 0;
        const { traffic, npcs, zombies, weather, wind } = exportWorld();
        this.broadcastFromHost({
          type: 'world_sync',
          traffic,
          npcs,
          zombies,
          weather,
          wind,
        });
      }
    }
  }

  private buildMembersList(): RoomMemberInfo[] {
    const members: RoomMemberInfo[] = [
      {
        id: this.localId,
        name: this.localName,
        color: this.localSuitColor || this.localColor,
        isHost: this.mode === 'host',
        isLocal: true,
        hp: this.localState.hp,
      },
    ];
    for (const s of this.playerStates.values()) {
      members.push({
        id: s.id,
        name: s.name,
        color: s.suitColor || s.color,
        isHost: false,
        isLocal: false,
        hp: s.hp,
      });
    }
    return members;
  }

  private broadcastRoster() {
    if (this.mode !== 'host') return;
    const members = this.buildMembersList();
    const states = [this.localState, ...Array.from(this.playerStates.values())];
    const voiceMap: Record<string, string> = {};
    for (const [k, v] of this.voicePeerIds.entries()) {
      voiceMap[k] = v;
    }
    const localVoiceId = this.getVoicePeerId();
    if (localVoiceId) {
      voiceMap[this.localId] = localVoiceId;
    }
    this.broadcastFromHost({ type: 'players_roster', members, states, voiceMap });
  }

  private broadcastFromHost(pkt: NetPacket, excludePeerId?: string) {
    if (this.wsClientIds.size > 0 && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'ws_relay',
          excludeId: excludePeerId,
          pkt,
        })
      );
    }

    for (const [id, conn] of this.clientConns.entries()) {
      if (id === excludePeerId) continue;
      if (conn.open) {
        conn.send(pkt);
      }
    }

    if (this.bc && this.bcClientIds.size > 0) {
      for (const bcId of this.bcClientIds) {
        if (bcId === excludePeerId) continue;
        this.bc.postMessage({
          kind: 'bc_pkt',
          senderId: this.localId,
          targetId: bcId,
          pkt,
        } satisfies BcEnvelope);
      }
    }
  }

  private emitMembersFromRoster(roster: RoomMemberInfo[]) {
    const mapped = roster.map((m) => ({
      ...m,
      isLocal: m.id === this.localId,
    }));
    this.callbacks.onStatusChange({
      mode: this.mode,
      roomId: this.roomId,
      connecting: this.connecting,
      error: this.errorMsg,
      micEnabled: this.micEnabled,
      voiceError: this.voiceError,
      members: mapped,
    });
  }

  private emitStatus() {
    this.callbacks.onStatusChange({
      mode: this.mode,
      roomId: this.roomId,
      connecting: this.connecting,
      error: this.errorMsg,
      micEnabled: this.micEnabled,
      voiceError: this.voiceError,
      members: this.buildMembersList(),
    });
  }

  private teardownConnections() {
    this.clearWatchdog();
    this.stopVoiceStream();

    if (this.wsReconnectTimer !== null) {
      window.clearTimeout(this.wsReconnectTimer);
      this.wsReconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.wsReady = false;
    this.wsConnectedAsClient = false;
    this.wsClientIds.clear();

    if (this.bc) {
      if (this.usingBroadcastClient) {
        try {
          this.bc.postMessage({ kind: 'bc_leave', senderId: this.localId } satisfies BcEnvelope);
        } catch {
          // ignore
        }
      }
      try {
        this.bc.close();
      } catch {
        // ignore
      }
      this.bc = null;
    }
    this.bcClientIds.clear();
    this.bcHostFound = false;
    this.usingBroadcastClient = false;

    for (const conn of this.clientConns.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.clientConns.clear();
    this.clientColors.clear();
    this.voicePeerIds.clear();
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }
    this.peerOpen = false;
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.playerStates.clear();
    this.knownRosterIds = [];
    this.callbacks.onRemotePlayersSync([]);
  }

  public dispose() {
    this.disposed = true;
    this.teardownConnections();
  }
}

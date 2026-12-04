import type {
  Room,
  RemoteParticipant,
  RemoteTrack,
  RemoteTrackPublication,
  LocalTrackPublication,
} from 'livekit-client';
import type { MapZone, PeerState } from '@playworks/shared';
import { api } from './api';

export interface SpatialLink {
  actorId: string;
  volume: number; // 0.1..1.0
  reason: 'private' | 'proximity' | 'spotlight';
}

export interface VideoTileState {
  id: string;
  identity: string;
  name: string;
  isLocal: boolean;
  isScreenShare: boolean;
  track: RemoteTrack | LocalTrackPublication['track'];
}

const OPEN_RADIUS_TILES = 5.2;
const QUIET_RADIUS_TILES = 1.6;

/**
 * Pure spatial audio/video connectivity evaluator.
 * - Spotlight: broadcast to entire floor.
 * - Private Zone: isolated 100% volume among peers inside the exact same private zone.
 * - Open/Lounge/Pods: Euclidean proximity radius with linear attenuation (reduced in Focus/Quiet Mode).
 */
export function computeSpatialLinks(
  local: { x: number; y: number; zoneId: string | null; quietMode: boolean },
  peers: PeerState[],
  zones: MapZone[],
  currentFloorIndex: number,
  selfActorId: string | null,
): Map<string, SpatialLink> {
  const result = new Map<string, SpatialLink>();
  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const localZone = local.zoneId ? zoneById.get(local.zoneId) : null;
  const localInPrivate = localZone?.kind === 'private';
  const radius = local.quietMode ? QUIET_RADIUS_TILES : OPEN_RADIUS_TILES;

  for (const peer of peers) {
    if (peer.actorId === selfActorId) continue;
    if (peer.floorIndex !== currentFloorIndex) continue;

    const peerZone = peer.zoneId ? zoneById.get(peer.zoneId) : null;
    const peerInPrivate = peerZone?.kind === 'private';

    if (peerZone?.kind === 'spotlight' || localZone?.kind === 'spotlight') {
      result.set(peer.actorId, { actorId: peer.actorId, volume: 1.0, reason: 'spotlight' });
      continue;
    }

    if (localInPrivate || peerInPrivate) {
      if (localInPrivate && peerInPrivate && local.zoneId === peer.zoneId) {
        result.set(peer.actorId, { actorId: peer.actorId, volume: 1.0, reason: 'private' });
      }
      continue;
    }

    const dist = Math.hypot(peer.x - local.x, peer.y - local.y);
    if (dist <= radius) {
      const vol = Math.max(0.15, Math.min(1.0, 1 - dist / (radius + 0.8)));
      result.set(peer.actorId, { actorId: peer.actorId, volume: vol, reason: 'proximity' });
    }
  }

  return result;
}

export class LiveKitSpatialController {
  private room: Room | null = null;
  private audioElements = new Map<string, HTMLAudioElement>();
  private links = new Map<string, SpatialLink>();
  private slug: string;
  private floorIndex: number;
  private onStateChange: (state: {
    connected: boolean;
    micOn: boolean;
    camOn: boolean;
    screenOn: boolean;
    videos: VideoTileState[];
  }) => void;

  private micOn = false;
  private camOn = false;
  private screenOn = false;

  constructor(
    slug: string,
    floorIndex: number,
    onStateChange: LiveKitSpatialController['onStateChange'],
  ) {
    this.slug = slug;
    this.floorIndex = floorIndex;
    this.onStateChange = onStateChange;
  }

  async ensureConnected(): Promise<void> {
    if (this.room && this.room.state === 'connected') return;

    const [tokenRes, lk] = await Promise.all([
      api.rooms.livekitToken(this.slug, this.floorIndex),
      import('livekit-client'),
    ]);

    const resolution =
      tokenRes.videoQuality === '1080p'
        ? lk.VideoPresets.h1080.resolution
        : tokenRes.videoQuality === '720p'
          ? lk.VideoPresets.h720.resolution
          : lk.VideoPresets.h360.resolution;

    const room = new lk.Room({
      adaptiveStream: true,
      dynacast: true,
      videoCaptureDefaults: { resolution },
    });

    room.on(lk.RoomEvent.TrackSubscribed, (track, pub, participant) => {
      this.handleTrackSubscribed(track, pub, participant);
      this.emitState();
    });

    room.on(lk.RoomEvent.TrackUnsubscribed, (track, _pub, participant) => {
      if (track.kind === 'audio') {
        this.detachAudio(participant.identity);
      }
      this.emitState();
    });

    room.on(lk.RoomEvent.TrackPublished, () => {
      this.applySubscriptions();
      this.emitState();
    });

    room.on(lk.RoomEvent.LocalTrackPublished, () => this.emitState());
    room.on(lk.RoomEvent.LocalTrackUnpublished, () => this.emitState());
    room.on(lk.RoomEvent.ParticipantConnected, () => this.applySubscriptions());
    room.on(lk.RoomEvent.ParticipantDisconnected, (p) => {
      this.detachAudio(p.identity);
      this.emitState();
    });
    room.on(lk.RoomEvent.Disconnected, () => {
      this.micOn = false;
      this.camOn = false;
      this.screenOn = false;
      this.cleanupAudio();
      this.emitState();
    });

    await room.connect(tokenRes.url, tokenRes.token, {
      autoSubscribe: false,
    });

    this.room = room;
    this.applySubscriptions();
    this.emitState();
  }

  updateSpatialLinks(links: Map<string, SpatialLink>): void {
    this.links = links;
    this.applySubscriptions();
  }

  private applySubscriptions(): void {
    if (!this.room || this.room.state !== 'connected') return;
    for (const participant of this.room.remoteParticipants.values()) {
      const link = this.links.get(participant.identity);
      const shouldSub = Boolean(link);
      for (const pub of participant.trackPublications.values()) {
        const remotePub = pub as RemoteTrackPublication;
        if (remotePub.isSubscribed !== shouldSub) {
          remotePub.setSubscribed(shouldSub);
        }
      }
      const audioEl = this.audioElements.get(participant.identity);
      if (audioEl && link) {
        audioEl.volume = link.volume;
      }
    }
  }

  private handleTrackSubscribed(
    track: RemoteTrack,
    _pub: RemoteTrackPublication,
    participant: RemoteParticipant,
  ): void {
    if (track.kind === 'audio') {
      this.detachAudio(participant.identity);
      const el = track.attach() as HTMLAudioElement;
      el.autoplay = true;
      const link = this.links.get(participant.identity);
      el.volume = link ? link.volume : 1.0;
      document.body.appendChild(el);
      this.audioElements.set(participant.identity, el);
    }
  }

  private detachAudio(identity: string): void {
    const el = this.audioElements.get(identity);
    if (el) {
      el.remove();
      this.audioElements.delete(identity);
    }
  }

  private cleanupAudio(): void {
    for (const el of this.audioElements.values()) {
      el.remove();
    }
    this.audioElements.clear();
  }

  async toggleMic(): Promise<boolean> {
    await this.ensureConnected();
    const next = !this.micOn;
    await this.room!.localParticipant.setMicrophoneEnabled(next);
    this.micOn = next;
    this.emitState();
    return next;
  }

  async toggleCamera(): Promise<boolean> {
    await this.ensureConnected();
    const next = !this.camOn;
    await this.room!.localParticipant.setCameraEnabled(next);
    this.camOn = next;
    this.emitState();
    return next;
  }

  async toggleScreenShare(): Promise<boolean> {
    await this.ensureConnected();
    const next = !this.screenOn;
    await this.room!.localParticipant.setScreenShareEnabled(next);
    this.screenOn = next;
    this.emitState();
    return next;
  }

  private collectVideos(): VideoTileState[] {
    if (!this.room || this.room.state !== 'connected') return [];
    const list: VideoTileState[] = [];

    const lp = this.room.localParticipant;
    for (const pub of lp.videoTrackPublications.values()) {
      if (!pub.track || pub.isMuted) continue;
      list.push({
        id: `local-${pub.source}`,
        identity: lp.identity,
        name: lp.name || 'Kamu',
        isLocal: true,
        isScreenShare: pub.source === 'screen_share',
        track: pub.track,
      });
    }

    for (const p of this.room.remoteParticipants.values()) {
      for (const pub of p.videoTrackPublications.values()) {
        if (!pub.isSubscribed || !pub.track || pub.isMuted) continue;
        list.push({
          id: `${p.identity}-${pub.source}`,
          identity: p.identity,
          name: p.name || p.identity,
          isLocal: false,
          isScreenShare: pub.source === 'screen_share',
          track: pub.track,
        });
      }
    }
    return list;
  }

  private emitState(): void {
    this.onStateChange({
      connected: Boolean(this.room && this.room.state === 'connected'),
      micOn: this.micOn,
      camOn: this.camOn,
      screenOn: this.screenOn,
      videos: this.collectVideos(),
    });
  }

  disconnect(): void {
    this.cleanupAudio();
    void this.room?.disconnect();
    this.room = null;
    this.micOn = false;
    this.camOn = false;
    this.screenOn = false;
  }
}

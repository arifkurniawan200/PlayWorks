---
name: livekit-spatial-sfu
description: "LiveKit SFU integration for 2D virtual offices using livekit-server-sdk v2 and livekit-client. Covers token minting, selective track subscription for Private Zones, proximity audio attenuation, Spotlight broadcast, and PiP screen sharing."
---

# LiveKit Spatial SFU (PlayWorks Pattern)

Sources: `livekit/livekit`, `livekit/node-sdks` (`livekit-server-sdk` v2), `livekit/client-sdk-js` (`livekit-client`).

## Backend: Token Minting (`livekit-server-sdk` v2)
- Mint short-lived JWT tokens per `workspaceId + floorId` room (`room: "ws_<id>_f<floor>"`).
- Always enforce workspace plan limits (`max_concurrent_users`, `max_guests_concurrent`) before issuing tokens.
- Use `AccessToken` from `livekit-server-sdk`:
  ```ts
  import { AccessToken } from 'livekit-server-sdk';
  const at = new AccessToken(apiKey, apiSecret, { identity: userId, name: displayName, ttl: '2h' });
  at.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true });
  const token = await at.toJwt();
  ```

## Frontend: Selective Track Subscription (`livekit-client`)
- **CRITICAL for Virtual Office**: Connect with `autoSubscribe: false` so clients do NOT pull audio/video from everyone in the building!
- Lazy-load `livekit-client` via dynamic `import('livekit-client')` so Landing, Dashboard, and initial office load remain ultra-lightweight.
- Re-evaluate spatial visibility whenever local/remote `(x, y, zoneId, quietMode, spotlight)` updates:
  1. **Spotlight Tile**: Subscribe to any speaker on a Spotlight tile across the entire floor.
  2. **Private Zone Isolation**: If local user is in `privateZoneId`, subscribe ONLY to remote participants with the exact same `privateZoneId` (unless Spotlight). If outside, never subscribe to users inside a Private Zone.
  3. **Proximity Radius**: In open areas, compute Euclidean tile distance `d`. Subscribe when `d <= radius` (radius ~1.6 in Quiet/Focus Mode, ~5.2 in Open Area) and call `remoteTrackPublication.setSubscribed(shouldSubscribe)`.
  4. **Audio Attenuation**: Adjust remote audio element volume smoothly based on tile distance in open areas; `1.0` in Private Zones.

## Screen Share & Media Hygiene
- Publish camera/mic lazily (muted by default on join).
- Respect workspace plan `videoQuality` (`480p` on Starter vs `720p`/`1080p` on Pro/Business).
- Detect `screen_share` video tracks on subscribed participants to render the Top-Center floating PiP preview (`Berbagi Layar`).
- Always clean up attached `<audio>`/`<video>` elements and call `room.disconnect()` on floor switch or unmount.

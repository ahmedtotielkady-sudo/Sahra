import { AccessToken } from 'livekit-server-sdk';
import { z } from 'zod';

const roomIdSchema = z.string().trim().min(1).max(160);

export function mountLiveKitRoutes(app, { requireAuth, roomPermission }) {
  app.post('/api/rooms/:roomId/livekit-token', requireAuth, async (req, res, next) => {
    try {
      const roomId = roomIdSchema.parse(req.params.roomId);
      const permission = await roomPermission(roomId, req.claims.sub);
      if (!permission.allowed) return res.status(404).json({ error: 'ROOM_NOT_FOUND' });

      const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
      if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
        return res.status(503).json({ error: 'VOICE_SERVICE_NOT_CONFIGURED' });
      }
      if (!/^wss:\/\//i.test(LIVEKIT_URL)) {
        return res.status(503).json({ error: 'VOICE_SERVICE_MISCONFIGURED' });
      }

      // Use opaque internal IDs, never email addresses or display names, as LiveKit identities.
      const identity = String(req.claims.sub);
      const roomName = `sahra-${roomId}`;
      const token = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
        identity,
        ttl: '1h'
      });
      token.addGrant({
        roomJoin: true,
        room: roomName,
        canPublish: true,
        canSubscribe: true
      });
      res.json({ serverUrl: LIVEKIT_URL, roomName, identity, token: await token.toJwt(), expiresIn: 3600 });
    } catch (error) { next(error); }
  });
}

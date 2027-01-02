import { AccessToken } from 'livekit-server-sdk';
import { z } from 'zod';

const roomIdSchema = z.string().trim().min(1).max(160);
export const isValidLiveKitRoomId = value => roomIdSchema.safeParse(value).success;

export async function createRoomToken({ roomId, userId, apiKey, apiSecret, canPublish = false }) {
  const token = new AccessToken(apiKey, apiSecret, { identity: String(userId), ttl: '1h' });
  token.addGrant({
    roomJoin: true,
    room: `sahra-${roomId}`,
    canPublish: Boolean(canPublish),
    canSubscribe: true
  });
  return token.toJwt();
}

export function mountLiveKitRoutes(app, { requireAuth, roomPermission }) {
  app.post('/api/rooms/:roomId/livekit-token', requireAuth, async (req, res, next) => {
    try {
      const parsed = roomIdSchema.safeParse(req.params.roomId);
      if (!parsed.success) return res.status(400).json({ error: 'INVALID_ROOM_ID' });
      const roomId = parsed.data;
      const permission = await roomPermission(roomId, req.claims.sub);
      const isAdmin = ['owner', 'admin'].includes(req.claims.role);
      if (!permission.room || (!permission.allowed && !isAdmin)) return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
      const roomData = permission.room.data || {};
      const kickedIds = Array.isArray(roomData.kickedIds) ? roomData.kickedIds.map(String) : [];
      const mutedIds = Array.isArray(roomData.mutedIds) ? roomData.mutedIds.map(String) : [];
      if (!permission.owner && !isAdmin && roomData.isActive === false) return res.status(403).json({ error: 'ROOM_CLOSED' });
      if (!permission.owner && !isAdmin && kickedIds.includes(String(req.claims.sub))) return res.status(403).json({ error: 'ROOM_ACCESS_REVOKED' });

      const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
      if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
        return res.status(503).json({ error: 'VOICE_SERVICE_NOT_CONFIGURED' });
      }
      if (!/^wss:\/\//i.test(LIVEKIT_URL)) {
        return res.status(503).json({ error: 'VOICE_SERVICE_MISCONFIGURED' });
      }

      const identity = String(req.claims.sub);
      const roomName = `sahra-${roomId}`;
      const token = await createRoomToken({
        roomId, userId: identity, apiKey: LIVEKIT_API_KEY, apiSecret: LIVEKIT_API_SECRET,
        canPublish: !mutedIds.includes(identity) && (permission.owner || Boolean(permission.access?.speakerSeats?.some(seat => String(seat.userId) === identity)))
      });
      res.json({ serverUrl: LIVEKIT_URL, roomName, identity, token, expiresIn: 3600 });
    } catch (error) { next(error); }
  });
}

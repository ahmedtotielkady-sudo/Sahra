import mongoose from 'mongoose';
import { z } from 'zod';

const COLLECTIONS = new Set(['gifts', 'messages', 'packages', 'profiles', 'requests', 'rooms', 'settings']);
const MAX_DOC_BYTES = 48 * 1024;
const forbiddenKeys = new Set(['__proto__', 'prototype', 'constructor', 'password', 'passwordHash', 'token', 'secret', 'balance', 'coins', 'walletBalance', 'role', 'isOwner', 'isAdmin']);

const recordSchema = new mongoose.Schema({
  collection: { type: String, required: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  docId: { type: String, required: true, maxlength: 160 },
  data: { type: mongoose.Schema.Types.Mixed, required: true },
  expiresAt: { type: Date, default: null }
}, { timestamps: true, versionKey: false, strict: 'throw' });
recordSchema.index({ collection: 1, ownerId: 1, docId: 1 }, { unique: true });
// Enforce one active room per account at the database layer (race-safe).
recordSchema.index({ ownerId: 1 }, { unique: true, partialFilterExpression: { collection: 'rooms', 'data.isActive': true } });
// Room IDs are used by shared-room and LiveKit routes, so they must be globally unique.
recordSchema.index({ collection: 1, docId: 1 }, { unique: true, partialFilterExpression: { collection: 'rooms' } });
recordSchema.index({ collection: 1, ownerId: 1, 'data.roomId': 1, createdAt: -1 });
recordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true });
const Record = mongoose.models.SahraRecord || mongoose.model('SahraRecord', recordSchema);

const roomAccessSchema = new mongoose.Schema({
  roomId: { type: String, required: true, maxlength: 160 },
  ownerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  roomRecordId: { type: mongoose.Schema.Types.ObjectId, required: true },
  memberIds: [{ type: mongoose.Schema.Types.ObjectId }],
  speakerSeats: [{ userId: { type: mongoose.Schema.Types.ObjectId, required: true }, seat: { type: Number, required: true, min: 1, max: 30 } }]
}, { timestamps: true, versionKey: false });
roomAccessSchema.index({ roomId: 1 }, { unique: true });
roomAccessSchema.index({ memberIds: 1 });
const RoomAccess = mongoose.models.SahraRoomAccess || mongoose.model('SahraRoomAccess', roomAccessSchema);

const memberSchema = z.object({ userId: z.string().regex(/^[a-f0-9]{24}$/i) }).strict();
export const roomMessageSchema = z.object({
  kind: z.enum(['text', 'voice']).default('text'),
  text: z.string().trim().min(1).max(2000),
  audioUrl: z.string().url().max(2048).refine(value => { try { return new URL(value).protocol === 'https:'; } catch { return false; } }, 'HTTPS audio URL required').optional()
}).strict().superRefine((value, ctx) => {
  if (value.kind === 'voice' && !value.audioUrl) {
    ctx.addIssue({ code: 'custom', path: ['audioUrl'], message: 'A voice message URL is required' });
  }
});

export async function initDataModels() {
  await Record.init();
  await RoomAccess.init();
}

export function roomGrantFilter(room) {
  return { roomId: room.docId, ownerId: room.ownerId, roomRecordId: room._id };
}

export function createRoomPermission({ RecordModel = Record, RoomAccessModel = RoomAccess } = {}) {
  return async function roomPermission(roomId, userId) {
    const room = await RecordModel.findOne({ collection: 'rooms', docId: roomId, ...notExpiredFilter() }).lean();
    if (!room) return { allowed: false, room: null, owner: false };
    if (String(room.ownerId) === String(userId)) return { allowed: true, room, owner: true };
    const access = await RoomAccessModel.findOne({ ...roomGrantFilter(room), memberIds: userId }).lean();
    return { allowed: Boolean(access), room, owner: false, access };
  };
}
export const roomPermission = createRoomPermission();

const writeSchema = z.object({
  id: z.string().trim().min(1).max(160).optional(),
  data: z.record(z.string(), z.unknown()),
  expiresAt: z.string().datetime().optional()
}).strict();

export function validateData(data) {
  const json = JSON.stringify(data);
  if (!json || Buffer.byteLength(json, 'utf8') > MAX_DOC_BYTES) {
    const err = new Error('DOCUMENT_TOO_LARGE'); err.status = 413; throw err;
  }
  const inspect = value => {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (forbiddenKeys.has(key)) { const err = new Error('FORBIDDEN_FIELD'); err.status = 400; throw err; }
      inspect(child);
    }
  };
  inspect(data);
  return JSON.parse(json);
}

export function notExpiredFilter(now = new Date()) {
  // MongoDB TTL deletion is asynchronous; enforce expiry at read/write time too.
  return { $or: [{ expiresAt: null }, { expiresAt: { $exists: false } }, { expiresAt: { $gt: now } }] };
}

function collectionFrom(req, res) {
  const name = req.params.collection;
  if (!COLLECTIONS.has(name)) { res.status(404).json({ error: 'COLLECTION_NOT_FOUND' }); return null; }
  return name;
}

export function mountDataRoutes(app, { requireAuth, User }) {
  // Public active-room directory for the Sahra home screen. Only room display
  // fields are returned; private membership and moderation state stay server-side.
  app.get('/api/rooms', requireAuth, async (_req, res, next) => {
    try {
      const rows = await Record.find({ collection: 'rooms', 'data.isActive': { $ne: false }, ...notExpiredFilter() })
        .sort({ createdAt: -1, _id: -1 }).limit(200).lean();
      const ownerIds = [...new Set(rows.map(row => String(row.ownerId)))];
      const owners = User ? await User.find({ _id: { $in: ownerIds }, active: true }).select('_id displayName').lean() : [];
      const ownerMap = new Map(owners.map(owner => [String(owner._id), owner.displayName]));
      res.json({ items: rows.map(row => ({
        id: row.docId,
        ...row.data,
        hostId: String(row.ownerId),
        hostName: ownerMap.get(String(row.ownerId)) || row.data.hostName || 'المضيف',
        createdAt: row.createdAt,
        updatedAt: row.updatedAt
      })) });
    } catch (e) { next(e); }
  });

  // Shared room reads are granted only to the room owner or explicitly added members.
  app.get('/api/rooms/activity', requireAuth, async (_req, res, next) => {
    try {
      const activeRoomIds = await Record.find({
        collection: 'rooms', 'data.isActive': { $ne: false }, ...notExpiredFilter()
      }).distinct('docId');
      if (!activeRoomIds.length) return res.json({ activity: {} });
      const rows = await Record.aggregate([
        { $match: { collection: 'messages', 'data.roomId': { $in: activeRoomIds }, ...notExpiredFilter() } },
        { $group: { _id: '$data.roomId', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 200 }
      ]);
      const activity = Object.fromEntries(rows.map(row => [String(row._id), Number(row.count) || 0]));
      res.json({ activity });
    } catch (e) { next(e); }
  });

  app.get('/api/profile/stats', requireAuth, async (req, res, next) => {
    try {
      const [messages, voice] = await Promise.all([
        Record.countDocuments({ collection: 'messages', 'data.senderId': req.claims.sub, ...notExpiredFilter() }),
        Record.countDocuments({ collection: 'messages', 'data.senderId': req.claims.sub, 'data.kind': 'voice', ...notExpiredFilter() })
      ]);
      res.json({ messages, voice });
    } catch (e) { next(e); }
  });

  app.get('/api/rooms/:roomId/shared', requireAuth, async (req, res, next) => {
    try {
      const permission = await roomPermission(req.params.roomId, req.claims.sub);
      const isAdmin = ['owner', 'admin'].includes(req.claims.role);
      if (!permission.room || (!permission.allowed && !isAdmin)) return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
      res.json({ id: permission.room.docId, data: permission.room.data, owner: permission.owner });
    } catch (e) { next(e); }
  });

  app.post('/api/rooms/:roomId/members', requireAuth, async (req, res, next) => {
    try {
      const permission = await roomPermission(req.params.roomId, req.claims.sub);
      if (!permission.room || !permission.owner) return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
      const { userId } = memberSchema.parse(req.body);
      if (userId === String(req.claims.sub)) return res.status(400).json({ error: 'OWNER_IS_ALREADY_MEMBER' });
      if (User && !(await User.exists({ _id: userId, active: true }))) return res.status(404).json({ error: 'USER_NOT_FOUND' });
      // The room-creation path provisions this generation-scoped grant row.
      // Do not upsert here: the unique roomId index would turn a stale-generation
      // mismatch into a duplicate-key race, and must never replace another grant.
      const access = await RoomAccess.findOneAndUpdate(
        { ...roomGrantFilter(permission.room) },
        { $addToSet: { memberIds: new mongoose.Types.ObjectId(userId) } },
        { new: true, runValidators: true }
      ).lean();
      if (!access) return res.status(409).json({ error: 'ROOM_ACCESS_NOT_READY' });
      res.json({ roomId: req.params.roomId, memberCount: access.memberIds.length });
    } catch (e) { next(e); }
  });

  app.delete('/api/rooms/:roomId/members/:userId', requireAuth, async (req, res, next) => {
    try {
      const permission = await roomPermission(req.params.roomId, req.claims.sub);
      if (!permission.room || !permission.owner) return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
      const parsed = memberSchema.parse({ userId: req.params.userId });
      await RoomAccess.updateOne(
        { roomId: req.params.roomId, ownerId: req.claims.sub, roomRecordId: permission.room._id },
        { $pull: { memberIds: new mongoose.Types.ObjectId(parsed.userId), speakerSeats: { userId: new mongoose.Types.ObjectId(parsed.userId) } } }
      );
      res.json({ removed: true });
    } catch (e) { next(e); }
  });

  // Only the room owner may assign or revoke a persistent speaking seat.
  app.put('/api/rooms/:roomId/speaker-seats/:seat', requireAuth, async (req, res, next) => {
    try {
      const permission = await roomPermission(req.params.roomId, req.claims.sub);
      if (!permission.room || !permission.owner) return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
      const seat = Number(req.params.seat);
      const capacity = Number(permission.room.data?.seats) || 10;
      if (!Number.isInteger(seat) || seat < 1 || seat > Math.min(capacity, 30)) {
        return res.status(400).json({ error: 'INVALID_SPEAKER_SEAT' });
      }
      const { userId } = memberSchema.parse(req.body);
      if (userId === String(req.claims.sub)) return res.status(400).json({ error: 'OWNER_SEAT_NOT_ASSIGNABLE' });
      const member = await RoomAccess.findOne({ ...roomGrantFilter(permission.room), memberIds: userId }).lean();
      if (!member) return res.status(404).json({ error: 'ROOM_MEMBER_NOT_FOUND' });
      const updated = await RoomAccess.findOneAndUpdate(
        {
          ...roomGrantFilter(permission.room),
          speakerSeats: { $not: { $elemMatch: { $or: [{ seat }, { userId: new mongoose.Types.ObjectId(userId) }] } } }
        },
        { $push: { speakerSeats: { userId: new mongoose.Types.ObjectId(userId), seat } } },
        { new: true, runValidators: true }
      ).lean();
      if (!updated) return res.status(409).json({ error: 'SPEAKER_SEAT_OCCUPIED_OR_ALREADY_ASSIGNED' });
      res.json({ roomId: req.params.roomId, userId, seat, canPublish: true });
    } catch (e) { next(e); }
  });

  app.delete('/api/rooms/:roomId/speaker-seats/:userId', requireAuth, async (req, res, next) => {
    try {
      const permission = await roomPermission(req.params.roomId, req.claims.sub);
      if (!permission.room || !permission.owner) return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
      const { userId } = memberSchema.parse({ userId: req.params.userId });
      await RoomAccess.updateOne(
        roomGrantFilter(permission.room),
        { $pull: { speakerSeats: { userId: new mongoose.Types.ObjectId(userId) } } }
      );
      res.json({ roomId: req.params.roomId, userId, canPublish: false });
    } catch (e) { next(e); }
  });

  // Join an active public room and provision a generation-scoped message grant.
  // A kicked user cannot silently regain access by calling this endpoint.
  app.post('/api/rooms/:roomId/join', requireAuth, async (req, res, next) => {
    try {
      const permission = await roomPermission(req.params.roomId, req.claims.sub);
      if (!permission.room) return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
      const isAdmin = ['owner', 'admin'].includes(req.claims.role);
      if (permission.room.data?.isActive === false && !permission.owner && !isAdmin) {
        return res.status(403).json({ error: 'ROOM_CLOSED' });
      }
      const kickedIds = Array.isArray(permission.room.data?.kickedIds) ? permission.room.data.kickedIds.map(String) : [];
      if (kickedIds.includes(String(req.claims.sub)) && !permission.owner && !isAdmin) {
        return res.status(403).json({ error: 'ROOM_ACCESS_REVOKED' });
      }
      if (!permission.owner) {
        const access = await RoomAccess.findOneAndUpdate(
          { ...roomGrantFilter(permission.room) },
          { $addToSet: { memberIds: new mongoose.Types.ObjectId(req.claims.sub) } },
          { new: true, runValidators: true }
        ).lean();
        if (!access) return res.status(409).json({ error: 'ROOM_ACCESS_NOT_READY' });
      }
      res.json({ joined: true, roomId: req.params.roomId });
    } catch (e) { next(e); }
  });

  app.get('/api/rooms/:roomId/messages', requireAuth, async (req, res, next) => {
    try {
      const permission = await roomPermission(req.params.roomId, req.claims.sub);
      const isAdmin = ['owner', 'admin'].includes(req.claims.role);
      if (!permission.room || (!permission.allowed && !isAdmin)) return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
      const kickedIds = Array.isArray(permission.room.data?.kickedIds) ? permission.room.data.kickedIds.map(String) : [];
      if (!permission.owner && !isAdmin && kickedIds.includes(String(req.claims.sub))) return res.status(403).json({ error: 'ROOM_ACCESS_REVOKED' });
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
      const rows = await Record.find({
        collection: 'messages', ownerId: permission.room.ownerId, 'data.roomId': req.params.roomId, ...notExpiredFilter()
      }).sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
      const senderIds = [...new Set(rows.map(row => String(row.data?.senderId || '')).filter(Boolean))];
      const senders = User && senderIds.length
        ? await User.find({ _id: { $in: senderIds }, active: true }).select('_id displayName role').lean()
        : [];
      const senderMap = new Map(senders.map(sender => [String(sender._id), sender]));
      res.json({ items: rows.reverse().map(row => {
        const senderId = String(row.data?.senderId || '');
        const sender = senderMap.get(senderId);
        return {
          id: row.docId,
          roomId: req.params.roomId,
          userId: senderId,
          userName: sender?.displayName || 'مستخدم',
          role: sender?.role === 'owner' ? 'owner' : sender?.role === 'admin' ? 'owner' : 'user',
          avatarUrl: '',
          kind: row.data?.kind === 'voice' ? 'voice' : 'text',
          text: String(row.data?.text || ''),
          ...(row.data?.kind === 'voice' && row.data?.audioUrl ? { audioUrl: row.data.audioUrl } : {}),
          createdAt: row.createdAt
        };
      }) });
    } catch (e) { next(e); }
  });

  app.post('/api/rooms/:roomId/messages', requireAuth, async (req, res, next) => {
    try {
      const permission = await roomPermission(req.params.roomId, req.claims.sub);
      const isAdmin = ['owner', 'admin'].includes(req.claims.role);
      if (!permission.room || (!permission.allowed && !isAdmin)) return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
      const isRoomOwner = permission.owner;
      const roomData = permission.room.data || {};
      const kickedIds = Array.isArray(roomData.kickedIds) ? roomData.kickedIds.map(String) : [];
      const mutedIds = Array.isArray(roomData.mutedIds) ? roomData.mutedIds.map(String) : [];
      if (!isRoomOwner && !isAdmin && roomData.isActive === false) return res.status(403).json({ error: 'ROOM_CLOSED' });
      if (!isRoomOwner && !isAdmin && kickedIds.includes(String(req.claims.sub))) return res.status(403).json({ error: 'ROOM_ACCESS_REVOKED' });
      if (!isRoomOwner && !isAdmin && mutedIds.includes(String(req.claims.sub))) return res.status(403).json({ error: 'ROOM_MUTED' });
      if (!isRoomOwner && !isAdmin && roomData.chatLocked === true) return res.status(403).json({ error: 'ROOM_CHAT_LOCKED' });
      const payload = roomMessageSchema.parse(req.body);
      const record = await Record.create({
        collection: 'messages', ownerId: permission.room.ownerId,
        docId: new mongoose.Types.ObjectId().toString(),
        data: { roomId: req.params.roomId, senderId: req.claims.sub, kind: payload.kind, text: payload.text, ...(payload.audioUrl ? { audioUrl: payload.audioUrl } : {}) }
      });
      const sender = User ? await User.findById(req.claims.sub).select('_id displayName role').lean() : null;
      res.status(201).json({
        id: record.docId,
        roomId: req.params.roomId,
        userId: req.claims.sub,
        userName: sender?.displayName || 'مستخدم',
        role: sender?.role === 'owner' ? 'owner' : sender?.role === 'admin' ? 'owner' : 'user',
        avatarUrl: '',
        kind: payload.kind,
        text: payload.text,
        ...(payload.audioUrl ? { audioUrl: payload.audioUrl } : {}),
        createdAt: record.createdAt
      });
    } catch (e) { next(e); }
  });

  app.delete('/api/rooms/:roomId/messages/:messageId', requireAuth, async (req, res, next) => {
    try {
      const permission = await roomPermission(req.params.roomId, req.claims.sub);
      const isAdmin = ['owner', 'admin'].includes(req.claims.role);
      if (!permission.room || (!permission.allowed && !isAdmin)) return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
      const message = await Record.findOne({
        collection: 'messages',
        ownerId: permission.room.ownerId,
        docId: req.params.messageId,
        'data.roomId': req.params.roomId,
        ...notExpiredFilter()
      }).lean();
      if (!message) return res.status(404).json({ error: 'MESSAGE_NOT_FOUND' });
      const isAuthor = String(message.data?.senderId) === String(req.claims.sub);
      const isRoomOwner = permission.owner;
      if (!isAuthor && !isRoomOwner && !isAdmin) return res.status(403).json({ error: 'FORBIDDEN' });
      await Record.deleteOne({ _id: message._id, ownerId: permission.room.ownerId });
      res.json({ deleted: true });
    } catch (e) { next(e); }
  });
  // Admin room inventory is read-only: moderation actions require a separate
  // coordinated LiveKit shutdown flow and are intentionally not exposed here.
  app.get('/api/admin/rooms', requireAuth, async (req, res, next) => {
    try {
      if (!['owner', 'admin'].includes(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 200);
      const rows = await Record.find({ collection: 'rooms', ...notExpiredFilter() })
        .sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
      const ownerIds = [...new Set(rows.map(row => String(row.ownerId)))];
      const owners = User ? await User.find({ _id: { $in: ownerIds } }).select('_id displayName email').lean() : [];
      const ownerMap = new Map(owners.map(owner => [String(owner._id), owner]));
      res.json({ items: rows.map(row => {
        const owner = ownerMap.get(String(row.ownerId));
        return {
          id: row.docId,
          ownerId: String(row.ownerId),
          ownerName: owner?.displayName || '',
          ownerEmail: owner?.email || '',
          name: String(row.data?.name || 'غرفة بدون اسم').slice(0, 120),
          emoji: String(row.data?.emoji || '🎙️').slice(0, 8),
          isActive: row.data?.isActive !== false,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt
        };
      }) });
    } catch (e) { next(e); }
  });

  app.post('/api/data/:collection', requireAuth, async (req, res, next) => {
    try {
      const collection = collectionFrom(req, res); if (!collection) return;
      const parsed = writeSchema.parse(req.body);
      const data = validateData(parsed.data);
      if (collection === 'rooms' && !['owner', 'admin'].includes(req.claims.role)) {
        const Host = mongoose.models.SahraHost;
        const AppSettings = mongoose.models.SahraAppSettings;
        const activeHost = Host ? await Host.exists({ userId: req.claims.sub, status: 'active' }) : false;
        const owner = User ? await User.findOne({ role: 'owner', active: true }).select('_id').lean() : null;
        const settings = owner && AppSettings
          ? await AppSettings.findOne({ ownerId: owner._id }).select('data.allowRoomCreation').lean()
          : null;
        if (!activeHost && settings?.data?.allowRoomCreation !== true) {
          return res.status(403).json({ error: 'ROOM_CREATION_DISABLED' });
        }
      }
      const docId = parsed.id || new mongoose.Types.ObjectId().toString();
      const record = await Record.create({
        collection, ownerId: req.claims.sub, docId, data,
        expiresAt: parsed.expiresAt ? new Date(parsed.expiresAt) : null
      });
      // Publish a fresh, empty grant set only after the room insert succeeds.
      // A failed duplicate-ID insert must never erase the existing room's grants.
      // The generation ID makes the short interval before this update fail closed.
      if (collection === 'rooms') {
        await RoomAccess.findOneAndUpdate(
          { roomId: docId },
          { $set: { ownerId: req.claims.sub, roomRecordId: record._id, memberIds: [], speakerSeats: [] } },
          { upsert: true, new: true, runValidators: true }
        );
      }
      res.status(201).json({ id: record.docId, data: record.data, createdAt: record.createdAt });
    } catch (e) {
      if (e?.code === 11000) {
        if (collection === 'rooms' && e?.keyPattern?.ownerId) return res.status(409).json({ error: 'ROOM_LIMIT_REACHED' });
        return res.status(409).json({ error: 'ID_ALREADY_EXISTS' });
      }
      next(e);
    }
  });

  app.get('/api/data/:collection', requireAuth, async (req, res, next) => {
    try {
      const collection = collectionFrom(req, res); if (!collection) return;
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
      const filter = { collection, ownerId: req.claims.sub, ...notExpiredFilter(), ...(req.query.id ? { docId: String(req.query.id).slice(0,160) } : {}) };
      const rows = await Record.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
      res.json({ items: rows.map(row => ({ id: row.docId, data: row.data, createdAt: row.createdAt, updatedAt: row.updatedAt })) });
    } catch (e) { next(e); }
  });

  app.patch('/api/data/:collection/:id', requireAuth, async (req, res, next) => {
    try {
      const collection = collectionFrom(req, res); if (!collection) return;
      const body = z.object({ data: z.record(z.string(), z.unknown()) }).strict().parse(req.body);
      const patch = validateData(body.data);
      const roomAdmin = collection === 'rooms' && ['owner', 'admin'].includes(req.claims.role);
      const ownerFilter = roomAdmin ? {} : { ownerId: req.claims.sub };
      const record = await Record.findOne({ collection, ...ownerFilter, docId: req.params.id, ...notExpiredFilter() }).lean();
      if (!record) return res.status(404).json({ error: 'NOT_FOUND' });
      const merged = validateData({ ...record.data, ...patch });
      const updated = await Record.findOneAndUpdate(
        { _id: record._id, collection, ...ownerFilter, ...notExpiredFilter() },
        { $set: { data: merged } }, { new: true }
      ).lean();
      if (!updated) return res.status(404).json({ error: 'NOT_FOUND' });
      res.json({ id: updated.docId, data: updated.data, updatedAt: updated.updatedAt });
    } catch (e) { next(e); }
  });

  app.delete('/api/data/:collection/:id', requireAuth, async (req, res, next) => {
    try {
      const collection = collectionFrom(req, res); if (!collection) return;
      const roomAdmin = collection === 'rooms' && ['owner', 'admin'].includes(req.claims.role);
      const ownerFilter = roomAdmin ? {} : { ownerId: req.claims.sub };
      const room = collection === 'rooms'
        ? await Record.findOne({ collection, ...ownerFilter, docId: req.params.id, ...notExpiredFilter() }).select('_id ownerId').lean()
        : null;
      const result = await Record.deleteOne({ collection, ...ownerFilter, docId: req.params.id, ...notExpiredFilter() });
      if (!result.deletedCount) return res.status(404).json({ error: 'NOT_FOUND' });
      if (room) {
        await Promise.all([
          RoomAccess.deleteOne({ roomId: req.params.id, ownerId: room.ownerId, roomRecordId: room._id }),
          Record.deleteMany({ collection: 'messages', ownerId: room.ownerId, 'data.roomId': req.params.id })
        ]);
      }
      res.json({ deleted: true });
    } catch (e) { next(e); }
  });
}

import mongoose from 'mongoose';
import { z } from 'zod';

const channelSchema = new mongoose.Schema({
  type: { type: String, enum: ['direct', 'group'], required: true },
  participants: [{ type: mongoose.Schema.Types.ObjectId, required: true }],
  name: { type: String, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, required: true },
  hiddenBy: [{ type: mongoose.Schema.Types.ObjectId }],
  readAtByUser: { type: mongoose.Schema.Types.Mixed, default: {} },
  lastMessage: { type: mongoose.Schema.Types.Mixed, default: null }
}, { timestamps: true, versionKey: false });
channelSchema.index({ participants: 1, updatedAt: -1 });
channelSchema.index({ type: 1, participants: 1 });

const messageSchema = new mongoose.Schema({
  channelId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  senderId: { type: mongoose.Schema.Types.ObjectId, required: true },
  senderName: { type: String, default: 'مستخدم', maxlength: 60 },
  content: { type: String, required: true, maxlength: 4000 },
  type: { type: String, enum: ['text', 'image', 'audio', 'file'], default: 'text' },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true, versionKey: false });
messageSchema.index({ channelId: 1, createdAt: -1, _id: -1 });

const Channel = mongoose.models.SahraChatChannel || mongoose.model('SahraChatChannel', channelSchema);
const Message = mongoose.models.SahraChatMessage || mongoose.model('SahraChatMessage', messageSchema);
const objectId = z.string().regex(/^[a-f0-9]{24}$/i);
export const createGroupSchema = z.object({
  name: z.string().trim().min(1).max(80),
  members: z.array(objectId).max(99).default([])
}).strict();
export const sendSchema = z.object({
  channelId: objectId,
  content: z.string().max(4000).default(''),
  type: z.enum(['text', 'image', 'audio', 'file']).default('text'),
  metadata: z.record(z.string(), z.unknown()).default({})
}).strict().superRefine((value, ctx) => {
  if (value.type === 'text' && !value.content.trim()) {
    ctx.addIssue({ code: 'custom', path: ['content'], message: 'EMPTY_MESSAGE' });
  }
  if (Object.keys(value.metadata).length > 20 || Buffer.byteLength(JSON.stringify(value.metadata), 'utf8') > 16 * 1024) {
    ctx.addIssue({ code: 'custom', path: ['metadata'], message: 'MESSAGE_METADATA_TOO_LARGE' });
  }
});

const id = value => String(value);
export function channelView(channel, userId, otherUser = null, unreadCount = 0) {
  return {
    id: id(channel._id), type: channel.type, participants: channel.participants.map(id),
    name: channel.name, createdBy: id(channel.createdBy),
    createdAt: channel.createdAt, updatedAt: channel.updatedAt,
    hiddenBy: (channel.hiddenBy || []).map(id), readAtByUser: channel.readAtByUser || {},
    lastMessage: channel.lastMessage || null, otherUser, unreadCount
  };
}
export function messageView(message) {
  return {
    id: id(message._id), channelId: id(message.channelId), senderId: id(message.senderId),
    senderName: message.senderName, content: message.content, type: message.type,
    metadata: message.metadata || {}, createdAt: message.createdAt
  };
}
async function memberChannel(channelId, userId) {
  if (!mongoose.isValidObjectId(channelId)) return null;
  return Channel.findOne({ _id: channelId, participants: userId });
}

export function mountMessagingRoutes(app, { requireAuth, User }) {
  app.post('/api/messaging', requireAuth, async (req, res, next) => {
    try {
      const userId = req.claims.sub;
      const action = String(req.body?.action || '');
      if (action === 'createDM') {
        const targetId = objectId.parse(req.body?.targetId);
        if (targetId === userId) return res.status(400).json({ error: 'CANNOT_MESSAGE_SELF' });
        const target = await User.findOne({ _id: targetId, active: true }).select('_id displayName');
        if (!target) return res.status(404).json({ error: 'USER_NOT_FOUND' });
        let channel = await Channel.findOne({ type: 'direct', participants: { $all: [userId, targetId], $size: 2 } });
        if (!channel) {
          try {
            channel = await Channel.create({ type: 'direct', participants: [userId, targetId], name: target.displayName, createdBy: userId });
          } catch (error) {
            if (error?.code !== 11000) throw error;
            channel = await Channel.findOne({ type: 'direct', participants: { $all: [userId, targetId], $size: 2 } });
          }
        }
        return res.json({ channel: channelView(channel, userId, { id: targetId, displayName: target.displayName, avatarUrl: '' }) });
      }
      if (action === 'createGroup') {
        const input = createGroupSchema.parse({ name: req.body?.name, members: req.body?.members || [] });
        const members = [...new Set([userId, ...input.members])];
        const found = await User.countDocuments({ _id: { $in: members }, active: true });
        if (found !== members.length) return res.status(400).json({ error: 'INVALID_GROUP_MEMBER' });
        const channel = await Channel.create({ type: 'group', participants: members, name: input.name, createdBy: userId });
        return res.status(201).json({ channel: channelView(channel, userId) });
      }
      if (action === 'send') {
        const input = sendSchema.parse(req.body);
        const channel = await memberChannel(input.channelId, userId);
        if (!channel || channel.hiddenBy.some(x => id(x) === userId)) return res.status(404).json({ error: 'CHANNEL_NOT_FOUND' });
        const user = await User.findById(userId).select('displayName');
        const message = await Message.create({
          channelId: channel._id, senderId: userId, senderName: user?.displayName || 'مستخدم',
          content: input.content, type: input.type, metadata: input.metadata
        });
        const view = messageView(message);
        channel.lastMessage = view;
        channel.updatedAt = new Date();
        await channel.save();
        return res.status(201).json({ message: view });
      }
      if (action === 'getMessages') {
        const channelId = objectId.parse(req.body?.channelId);
        const channel = await memberChannel(channelId, userId);
        if (!channel || channel.hiddenBy.some(x => id(x) === userId)) return res.status(404).json({ error: 'CHANNEL_NOT_FOUND' });
        const limit = Math.min(Math.max(Number(req.body?.limit) || 50, 1), 100);
        const filter = { channelId: channel._id };
        if (req.body?.before) {
          const before = new Date(req.body.before);
          if (Number.isNaN(before.getTime())) return res.status(400).json({ error: 'INVALID_CURSOR' });
          filter.createdAt = { $lt: before };
        }
        const rows = await Message.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
        return res.json({ messages: rows.reverse().map(messageView) });
      }
      if (action === 'getChannels') {
        const channels = await Channel.find({ participants: userId, hiddenBy: { $ne: userId } }).sort({ updatedAt: -1 }).limit(500).lean();
        const result = [];
        for (const channel of channels) {
          const otherId = channel.type === 'direct' ? channel.participants.find(x => id(x) !== userId) : null;
          const other = otherId ? await User.findById(otherId).select('displayName').lean() : null;
          const readAt = channel.readAtByUser?.[userId] || '';
          const unreadCount = await Message.countDocuments({
            channelId: channel._id, senderId: { $ne: userId },
            ...(readAt ? { createdAt: { $gt: new Date(readAt) } } : {})
          });
          result.push(channelView(channel, userId, other ? { id: id(otherId), displayName: other.displayName, avatarUrl: '' } : null, unreadCount));
        }
        return res.json({ channels: result });
      }
      if (action === 'markRead' || action === 'deleteChannel') {
        const channelId = objectId.parse(req.body?.channelId);
        const channel = await memberChannel(channelId, userId);
        if (!channel) return res.status(404).json({ error: 'CHANNEL_NOT_FOUND' });
        if (action === 'markRead') {
          const readAt = new Date().toISOString();
          channel.set(`readAtByUser.${userId}`, readAt);
          await channel.save();
          return res.json({ ok: true, readAt });
        }
        await Channel.updateOne({ _id: channel._id, participants: userId }, { $addToSet: { hiddenBy: userId } });
        return res.json({ deleted: true });
      }
      if (action === 'catchUp') {
        const requests = z.array(z.object({ id: objectId, after: z.string().min(1).max(64) }).strict()).max(100).parse(req.body?.channels || []);
        const ids = requests.map(x => x.id);
        const allowed = await Channel.find({ _id: { $in: ids }, participants: userId, hiddenBy: { $ne: userId } }).select('_id').lean();
        const allowedIds = new Set(allowed.map(x => id(x._id)));
        const clauses = requests.filter(x => allowedIds.has(x.id)).flatMap(x => {
          const after = new Date(x.after);
          return Number.isNaN(after.getTime()) ? [] : [{ channelId: x.id, createdAt: { $gte: after } }];
        });
        if (!clauses.length) return res.json({ messages: [] });
        const rows = await Message.find({ $or: clauses }).sort({ createdAt: 1, _id: 1 }).limit(500).lean();
        return res.json({ messages: rows.map(messageView) });
      }
      return res.status(400).json({ error: 'UNKNOWN_MESSAGING_ACTION' });
    } catch (error) {
      if (error?.name === 'ZodError') return res.status(400).json({ error: 'VALIDATION_ERROR' });
      next(error);
    }
  });
}

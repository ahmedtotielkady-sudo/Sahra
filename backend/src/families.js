import mongoose from 'mongoose';
import { z } from 'zod';

const familySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 50 },
  photoUrl: { type: String, default: '', maxlength: 2048 },
  ownerId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  ownerName: { type: String, default: '', maxlength: 60 },
  memberIds: [{ type: mongoose.Schema.Types.ObjectId }],
  moderatorIds: [{ type: mongoose.Schema.Types.ObjectId }],
  closed: { type: Boolean, default: false }
}, { timestamps: true, versionKey: false, strict: 'throw' });
familySchema.index({ memberIds: 1, updatedAt: -1 });
const Family = mongoose.models.SahraFamily || mongoose.model('SahraFamily', familySchema);

const messageSchema = new mongoose.Schema({
  familyId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  senderId: { type: mongoose.Schema.Types.ObjectId, required: true },
  senderName: { type: String, required: true, maxlength: 60 },
  kind: { type: String, enum: ['text', 'image'], default: 'text' },
  body: { type: String, required: true, maxlength: 4000 }
}, { timestamps: true, versionKey: false, strict: 'throw' });
messageSchema.index({ familyId: 1, createdAt: -1 });
const FamilyMessage = mongoose.models.SahraFamilyMessage || mongoose.model('SahraFamilyMessage', messageSchema);

const idSchema = z.string().regex(/^[a-f0-9]{24}$/i);
const createSchema = z.object({
  name: z.string().trim().min(2).max(50),
  photoUrl: z.string().trim().max(2048).optional().default('')
}).strict();
const memberSchema = z.object({ userId: idSchema }).strict();
const messageInput = z.object({
  kind: z.enum(['text', 'image']).default('text'),
  body: z.string().trim().min(1).max(4000)
}).strict();

const fail = (res, status, error) => res.status(status).json({ error });
const isAppOwner = req => req.claims?.role === 'owner' || req.claims?.role === 'admin';
const isFamilyOwner = (family, req) => String(family.ownerId) === String(req.claims.sub);
const isModerator = (family, req) => family.moderatorIds.some(id => String(id) === String(req.claims.sub));
const isMember = (family, req) => family.memberIds.some(id => String(id) === String(req.claims.sub));
const publicFamily = f => ({
  id: String(f._id), name: f.name, photoUrl: f.photoUrl,
  ownerId: String(f.ownerId), ownerName: f.ownerName || '', memberIds: f.memberIds.map(String),
  moderatorIds: f.moderatorIds.map(String), closed: f.closed,
  createdAt: f.createdAt, updatedAt: f.updatedAt
});

export function mountFamilyRoutes(app, { requireAuth, User }) {
  app.use('/api/families', requireAuth);

  app.get('/api/families', async (req, res, next) => {
    try {
      const uid = new mongoose.Types.ObjectId(req.claims.sub);
      const filter = isAppOwner(req) ? {} : { $or: [{ ownerId: uid }, { memberIds: uid }] };
      const rows = await Family.find(filter).sort({ updatedAt: -1 }).limit(100).lean();
      res.json({ items: rows.map(publicFamily) });
    } catch (e) { next(e); }
  });

  app.post('/api/families', async (req, res, next) => {
    try {
      const data = createSchema.parse(req.body);
      const creator = await User.findById(req.claims.sub).select('displayName');
      const row = await Family.create({
        ...data, ownerId: req.claims.sub, ownerName: creator?.displayName || 'مالك الأسرة',
        memberIds: [req.claims.sub], moderatorIds: [], closed: false
      });
      res.status(201).json({ family: publicFamily(row) });
    } catch (e) { next(e); }
  });

  app.get('/api/families/:id', async (req, res, next) => {
    try {
      if (!idSchema.safeParse(req.params.id).success) return fail(res, 400, 'INVALID_FAMILY_ID');
      const row = await Family.findById(req.params.id);
      if (!row) return fail(res, 404, 'FAMILY_NOT_FOUND');
      if (!isAppOwner(req) && !isMember(row, req) && !isFamilyOwner(row, req)) return fail(res, 404, 'FAMILY_NOT_FOUND');
      res.json({ family: publicFamily(row) });
    } catch (e) { next(e); }
  });

  app.post('/api/families/:id/members', async (req, res, next) => {
    try {
      const { userId } = memberSchema.parse(req.body);
      if (!idSchema.safeParse(req.params.id).success) return fail(res, 400, 'INVALID_FAMILY_ID');
      const row = await Family.findById(req.params.id);
      if (!row) return fail(res, 404, 'FAMILY_NOT_FOUND');
      if (!isAppOwner(req) && !isFamilyOwner(row, req) && !isModerator(row, req)) return fail(res, 403, 'MEMBER_MANAGEMENT_FORBIDDEN');
      if (row.closed && !isAppOwner(req) && !isFamilyOwner(row, req)) return fail(res, 423, 'FAMILY_CLOSED');
      if (String(row.ownerId) === userId) return fail(res, 409, 'OWNER_ALREADY_MEMBER');
      if (!await User.exists({ _id: userId, active: true })) return fail(res, 404, 'USER_NOT_FOUND');
      await Family.updateOne({ _id: row._id }, { $addToSet: { memberIds: userId } });
      const fresh = await Family.findById(row._id);
      res.json({ family: publicFamily(fresh) });
    } catch (e) { next(e); }
  });

  app.delete('/api/families/:id/members/:userId', async (req, res, next) => {
    try {
      const parsed = idSchema.safeParse(req.params.userId);
      if (!parsed.success) return fail(res, 400, 'INVALID_USER_ID');
      if (!idSchema.safeParse(req.params.id).success) return fail(res, 400, 'INVALID_FAMILY_ID');
      const row = await Family.findById(req.params.id);
      if (!row) return fail(res, 404, 'FAMILY_NOT_FOUND');
      if (!isAppOwner(req) && !isFamilyOwner(row, req) && !isModerator(row, req)) return fail(res, 403, 'MEMBER_MANAGEMENT_FORBIDDEN');
      if (String(row.ownerId) === req.params.userId) return fail(res, 409, 'CANNOT_REMOVE_FAMILY_OWNER');
      if (isModerator(row, req) && !isFamilyOwner(row, req) && !isAppOwner(req) && row.moderatorIds.some(x => String(x) === req.params.userId)) return fail(res, 403, 'MODERATOR_CANNOT_REMOVE_MODERATOR');
      await Family.updateOne({ _id: row._id }, { $pull: { memberIds: req.params.userId, moderatorIds: req.params.userId } });
      const fresh = await Family.findById(row._id);
      res.json({ family: publicFamily(fresh) });
    } catch (e) { next(e); }
  });

  app.put('/api/families/:id/moderators', async (req, res, next) => {
    try {
      const { userId, enabled } = z.object({ userId: idSchema, enabled: z.boolean() }).strict().parse(req.body);
      if (!idSchema.safeParse(req.params.id).success) return fail(res, 400, 'INVALID_FAMILY_ID');
      const row = await Family.findById(req.params.id);
      if (!row) return fail(res, 404, 'FAMILY_NOT_FOUND');
      if (!isAppOwner(req) && !isFamilyOwner(row, req)) return fail(res, 403, 'OWNER_ONLY');
      if (!row.memberIds.some(x => String(x) === userId)) return fail(res, 409, 'USER_MUST_BE_MEMBER');
      if (String(row.ownerId) === userId) return fail(res, 409, 'OWNER_CANNOT_BE_MODERATOR');
      const current = row.moderatorIds.map(String);
      if (enabled && !current.includes(userId)) {
        // Atomic capacity check: concurrent owner requests cannot exceed five moderators.
        const changed = await Family.updateOne({
          _id: row._id,
          $expr: { $lt: [{ $size: '$moderatorIds' }, 5] },
          moderatorIds: { $ne: new mongoose.Types.ObjectId(userId) }
        }, { $addToSet: { moderatorIds: userId } });
        if (!changed.modifiedCount) {
          const latest = await Family.findById(row._id).select('moderatorIds');
          if ((latest?.moderatorIds || []).some(x => String(x) === userId)) return res.json({ family: publicFamily(await Family.findById(row._id)) });
          return fail(res, 409, 'MODERATOR_LIMIT_REACHED');
        }
      } else if (!enabled) {
        await Family.updateOne({ _id: row._id }, { $pull: { moderatorIds: userId } });
      }
      const fresh = await Family.findById(row._id);
      res.json({ family: publicFamily(fresh) });
    } catch (e) { next(e); }
  });

  app.patch('/api/families/:id/status', async (req, res, next) => {
    try {
      if (!idSchema.safeParse(req.params.id).success) return fail(res, 400, 'INVALID_FAMILY_ID');
      const { closed } = z.object({ closed: z.boolean() }).strict().parse(req.body);
      const row = await Family.findById(req.params.id);
      if (!row) return fail(res, 404, 'FAMILY_NOT_FOUND');
      if (!isAppOwner(req) && !isFamilyOwner(row, req)) return fail(res, 403, 'OWNER_ONLY');
      row.closed = closed; await row.save();
      res.json({ family: publicFamily(row) });
    } catch (e) { next(e); }
  });

  app.get('/api/families/:id/messages', async (req, res, next) => {
    try {
      if (!idSchema.safeParse(req.params.id).success) return fail(res, 400, 'INVALID_FAMILY_ID');
      const row = await Family.findById(req.params.id);
      if (!row || (!isAppOwner(req) && !isMember(row, req) && !isFamilyOwner(row, req))) return fail(res, 404, 'FAMILY_NOT_FOUND');
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
      const rows = await FamilyMessage.find({ familyId: row._id }).sort({ createdAt: -1 }).limit(limit).lean();
      res.json({ items: rows.reverse().map(m => ({ id: String(m._id), familyId: String(m.familyId), senderId: String(m.senderId), senderName: m.senderName, kind: m.kind, body: m.body, createdAt: m.createdAt })) });
    } catch (e) { next(e); }
  });

  app.post('/api/families/:id/messages', async (req, res, next) => {
    try {
      if (!idSchema.safeParse(req.params.id).success) return fail(res, 400, 'INVALID_FAMILY_ID');
      const row = await Family.findById(req.params.id);
      if (!row || (!isAppOwner(req) && !isMember(row, req) && !isFamilyOwner(row, req))) return fail(res, 404, 'FAMILY_NOT_FOUND');
      if (row.closed && !isAppOwner(req) && !isFamilyOwner(row, req)) return fail(res, 423, 'FAMILY_CLOSED');
      const data = messageInput.parse(req.body);
      if (data.kind === 'image' && !/^https:\/\//i.test(data.body)) return fail(res, 400, 'IMAGE_URL_MUST_USE_HTTPS');
      const sender = await User.findById(req.claims.sub).select('displayName');
      const message = await FamilyMessage.create({
        familyId: row._id, senderId: req.claims.sub,
        senderName: sender?.displayName || 'عضو', ...data
      });
      res.status(201).json({ message: { id: String(message._id), familyId: String(message.familyId), senderId: String(message.senderId), senderName: message.senderName, kind: message.kind, body: message.body, createdAt: message.createdAt } });
    } catch (e) { next(e); }
  });
  // Only the global application owner may remove a family. Family owners
  // can close their family, but cannot permanently delete it.
  app.delete('/api/families/:id', async (req, res, next) => {
    try {
      if (!isAppOwner(req)) return fail(res, 403, 'APP_OWNER_ONLY');
      if (!idSchema.safeParse(req.params.id).success) return fail(res, 400, 'INVALID_FAMILY_ID');
      const deleted = await Family.findByIdAndDelete(req.params.id);
      if (!deleted) return fail(res, 404, 'FAMILY_NOT_FOUND');
      await FamilyMessage.deleteMany({ familyId: deleted._id });
      res.json({ deleted: true, id: String(deleted._id) });
    } catch (e) { next(e); }
  });

}

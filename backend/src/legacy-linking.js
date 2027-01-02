import mongoose from 'mongoose';
import { z } from 'zod';

const legacyRecordSchema = new mongoose.Schema({
  collection: { type: String, required: true },
  legacyId: { type: String, required: true },
  data: { type: mongoose.Schema.Types.Mixed, required: true }
}, { collection: 'legacyrecords', strict: false, versionKey: false });

const legacyLinkSchema = new mongoose.Schema({
  legacyUserId: { type: String, required: true, trim: true, maxlength: 200 },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'User' },
  linkedBy: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'User' },
  reason: { type: String, required: true, maxlength: 160 }
}, { timestamps: true, versionKey: false, strict: 'throw' });
legacyLinkSchema.index({ legacyUserId: 1 }, { unique: true });
legacyLinkSchema.index({ userId: 1 }, { unique: true });

const LegacyRecord = mongoose.models.LegacyRecord || mongoose.model('LegacyRecord', legacyRecordSchema);
const LegacyAccountLink = mongoose.models.SahraLegacyAccountLink || mongoose.model('SahraLegacyAccountLink', legacyLinkSchema);

export async function initLegacyLinkModels() {
  await LegacyAccountLink.init();
}

const linkInput = z.object({
  legacyUserId: z.string().trim().min(1).max(200),
  reason: z.string().trim().min(5).max(160)
}).strict();

export function mountLegacyLinkRoutes(app, { requireAuth, User, recordAudit }) {
  app.post('/api/admin/users/:id/link-legacy', requireAuth, async (req, res, next) => {
    if (req.claims?.role !== 'owner') return res.status(403).json({ error: 'OWNER_ONLY' });
    const session = await mongoose.startSession();
    try {
      const body = linkInput.parse(req.body);
      const target = await User.findById(req.params.id).session(session);
      if (!target) return res.status(404).json({ error: 'USER_NOT_FOUND' });
      const legacy = await LegacyRecord.findOne({
        collection: 'profiles',
        legacyId: body.legacyUserId
      }).session(session).lean();
      if (!legacy) return res.status(404).json({ error: 'LEGACY_PROFILE_NOT_FOUND' });

      let linked;
      await session.withTransaction(async () => {
        const existingForLegacy = await LegacyAccountLink.findOne({ legacyUserId: body.legacyUserId }).session(session);
        const existingForUser = await LegacyAccountLink.findOne({ userId: target._id }).session(session);
        if (existingForLegacy || existingForUser || (target.legacyUserId && target.legacyUserId !== body.legacyUserId)) {
          const conflict = new Error('LEGACY_LINK_CONFLICT');
          conflict.status = 409;
          throw conflict;
        }
        const [row] = await LegacyAccountLink.create([{
          legacyUserId: body.legacyUserId,
          userId: target._id,
          linkedBy: req.claims.sub,
          reason: body.reason
        }], { session });
        target.legacyUserId = body.legacyUserId;
        await target.save({ session });
        linked = row;
      });
      await recordAudit(req, 'user.legacy_linked', 'user', target.id, {
        legacyUserId: body.legacyUserId,
        reason: body.reason
      });
      res.status(201).json({
        userId: target.id,
        legacyUserId: linked.legacyUserId,
        linkedAt: linked.createdAt
      });
    } catch (e) {
      if (e?.code === 11000) return res.status(409).json({ error: 'LEGACY_LINK_CONFLICT' });
      next(e);
    } finally {
      await session.endSession();
    }
  });
}

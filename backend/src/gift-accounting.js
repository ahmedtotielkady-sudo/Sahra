import mongoose from 'mongoose';
import { z } from 'zod';

// Owner-controlled, effective-dated gift split history. Values are basis points
// (100 = 1%). No default split is created: gift accounting stays disabled until
// the owner explicitly publishes a complete 10,000-point allocation.
const splitSchema = new mongoose.Schema({
  hostBps: { type: Number, required: true, min: 0, max: 10000 },
  agencyBps: { type: Number, required: true, min: 0, max: 10000 },
  platformBps: { type: Number, required: true, min: 0, max: 10000 },
  effectiveAt: { type: Date, required: true, index: true },
  version: { type: Number, required: true, unique: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, required: true, index: true }
}, { timestamps: true, versionKey: false, strict: 'throw' });
const GiftSplit = mongoose.models.SahraGiftSplit || mongoose.model('SahraGiftSplit', splitSchema);

const splitInput = z.object({
  hostBps: z.number().int().min(0).max(10000),
  agencyBps: z.number().int().min(0).max(10000),
  platformBps: z.number().int().min(0).max(10000),
  effectiveAt: z.string().datetime()
}).strict().refine(value => value.hostBps + value.agencyBps + value.platformBps === 10000, {
  message: 'SPLITS_MUST_TOTAL_100_PERCENT'
});

export function validateGiftSplit(value) {
  return splitInput.parse(value);
}

export async function initGiftAccountingModels() {
  await GiftSplit.init();
}

export async function getActiveGiftSplit(now = new Date()) {
  return GiftSplit.findOne({ effectiveAt: { $lte: now } }).sort({ effectiveAt: -1, version: -1 }).lean();
}

export function mountGiftAccountingRoutes(app, { requireAuth }) {
  const ownerOnly = (req, res, next) => req.claims?.role === 'owner'
    ? next()
    : res.status(403).json({ error: 'OWNER_ONLY' });

  app.get('/api/admin/gift-splits', requireAuth, ownerOnly, async (_req, res, next) => {
    try {
      const [active, scheduled] = await Promise.all([
        getActiveGiftSplit(),
        GiftSplit.find({ effectiveAt: { $gt: new Date() } }).sort({ effectiveAt: 1, version: 1 }).lean()
      ]);
      res.json({ enabled: Boolean(active), active, scheduled });
    } catch (error) { next(error); }
  });

  app.post('/api/admin/gift-splits', requireAuth, ownerOnly, async (req, res, next) => {
    try {
      const input = validateGiftSplit(req.body);
      const effectiveAt = new Date(input.effectiveAt);
      if (!Number.isFinite(effectiveAt.getTime())) return res.status(400).json({ error: 'INVALID_EFFECTIVE_DATE' });
      const latest = await GiftSplit.findOne().sort({ version: -1 }).select('version').lean();
      const split = await GiftSplit.create({
        ...input,
        effectiveAt,
        version: (latest?.version || 0) + 1,
        createdBy: new mongoose.Types.ObjectId(req.claims.sub)
      });
      res.status(201).json({ split });
    } catch (error) {
      if (error?.code === 11000) return res.status(409).json({ error: 'GIFT_SPLIT_VERSION_CONFLICT_RETRY' });
      next(error);
    }
  });
}

export const giftAccountingModels = { GiftSplit };

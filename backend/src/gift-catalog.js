import mongoose from 'mongoose';
import { z } from 'zod';

const giftSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  emoji: { type: String, required: true, maxlength: 16 },
  price: { type: Number, required: true, min: 1, max: 100000000 },
  active: { type: Boolean, default: true },
  sortOrder: { type: Number, default: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, required: true, index: true }
}, { timestamps: true, strict: 'throw', versionKey: false });
giftSchema.index({ active: 1, sortOrder: 1, createdAt: 1 });
const Gift = mongoose.models.SahraGift || mongoose.model('SahraGift', giftSchema);
const giftInput = z.object({
  name: z.string().trim().min(1).max(80),
  emoji: z.string().trim().min(1).max(16),
  price: z.number().int().min(1).max(100000000),
  active: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(100000).optional()
}).strict();

export async function initGiftCatalogModels() { await Gift.init(); }

export function mountGiftCatalogRoutes(app, { requireAuth }) {
  const ownerOnly = (req, res, next) => req.claims?.role === 'owner'
    ? next() : res.status(403).json({ error: 'OWNER_ONLY' });

  app.get('/api/gifts/catalog', requireAuth, async (_req, res, next) => {
    try {
      const items = await Gift.find({ active: true }).sort({ sortOrder: 1, createdAt: 1 }).lean();
      res.json({ items: items.map(g => ({ id: String(g._id), name: g.name, emoji: g.emoji, price: g.price, active: g.active })) });
    } catch (e) { next(e); }
  });

  app.get('/api/admin/gifts', requireAuth, ownerOnly, async (_req, res, next) => {
    try {
      const items = await Gift.find().sort({ sortOrder: 1, createdAt: 1 }).lean();
      res.json({ items: items.map(g => ({ id: String(g._id), name: g.name, emoji: g.emoji, price: g.price, active: g.active, sortOrder: g.sortOrder })) });
    } catch (e) { next(e); }
  });

  app.post('/api/admin/gifts', requireAuth, ownerOnly, async (req, res, next) => {
    try {
      const input = giftInput.parse(req.body);
      const gift = await Gift.create({ ...input, createdBy: req.claims.sub });
      res.status(201).json({ gift: { id: String(gift._id), name: gift.name, emoji: gift.emoji, price: gift.price, active: gift.active, sortOrder: gift.sortOrder } });
    } catch (e) { next(e); }
  });

  app.patch('/api/admin/gifts/:id', requireAuth, ownerOnly, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'GIFT_NOT_FOUND' });
      const patch = giftInput.partial().parse(req.body);
      if (!Object.keys(patch).length) return res.status(400).json({ error: 'EMPTY_GIFT_UPDATE' });
      const gift = await Gift.findByIdAndUpdate(req.params.id, { $set: patch }, { new: true, runValidators: true }).lean();
      if (!gift) return res.status(404).json({ error: 'GIFT_NOT_FOUND' });
      res.json({ gift: { id: String(gift._id), name: gift.name, emoji: gift.emoji, price: gift.price, active: gift.active, sortOrder: gift.sortOrder } });
    } catch (e) { next(e); }
  });

  app.delete('/api/admin/gifts/:id', requireAuth, ownerOnly, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'GIFT_NOT_FOUND' });
      const gift = await Gift.findByIdAndUpdate(req.params.id, { $set: { active: false } }, { new: true }).lean();
      if (!gift) return res.status(404).json({ error: 'GIFT_NOT_FOUND' });
      res.json({ deleted: true, disabled: true });
    } catch (e) { next(e); }
  });
}

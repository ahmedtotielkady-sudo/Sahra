import mongoose from 'mongoose';
import { z } from 'zod';

const packageSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  coins: { type: Number, required: true, min: 1, max: 1000000000 },
  bonus: { type: Number, default: 0, min: 0, max: 1000000000 },
  price: { type: Number, required: true, min: 1, max: 100000000 },
  sortOrder: { type: Number, default: 0, min: 0 },
  active: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, required: true, index: true }
}, { timestamps: true, strict: 'throw', versionKey: false });
packageSchema.index({ active: 1, sortOrder: 1, createdAt: 1 });
export const SahraPackage = mongoose.models.SahraPackage || mongoose.model('SahraPackage', packageSchema);

const inputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  coins: z.number().int().min(1).max(1000000000),
  bonus: z.number().int().min(0).max(1000000000).optional().default(0),
  price: z.number().int().min(1).max(100000000),
  sortOrder: z.number().int().min(0).max(100000).optional().default(0),
  active: z.boolean().optional().default(true)
}).strict();

export async function initPackageModels() { await SahraPackage.init(); }

export function mountPackageRoutes(app, { requireAuth }) {
  const ownerOnly = (req, res, next) => req.claims?.role === 'owner' ? next() : res.status(403).json({ error: 'OWNER_ONLY' });
  const shape = p => ({ id: String(p._id), name: p.name, coins: p.coins, bonus: p.bonus, price: p.price, sortOrder: p.sortOrder, active: p.active });

  app.get('/api/topups/packages', requireAuth, async (_req, res, next) => {
    try { const rows = await SahraPackage.find({ active: true }).sort({ sortOrder: 1, createdAt: 1 }).limit(100).lean(); res.json({ items: rows.map(shape) }); }
    catch (e) { next(e); }
  });
  app.get('/api/admin/packages', requireAuth, ownerOnly, async (_req, res, next) => {
    try { const rows = await SahraPackage.find().sort({ sortOrder: 1, createdAt: 1 }).limit(200).lean(); res.json({ items: rows.map(shape) }); }
    catch (e) { next(e); }
  });
  app.post('/api/admin/packages', requireAuth, ownerOnly, async (req, res, next) => {
    try { const data = inputSchema.parse(req.body); const p = await SahraPackage.create({ ...data, createdBy: req.claims.sub }); res.status(201).json({ item: shape(p) }); }
    catch (e) { next(e); }
  });
  app.patch('/api/admin/packages/:id', requireAuth, ownerOnly, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'PACKAGE_NOT_FOUND' });
      const patch = inputSchema.partial().parse(req.body);
      if (!Object.keys(patch).length) return res.status(400).json({ error: 'EMPTY_PACKAGE_UPDATE' });
      const p = await SahraPackage.findByIdAndUpdate(req.params.id, { $set: patch }, { new: true, runValidators: true }).lean();
      if (!p) return res.status(404).json({ error: 'PACKAGE_NOT_FOUND' });
      res.json({ item: shape(p) });
    } catch (e) { next(e); }
  });
  app.delete('/api/admin/packages/:id', requireAuth, ownerOnly, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'PACKAGE_NOT_FOUND' });
      const p = await SahraPackage.findByIdAndUpdate(req.params.id, { $set: { active: false } }, { new: true }).lean();
      if (!p) return res.status(404).json({ error: 'PACKAGE_NOT_FOUND' });
      res.json({ disabled: true });
    } catch (e) { next(e); }
  });
}

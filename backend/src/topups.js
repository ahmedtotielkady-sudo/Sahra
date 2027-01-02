import mongoose from 'mongoose';
import { z } from 'zod';
import { Wallet, WalletLedger } from './wallet.js';

const requestSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  packageId: { type: String, required: true, maxlength: 160 },
  packageName: { type: String, required: true, maxlength: 120 },
  coins: { type: Number, required: true, min: 1 },
  price: { type: Number, required: true, min: 0 },
  payerNumber: { type: String, required: true, maxlength: 40 },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
  reviewedAt: { type: Date, default: null },
  reviewNote: { type: String, default: '', maxlength: 200 }
}, { timestamps: true, versionKey: false });
requestSchema.index({ userId: 1, createdAt: -1 });
requestSchema.index({ status: 1, createdAt: -1 });
const TopupRequest = mongoose.models.SahraTopupRequest || mongoose.model('SahraTopupRequest', requestSchema);

const createSchema = z.object({
  packageId: z.string().trim().min(1).max(160),
  payerNumber: z.string().trim().min(4).max(40)
}).strict();
const reviewSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().trim().max(200).optional().default('')
}).strict();

const staff = role => role === 'owner' || role === 'admin';

export function mountTopupRoutes(app, { requireAuth, User }) {
  app.get('/api/topups/packages', requireAuth, async (req, res, next) => {
    try {
      const owner = await User.findOne({ role: 'owner', active: true }).select('_id').lean();
      if (!owner) return res.json({ items: [] });
      const Record = mongoose.model('SahraRecord');
      const rows = await Record.find({ collection: 'packages', ownerId: owner._id }).sort({ createdAt: 1 }).limit(100).lean();
      res.json({ items: rows.filter(x => x.data?.active !== false).map(x => ({
        id: x.docId, name: String(x.data?.name || 'باقة').slice(0, 120),
        coins: Number(x.data?.coins) || 0, bonus: Number(x.data?.bonus) || 0,
        price: Number(x.data?.price) || 0
      })).filter(x => Number.isSafeInteger(x.coins) && x.coins > 0 && Number.isFinite(x.price) && x.price >= 0) });
    } catch (e) { next(e); }
  });

  app.post('/api/topups', requireAuth, async (req, res, next) => {
    try {
      const body = createSchema.parse(req.body);
      const owner = await User.findOne({ role: 'owner', active: true }).select('_id').lean();
      if (!owner) return res.status(503).json({ error: 'TOPUP_CATALOG_UNAVAILABLE' });
      const Record = mongoose.model('SahraRecord');
      const item = await Record.findOne({ collection: 'packages', ownerId: owner._id, docId: body.packageId }).lean();
      if (!item || item.data?.active === false) return res.status(404).json({ error: 'PACKAGE_NOT_FOUND' });
      const coins = Number(item.data?.coins), bonus = Number(item.data?.bonus) || 0, price = Number(item.data?.price);
      if (!Number.isSafeInteger(coins) || coins < 1 || !Number.isSafeInteger(bonus) || bonus < 0 || !Number.isFinite(price) || price < 0) return res.status(409).json({ error: 'PACKAGE_INVALID' });
      const row = await TopupRequest.create({
        userId: req.claims.sub, packageId: item.docId,
        packageName: String(item.data?.name || 'باقة').slice(0, 120),
        coins: coins + bonus, price, payerNumber: body.payerNumber, status: 'pending'
      });
      res.status(201).json({ item: { id: String(row._id), packageName: row.packageName, coins: row.coins, price: row.price, payerNumber: row.payerNumber, status: row.status, createdAt: row.createdAt } });
    } catch (e) { next(e); }
  });

  app.get('/api/topups/me', requireAuth, async (req, res, next) => {
    try {
      const rows = await TopupRequest.find({ userId: req.claims.sub }).sort({ createdAt: -1 }).limit(50).lean();
      res.json({ items: rows.map(x => ({ id: String(x._id), packageName: x.packageName, coins: x.coins, price: x.price, payerNumber: x.payerNumber, status: x.status, reviewNote: x.reviewNote, createdAt: x.createdAt })) });
    } catch (e) { next(e); }
  });

  app.get('/api/admin/topups', requireAuth, async (req, res, next) => {
    try {
      if (!staff(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const status = ['pending', 'approved', 'rejected'].includes(String(req.query.status)) ? String(req.query.status) : 'pending';
      const rows = await TopupRequest.find({ status }).sort({ createdAt: 1 }).limit(100).lean();
      res.json({ items: rows.map(x => ({ id: String(x._id), userId: String(x.userId), packageName: x.packageName, coins: x.coins, price: x.price, payerNumber: x.payerNumber, status: x.status, createdAt: x.createdAt })) });
    } catch (e) { next(e); }
  });

  app.post('/api/admin/topups/:id/review', requireAuth, async (req, res, next) => {
    try {
      if (!staff(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const body = reviewSchema.parse(req.body);
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'TOPUP_NOT_FOUND' });
      const session = await mongoose.startSession();
      let result;
      try {
        await session.withTransaction(async () => {
          const row = await TopupRequest.findOne({ _id: req.params.id, status: 'pending' }).session(session);
          if (!row) { const e = new Error('TOPUP_NOT_PENDING'); e.status = 409; throw e; }
          if (body.decision === 'approved') {
            const wallet = await Wallet.findOneAndUpdate(
              { userId: row.userId },
              { $inc: { balance: row.coins }, $set: { updatedAt: new Date() }, $setOnInsert: { userId: row.userId } },
              { upsert: true, new: true, session, setDefaultsOnInsert: true }
            );
            await WalletLedger.create([{
              userId: row.userId, amount: row.coins, balanceAfter: wallet.balance,
              type: 'credit', reason: 'topup:' + String(row._id),
              idempotencyKey: 'topup:' + String(row._id), actorId: new mongoose.Types.ObjectId(req.claims.sub)
            }], { session });
          }
          row.status = body.decision;
          row.reviewedBy = req.claims.sub;
          row.reviewedAt = new Date();
          row.reviewNote = body.note;
          await row.save({ session });
          result = { id: String(row._id), status: row.status };
        });
      } finally { await session.endSession(); }
      res.json(result);
    } catch (e) {
      if (e?.status === 409) return res.status(409).json({ error: e.message });
      next(e);
    }
  });
}

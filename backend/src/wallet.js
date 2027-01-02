import mongoose from 'mongoose';
import { z } from 'zod';

// Wallet balances are projections of the immutable ledger. Never accept a
// replacement balance from a client. Requires MongoDB transactions (replica set).
const walletSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true, index: true },
  balance: { type: Number, required: true, min: 0, default: 0 },
  updatedAt: { type: Date, default: Date.now }
}, { versionKey: false });

const ledgerSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  amount: { type: Number, required: true }, // positive credit, negative debit
  balanceAfter: { type: Number, required: true, min: 0 },
  type: { type: String, enum: ['credit', 'debit'], required: true },
  reason: { type: String, required: true, maxlength: 120 },
  idempotencyKey: { type: String, required: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, required: true }
}, { timestamps: true, versionKey: false });
ledgerSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });

export const Wallet = mongoose.models.Wallet || mongoose.model('Wallet', walletSchema);
export const WalletLedger = mongoose.models.WalletLedger || mongoose.model('WalletLedger', ledgerSchema);

const adjustmentSchema = z.object({
  userId: z.string().regex(/^[a-f\\d]{24}$/i),
  amount: z.number().int().min(-100000000).max(100000000).refine(n => n !== 0),
  reason: z.string().trim().min(3).max(120),
  idempotencyKey: z.string().trim().min(16).max(100).regex(/^[A-Za-z0-9._:-]+$/)
});

export function mountWalletRoutes(app, { requireAuth }) {
  app.get('/api/wallet/me', requireAuth, async (req, res, next) => {
    try {
      const [wallet, entries] = await Promise.all([
        Wallet.findOne({ userId: req.claims.sub }).lean(),
        WalletLedger.find({ userId: req.claims.sub }).sort({ createdAt: -1, _id: -1 }).limit(100).lean()
      ]);
      res.json({
        balance: wallet?.balance ?? 0,
        transactions: entries.map(entry => ({
          id: String(entry._id),
          amount: entry.amount,
          kind: entry.amount >= 0 ? 'grant' : 'gift_sent',
          note: entry.reason,
          createdAt: entry.createdAt
        }))
      });
    } catch (e) { next(e); }
  });

  // Administrative adjustments only. Ordinary clients cannot credit themselves.
  app.post('/api/wallet/adjust', requireAuth, async (req, res, next) => {
    try {
      if (!['owner', 'admin'].includes(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const data = adjustmentSchema.parse(req.body);
      const targetId = new mongoose.Types.ObjectId(data.userId);
      const actorId = new mongoose.Types.ObjectId(req.claims.sub);
      const session = await mongoose.startSession();
      let result;
      try {
        await session.withTransaction(async () => {
          const prior = await WalletLedger.findOne({ userId: targetId, idempotencyKey: data.idempotencyKey }).session(session);
          if (prior) {
            result = { balance: prior.balanceAfter, ledgerId: prior.id, duplicate: true };
            return;
          }

          const wallet = await Wallet.findOneAndUpdate(
            { userId: targetId, ...(data.amount < 0 ? { balance: { $gte: -data.amount } } : {}) },
            { $inc: { balance: data.amount }, $set: { updatedAt: new Date() }, $setOnInsert: { userId: targetId } },
            { new: true, upsert: data.amount > 0, session, setDefaultsOnInsert: true }
          );
          if (!wallet) {
            const err = new Error('INSUFFICIENT_BALANCE');
            err.status = 409;
            throw err;
          }
          const [entry] = await WalletLedger.create([{
            userId: targetId,
            amount: data.amount,
            balanceAfter: wallet.balance,
            type: data.amount > 0 ? 'credit' : 'debit',
            reason: data.reason,
            idempotencyKey: data.idempotencyKey,
            actorId
          }], { session });
          result = { balance: wallet.balance, ledgerId: entry.id, duplicate: false };
        });
      } finally { await session.endSession(); }
      res.json(result);
    } catch (e) {
      if (e?.code === 11000) return res.status(409).json({ error: 'IDEMPOTENCY_CONFLICT' });
      if (e?.status === 409) return res.status(409).json({ error: e.message });
      next(e);
    }
  });
}

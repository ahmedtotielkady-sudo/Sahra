import mongoose from 'mongoose';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { z } from 'zod';

// Fiat payable balances are separate from the in-app coin wallet.
// Credits must come from a trusted server workflow; clients cannot set balances.
const payableWalletSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true, index: true },
  currency: { type: String, required: true, default: 'EGP', enum: ['EGP'] },
  balanceMinor: { type: Number, required: true, min: 0, default: 0 },
  updatedAt: { type: Date, default: Date.now }
}, { versionKey: false });

const payableLedgerSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  amountMinor: { type: Number, required: true },
  balanceAfterMinor: { type: Number, required: true, min: 0 },
  type: { type: String, enum: ['earning_credit', 'withdrawal_reserve', 'withdrawal_release', 'payout_paid'], required: true },
  currency: { type: String, required: true, enum: ['EGP'] },
  reference: { type: String, required: true, maxlength: 120 },
  actorId: { type: mongoose.Schema.Types.ObjectId, required: true },
  idempotencyKey: { type: String, required: true }
}, { timestamps: true, versionKey: false, strict: 'throw' });
payableLedgerSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });

const withdrawalSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  amountMinor: { type: Number, required: true, min: 1 },
  currency: { type: String, required: true, enum: ['EGP'], default: 'EGP' },
  payoutMethod: { type: String, required: true, enum: ['mobile_wallet', 'bank_transfer'] },
  payoutDetails: { type: String, required: true, maxlength: 160 },
  status: { type: String, required: true, enum: ['pending', 'approved', 'rejected', 'paid'], default: 'pending', index: true },
  idempotencyKey: { type: String, required: true },
  reviewNote: { type: String, default: '', maxlength: 300 },
  reviewedBy: mongoose.Schema.Types.ObjectId,
  reviewedAt: Date,
  paidBy: mongoose.Schema.Types.ObjectId,
  paidAt: Date,
  paymentReference: { type: String, default: '', maxlength: 120 }
}, { timestamps: true, versionKey: false, strict: 'throw' });
withdrawalSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });

const PayableWallet = mongoose.models.SahraPayableWallet || mongoose.model('SahraPayableWallet', payableWalletSchema);
const PayableLedger = mongoose.models.SahraPayableLedger || mongoose.model('SahraPayableLedger', payableLedgerSchema);
const Withdrawal = mongoose.models.SahraWithdrawal || mongoose.model('SahraWithdrawal', withdrawalSchema);

const payoutAuditSchema = new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  withdrawalId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  action: { type: String, required: true, enum: ['withdrawal.approved', 'withdrawal.rejected', 'withdrawal.paid'] },
  note: { type: String, default: '', maxlength: 300 },
  paymentReference: { type: String, default: '', maxlength: 120 }
}, { timestamps: true, versionKey: false, strict: 'throw' });
const PayoutAudit = mongoose.models.SahraPayoutAudit || mongoose.model('SahraPayoutAudit', payoutAuditSchema);

const keySchema = z.string().trim().min(16).max(100).regex(/^[A-Za-z0-9._:-]+$/);
const isAdmin = role => ['owner', 'admin'].includes(role);
const ENCRYPTED_PREFIX = 'enc:v1:';

function payoutEncryptionKey() {
  const raw = process.env.PAYOUT_ENCRYPTION_KEY || '';
  const key = Buffer.from(raw, 'base64');
  if (!raw || key.length !== 32 || key.toString('base64').replace(/=+$/, '') !== raw.replace(/=+$/, '')) {
    const error = new Error('PAYOUT_ENCRYPTION_NOT_CONFIGURED');
    error.status = 503;
    throw error;
  }
  return key;
}

export function encryptPayoutDetails(plaintext, key = payoutEncryptionKey()) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ENCRYPTED_PREFIX + [iv, tag, ciphertext].map(part => part.toString('base64url')).join(':');
}

export function decryptPayoutDetails(value, key = payoutEncryptionKey()) {
  const stored = String(value || '');
  // Backward compatibility: existing records remain readable until migrated.
  if (!stored.startsWith(ENCRYPTED_PREFIX)) return stored;
  const parts = stored.slice(ENCRYPTED_PREFIX.length).split(':');
  if (parts.length !== 3) throw new Error('PAYOUT_CIPHERTEXT_INVALID');
  const [iv, tag, ciphertext] = parts.map(part => Buffer.from(part, 'base64url'));
  if (iv.length !== 12 || tag.length !== 16) throw new Error('PAYOUT_CIPHERTEXT_INVALID');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

// Never return bank/mobile-wallet destination details to the end-user history API.
// Administrators can still access them through the separately protected review queue.
export function publicWithdrawal(item) {
  if (!item) return item;
  const value = typeof item.toObject === 'function' ? item.toObject() : item;
  const { payoutDetails, idempotencyKey, ...safe } = value;
  return safe;
}

export async function initPayoutModels() {
  await Promise.all([PayableWallet.init(), PayableLedger.init(), Withdrawal.init(), PayoutAudit.init()]);
}

export function mountPayoutRoutes(app, { requireAuth }) {
  app.get('/api/payouts/me', requireAuth, async (req, res, next) => {
    try {
      const userId = new mongoose.Types.ObjectId(req.claims.sub);
      const wallet = await PayableWallet.findOne({ userId }).lean();
      const items = await Withdrawal.find({ userId }).sort({ createdAt: -1 }).limit(100)
        .select('-payoutDetails -idempotencyKey -__v').lean();
      res.json({ currency: 'EGP', availableMinor: wallet?.balanceMinor ?? 0, withdrawals: items });
    } catch (e) { next(e); }
  });

  app.post('/api/payouts/withdrawals', requireAuth, async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      const data = z.object({
        amountMinor: z.number().int().min(100).max(100000000),
        payoutMethod: z.enum(['mobile_wallet', 'bank_transfer']),
        payoutDetails: z.string().trim().min(5).max(160),
        idempotencyKey: keySchema
      }).strict().parse(req.body);
      const userId = new mongoose.Types.ObjectId(req.claims.sub);
      let result;
      await session.withTransaction(async () => {
        const prior = await Withdrawal.findOne({ userId, idempotencyKey: data.idempotencyKey }).session(session);
        if (prior) {
          if (prior.amountMinor !== data.amountMinor || prior.payoutMethod !== data.payoutMethod || decryptPayoutDetails(prior.payoutDetails) !== data.payoutDetails) {
            const e = new Error('IDEMPOTENCY_CONFLICT'); e.status = 409; throw e;
          }
          result = { withdrawal: prior.toObject(), duplicate: true };
          return;
        }
        const wallet = await PayableWallet.findOneAndUpdate(
          { userId, balanceMinor: { $gte: data.amountMinor } },
          { $inc: { balanceMinor: -data.amountMinor }, $set: { updatedAt: new Date() } },
          { new: true, session }
        );
        if (!wallet) { const e = new Error('INSUFFICIENT_APPROVED_EARNINGS'); e.status = 409; throw e; }
        const [withdrawal] = await Withdrawal.create([{
          userId, amountMinor: data.amountMinor, payoutMethod: data.payoutMethod,
          payoutDetails: encryptPayoutDetails(data.payoutDetails), idempotencyKey: data.idempotencyKey
        }], { session });
        await PayableLedger.create([{
          userId, amountMinor: -data.amountMinor, balanceAfterMinor: wallet.balanceMinor,
          type: 'withdrawal_reserve', currency: 'EGP', reference: withdrawal.id,
          actorId: userId, idempotencyKey: `withdrawal:${withdrawal.id}`
        }], { session });
        result = { withdrawal: withdrawal.toObject(), duplicate: false };
      });
      res.status(result.duplicate ? 200 : 201).json({ ...result, withdrawal: publicWithdrawal(result.withdrawal) });
    } catch (e) {
      if (e?.code === 11000) return res.status(409).json({ error: 'IDEMPOTENCY_CONFLICT' });
      if (e?.status === 409) return res.status(409).json({ error: e.message });
      next(e);
    } finally { await session.endSession(); }
  });

  // Earnings credits are owner/admin-only until gift and LiveKit accounting
  // produce trusted automatic credits. Amounts are integer piastres.
  app.post('/api/admin/payouts/earnings', requireAuth, async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      if (!isAdmin(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const data = z.object({
        userId: z.string().regex(/^[a-f0-9]{24}$/i),
        amountMinor: z.number().int().min(1).max(100000000),
        reference: z.string().trim().min(3).max(120),
        idempotencyKey: keySchema
      }).strict().parse(req.body);
      const userId = new mongoose.Types.ObjectId(data.userId), actorId = new mongoose.Types.ObjectId(req.claims.sub);
      let result;
      await session.withTransaction(async () => {
        const prior = await PayableLedger.findOne({ userId, idempotencyKey: data.idempotencyKey }).session(session);
        if (prior) {
          if (prior.type !== 'earning_credit' || prior.amountMinor !== data.amountMinor || prior.reference !== data.reference) {
            const e = new Error('IDEMPOTENCY_CONFLICT'); e.status = 409; throw e;
          }
          result = { availableMinor: prior.balanceAfterMinor, duplicate: true, ledgerId: prior.id };
          return;
        }
        const wallet = await PayableWallet.findOneAndUpdate(
          { userId }, { $inc: { balanceMinor: data.amountMinor }, $set: { updatedAt: new Date() }, $setOnInsert: { userId, currency: 'EGP' } },
          { new: true, upsert: true, session, setDefaultsOnInsert: true }
        );
        const [entry] = await PayableLedger.create([{
          userId, amountMinor: data.amountMinor, balanceAfterMinor: wallet.balanceMinor,
          type: 'earning_credit', currency: 'EGP', reference: data.reference, actorId, idempotencyKey: data.idempotencyKey
        }], { session });
        result = { availableMinor: wallet.balanceMinor, duplicate: false, ledgerId: entry.id };
      });
      res.status(200).json(result);
    } catch (e) {
      if (e?.code === 11000) return res.status(409).json({ error: 'IDEMPOTENCY_CONFLICT' });
      next(e);
    } finally { await session.endSession(); }
  });

  app.get('/api/admin/payouts/withdrawals', requireAuth, async (req, res, next) => {
    try {
      if (!isAdmin(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const status = req.query.status;
      if (status && !['pending', 'approved', 'rejected', 'paid'].includes(status)) return res.status(400).json({ error: 'INVALID_STATUS' });
      const items = await Withdrawal.find(status ? { status } : {}).sort({ createdAt: -1 }).limit(250).lean();
      res.json({ items: items.map(item => ({ ...item, payoutDetails: decryptPayoutDetails(item.payoutDetails) })) });
    } catch (e) { next(e); }
  });

  app.post('/api/admin/payouts/withdrawals/:id/review', requireAuth, async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      if (!isAdmin(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const data = z.object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().max(300).default('') }).strict().parse(req.body);
      const reviewerId = new mongoose.Types.ObjectId(req.claims.sub);
      let item;
      await session.withTransaction(async () => {
        if (!/^[a-f0-9]{24}$/i.test(String(req.params.id || ''))) {
          const e = new Error('INVALID_WITHDRAWAL_ID'); e.status = 400; throw e;
        }
        // Conditional atomic transition prevents two admins from reviewing the
        // same pending request and releasing its reserved amount twice.
        const withdrawal = await Withdrawal.findOneAndUpdate(
          { _id: new mongoose.Types.ObjectId(req.params.id), status: 'pending' },
          { $set: {
            status: data.decision === 'approve' ? 'approved' : 'rejected',
            reviewNote: data.note,
            reviewedBy: reviewerId,
            reviewedAt: new Date()
          } },
          { new: true, runValidators: true, session }
        );
        if (!withdrawal) { const e = new Error('WITHDRAWAL_NOT_PENDING'); e.status = 409; throw e; }
        await PayoutAudit.create([{
          actorId: reviewerId, withdrawalId: withdrawal._id,
          action: data.decision === 'approve' ? 'withdrawal.approved' : 'withdrawal.rejected',
          note: data.note
        }], { session });
        if (data.decision === 'reject') {
          const wallet = await PayableWallet.findOneAndUpdate(
            { userId: withdrawal.userId }, { $inc: { balanceMinor: withdrawal.amountMinor }, $set: { updatedAt: new Date() } },
            { new: true, session }
          );
          if (!wallet) throw new Error('PAYABLE_WALLET_MISSING');
          await PayableLedger.create([{
            userId: withdrawal.userId, amountMinor: withdrawal.amountMinor, balanceAfterMinor: wallet.balanceMinor,
            type: 'withdrawal_release', currency: 'EGP', reference: withdrawal.id, actorId: reviewerId,
            idempotencyKey: `withdrawal-release:${withdrawal.id}`
          }], { session });
        }
        item = withdrawal.toObject();
      });
      res.json({ withdrawal: item });
    } catch (e) { if (e?.status === 400 || e?.status === 409) return res.status(e.status).json({ error: e.message }); next(e); }
    finally { await session.endSession(); }
  });

  app.post('/api/admin/payouts/withdrawals/:id/mark-paid', requireAuth, async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      if (!isAdmin(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      if (!/^[a-f0-9]{24}$/i.test(String(req.params.id || ''))) return res.status(400).json({ error: 'INVALID_WITHDRAWAL_ID' });
      const data = z.object({ paymentReference: z.string().trim().min(3).max(120) }).strict().parse(req.body);
      const withdrawalId = new mongoose.Types.ObjectId(req.params.id);
      const actorId = new mongoose.Types.ObjectId(req.claims.sub);
      let item;
      await session.withTransaction(async () => {
        const withdrawal = await Withdrawal.findOneAndUpdate(
          { _id: withdrawalId, status: 'approved' },
          { $set: { status: 'paid', paymentReference: data.paymentReference, paidBy: actorId, paidAt: new Date() } },
          { new: true, runValidators: true, session }
        );
        if (!withdrawal) { const e = new Error('WITHDRAWAL_NOT_APPROVED'); e.status = 409; throw e; }
        const wallet = await PayableWallet.findOne({ userId: withdrawal.userId }).session(session).lean();
        if (!wallet) throw new Error('PAYABLE_WALLET_MISSING');
        await PayableLedger.create([{
          userId: withdrawal.userId, amountMinor: 0, balanceAfterMinor: wallet.balanceMinor,
          type: 'payout_paid', currency: 'EGP', reference: withdrawal.id, actorId,
          idempotencyKey: `payout-paid:${withdrawal.id}`
        }], { session });
        await PayoutAudit.create([{
          actorId, withdrawalId: withdrawal._id, action: 'withdrawal.paid',
          paymentReference: data.paymentReference
        }], { session });
        item = withdrawal.toObject();
      });
      res.json({ withdrawal: item });
    } catch (e) {
      if (e?.status === 409) return res.status(409).json({ error: e.message });
      if (e?.code === 11000) return res.status(409).json({ error: 'PAYOUT_ALREADY_RECORDED' });
      next(e);
    } finally { await session.endSession(); }
  });

  // Audit history is restricted to administrators and never includes payoutDetails.
  app.get('/api/admin/payouts/audit', requireAuth, async (req, res, next) => {
    try {
      if (!isAdmin(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const filter = {};
      if (req.query.withdrawalId !== undefined) {
        if (!/^[a-f0-9]{24}$/i.test(String(req.query.withdrawalId))) {
          return res.status(400).json({ error: 'INVALID_WITHDRAWAL_ID' });
        }
        filter.withdrawalId = new mongoose.Types.ObjectId(String(req.query.withdrawalId));
      }
      const items = await PayoutAudit.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .limit(250)
        .select({ actorId: 1, withdrawalId: 1, action: 1, note: 1, paymentReference: 1, createdAt: 1 })
        .lean();
      res.json({ items });
    } catch (e) { next(e); }
  });
}

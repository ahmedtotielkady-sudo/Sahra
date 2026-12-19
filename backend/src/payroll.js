import mongoose from 'mongoose';
import { z } from 'zod';
import { Wallet, WalletLedger } from './wallet.js';

const tierSchema = new mongoose.Schema({
  kind: { type: String, enum: ['host','agency'], required: true },
  minTarget: { type: Number, required: true, min: 0 },
  maxTarget: { type: Number, default: null, min: 0 },
  amountUsd: { type: Number, required: true, min: 0 },
  activeDaysRequired: { type: Number, default: 0, min: 0, max: 31 },
  effectiveFrom: { type: Date, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, required: true }
}, { timestamps: true, strict: 'throw' });
tierSchema.index({ kind: 1, minTarget: 1, effectiveFrom: -1 });

const periodEarningSchema = new mongoose.Schema({
  kind: { type: String, enum: ['host','agency'], required: true },
  beneficiaryId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  period: { type: String, required: true, match: /^\\d{4}-\\d{2}$/ },
  targetValue: { type: Number, required: true, min: 0 },
  activeDays: { type: Number, default: 0, min: 0 },
  amountUsd: { type: Number, required: true, min: 0 },
  amountCoins: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['pending','available','paid','cancelled'], default: 'available' },
  tierId: { type: mongoose.Schema.Types.ObjectId, required: true },
  approvedBy: mongoose.Schema.Types.ObjectId,
  approvedAt: Date
}, { timestamps: true, strict: 'throw' });
periodEarningSchema.index({ kind: 1, beneficiaryId: 1, period: 1 }, { unique: true });

const payoutSchema = new mongoose.Schema({
  kind: { type: String, enum: ['host','agency'], required: true },
  beneficiaryId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  period: { type: String, required: true, match: /^\\d{4}-\\d{2}$/ },
  earningId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
  amountUsd: { type: Number, required: true, min: 0 },
  amountCoins: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['pending','approved','rejected'], default: 'pending', index: true },
  reviewedBy: mongoose.Schema.Types.ObjectId,
  reviewedAt: Date,
  reviewNote: { type: String, default: '', maxlength: 240 },
  idempotencyKey: { type: String, required: true, unique: true }
}, { timestamps: true, strict: 'throw' });

const PayrollAudit = mongoose.models.SahraPayrollAudit || mongoose.model('SahraPayrollAudit', new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, required: true },
  action: { type: String, required: true },
  entityType: { type: String, required: true },
  entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
  details: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true, strict: 'throw' }));
const SalaryTier = mongoose.models.SahraSalaryTier || mongoose.model('SahraSalaryTier', tierSchema);
const PeriodEarning = mongoose.models.SahraPeriodEarning || mongoose.model('SahraPeriodEarning', periodEarningSchema);
const PayrollPayout = mongoose.models.SahraPayrollPayout || mongoose.model('SahraPayrollPayout', payoutSchema);

const admin = role => ['owner','admin'].includes(role);
export const usdToCoins = usd => Math.round(usd * 1800);
const periodPattern = /^\\d{4}-(0[1-9]|1[0-2])$/;
const idPattern = /^[a-f0-9]{24}$/i;
async function audit(actorId, action, type, id, details = {}) {
  await PayrollAudit.create({ actorId, action, entityType: type, entityId: id, details });
}
function ownerOnly(req, res) {
  if (req.claims.role !== 'owner') { res.status(403).json({ error: 'OWNER_ONLY' }); return false; }
  return true;
}

export async function initPayrollModels() {
  await Promise.all([SalaryTier.init(), PeriodEarning.init(), PayrollPayout.init(), PayrollAudit.init()]);
}

export function mountPayrollRoutes(app, { requireAuth }) {
  // Owner configures exact target bands; no assumed commission or salary percentages.
  app.get('/api/admin/payroll/tiers', requireAuth, async (req, res, next) => {
    try {
      if (!admin(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const items = await SalaryTier.find().sort({ kind: 1, minTarget: 1, effectiveFrom: -1 }).lean();
      res.json({ items, conversion: { egpPerUsd: 45, egpPer1000Coins: 25, coinsPerUsd: 1800 } });
    } catch (e) { next(e); }
  });

  app.post('/api/admin/payroll/tiers', requireAuth, async (req, res, next) => {
    try {
      if (!ownerOnly(req, res)) return;
      const data = z.object({
        kind: z.enum(['host','agency']),
        minTarget: z.number().int().min(0).max(100000000000),
        maxTarget: z.number().int().min(0).max(100000000000).nullable().optional(),
        amountUsd: z.number().min(0).max(1000000),
        activeDaysRequired: z.number().int().min(0).max(31).default(0),
        effectiveFrom: z.string().datetime()
      }).strict().parse(req.body);
      if (data.maxTarget != null && data.maxTarget < data.minTarget) return res.status(400).json({ error: 'INVALID_TARGET_RANGE' });
      const tier = await SalaryTier.create({ ...data, effectiveFrom: new Date(data.effectiveFrom), createdBy: req.claims.sub });
      await audit(req.claims.sub, 'payroll.tier.created', 'salary_tier', tier._id, data);
      res.status(201).json({ tier });
    } catch (e) { next(e); }
  });

  // Owner records verified monthly target results and locks the applicable tier.
  app.post('/api/admin/payroll/earnings', requireAuth, async (req, res, next) => {
    try {
      if (!ownerOnly(req, res)) return;
      const data = z.object({
        kind: z.enum(['host','agency']),
        beneficiaryId: z.string().regex(idPattern),
        period: z.string().regex(periodPattern),
        targetValue: z.number().int().min(0),
        activeDays: z.number().int().min(0).max(31).default(0)
      }).strict().parse(req.body);
      const Model = data.kind === 'host' ? mongoose.model('SahraHost') : mongoose.model('SahraAgency');
      const beneficiary = await Model.findById(data.beneficiaryId);
      if (!beneficiary || (data.kind === 'host' && beneficiary.status !== 'active') || (data.kind === 'agency' && beneficiary.status !== 'active')) return res.status(404).json({ error: 'BENEFICIARY_NOT_ACTIVE' });
      const tiers = await SalaryTier.find({ kind: data.kind, effectiveFrom: { $lte: new Date(data.period + '-01T00:00:00.000Z') }, minTarget: { $lte: data.targetValue }, $or: [{ maxTarget: null }, { maxTarget: { $gte: data.targetValue } }] }).sort({ minTarget: -1, effectiveFrom: -1 }).lean();
      const tier = tiers.find(t => data.activeDays >= (t.activeDaysRequired || 0));
      if (!tier) return res.status(400).json({ error: 'NO_MATCHING_TIER' });
      const beneficiaryUserId = data.kind === 'host' ? beneficiary.userId : beneficiary.ownerId;
      const earning = await PeriodEarning.findOneAndUpdate(
        { kind: data.kind, beneficiaryId: beneficiary._id, period: data.period },
        { $setOnInsert: { kind: data.kind, beneficiaryId: beneficiary._id, period: data.period, targetValue: data.targetValue, activeDays: data.activeDays, amountUsd: tier.amountUsd, amountCoins: usdToCoins(tier.amountUsd), status: 'available', tierId: tier._id, approvedBy: req.claims.sub, approvedAt: new Date() } },
        { upsert: true, new: true, runValidators: true }
      );
      await audit(req.claims.sub, 'payroll.earning.locked', data.kind, beneficiary._id, { period: data.period, targetValue: data.targetValue, amountUsd: earning.amountUsd, userId: beneficiaryUserId });
      res.status(201).json({ earning });
    } catch (e) { if (e?.code === 11000) return res.status(409).json({ error: 'PERIOD_EARNING_ALREADY_EXISTS' }); next(e); }
  });

  // Host sees only their own salary details; agency owner sees only their agency earnings.
  app.get('/api/payroll/me', requireAuth, async (req, res, next) => {
    try {
      const host = await mongoose.model('SahraHost').findOne({ userId: req.claims.sub }).select('_id').lean();
      const agencies = await mongoose.model('SahraAgency').find({ ownerId: req.claims.sub }).select('_id').lean();
      const clauses = [];
      if (host) clauses.push({ kind: 'host', beneficiaryId: host._id });
      if (agencies.length) clauses.push({ kind: 'agency', beneficiaryId: { $in: agencies.map(a => a._id) } });
      const items = clauses.length ? await PeriodEarning.find({ $or: clauses }).sort({ period: -1 }).lean() : [];
      const payouts = await PayrollPayout.find({ userId: req.claims.sub }).sort({ createdAt: -1 }).lean();
      res.json({ items, payouts, conversion: { egpPerUsd: 45, egpPer1000Coins: 25, coinsPerUsd: 1800 } });
    } catch (e) { next(e); }
  });

  app.post('/api/payroll/withdraw', requireAuth, async (req, res, next) => {
    try {
      const data = z.object({ earningId: z.string().regex(idPattern), idempotencyKey: z.string().min(16).max(100).regex(/^[A-Za-z0-9._:-]+$/) }).strict().parse(req.body);
      const host = await mongoose.model('SahraHost').findOne({ userId: req.claims.sub, status: 'active' }).select('_id').lean();
      const agency = await mongoose.model('SahraAgency').findOne({ ownerId: req.claims.sub, status: 'active' }).select('_id').lean();
      const earning = await PeriodEarning.findOne({ _id: data.earningId, status: 'available', $or: [
        ...(host ? [{ kind: 'host', beneficiaryId: host._id }] : []),
        ...(agency ? [{ kind: 'agency', beneficiaryId: agency._id }] : [])
      ] });
      if (!earning) return res.status(404).json({ error: 'EARNING_NOT_AVAILABLE' });
      const existing = await PayrollPayout.findOne({ earningId: earning._id });
      if (existing) return res.status(409).json({ error: 'WITHDRAWAL_ALREADY_REQUESTED' });
      const userId = req.claims.sub;
      const payout = await PayrollPayout.create({ kind: earning.kind, beneficiaryId: earning.beneficiaryId, userId, period: earning.period, earningId: earning._id, amountUsd: earning.amountUsd, amountCoins: earning.amountCoins, idempotencyKey: data.idempotencyKey });
      earning.status = 'pending';
      await earning.save();
      await audit(userId, 'payroll.withdrawal.requested', earning.kind, earning.beneficiaryId, { payoutId: payout._id, amountUsd: payout.amountUsd });
      res.status(201).json({ payout });
    } catch (e) { if (e?.code === 11000) return res.status(409).json({ error: 'WITHDRAWAL_ALREADY_REQUESTED' }); next(e); }
  });

  app.get('/api/admin/payroll/withdrawals', requireAuth, async (req, res, next) => {
    try {
      if (!admin(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const items = await PayrollPayout.find().sort({ createdAt: -1 }).limit(500).lean();
      res.json({ items });
    } catch (e) { next(e); }
  });

  app.post('/api/admin/payroll/withdrawals/:id/review', requireAuth, async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      if (!ownerOnly(req, res)) return;
      const data = z.object({ decision: z.enum(['approve','reject']), note: z.string().trim().max(240).default('') }).strict().parse(req.body);
      let result;
      await session.withTransaction(async () => {
        const payout = await PayrollPayout.findOne({ _id: req.params.id, status: 'pending' }).session(session);
        if (!payout) { const err = new Error('PAYOUT_NOT_PENDING'); err.status = 409; throw err; }
        const earning = await PeriodEarning.findById(payout.earningId).session(session);
        if (!earning || earning.status !== 'pending') { const err = new Error('EARNING_STATE_CONFLICT'); err.status = 409; throw err; }
        payout.status = data.decision === 'approve' ? 'approved' : 'rejected';
        payout.reviewedBy = req.claims.sub;
        payout.reviewedAt = new Date();
        payout.reviewNote = data.note;
        await payout.save({ session });
        if (data.decision === 'approve') {
          const userId = new mongoose.Types.ObjectId(payout.userId);
          const wallet = await Wallet.findOneAndUpdate({ userId }, { $inc: { balance: payout.amountCoins }, $set: { updatedAt: new Date() }, $setOnInsert: { userId } }, { new: true, upsert: true, session, setDefaultsOnInsert: true });
          await WalletLedger.create([{ userId, amount: payout.amountCoins, balanceAfter: wallet.balance, type: 'credit', reason: 'Approved host/agency salary withdrawal', idempotencyKey: 'payroll:' + payout._id, actorId: new mongoose.Types.ObjectId(req.claims.sub) }], { session });
          earning.status = 'paid';
        } else {
          earning.status = 'available';
        }
        await earning.save({ session });
        result = { payout, earningStatus: earning.status };
      });
      await audit(req.claims.sub, 'payroll.withdrawal.' + data.decision, 'payout', result.payout._id, { note: data.note });
      res.json(result);
    } catch (e) { if (e?.code === 11000) return res.status(409).json({ error: 'PAYOUT_ALREADY_PROCESSED' }); if (e?.status === 409) return res.status(409).json({ error: e.message }); next(e); }
    finally { await session.endSession(); }
  });
}

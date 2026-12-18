import mongoose from 'mongoose';
import { z } from 'zod';
import { Wallet, WalletLedger } from './wallet.js';

const agencySchema = new mongoose.Schema({
  publicId: { type: String, required: true, unique: true }, name: { type: String, required: true, trim: true, maxlength: 80 },
  logoUrl: { type: String, default: '' }, contact: { type: String, required: true, maxlength: 160 },
  ownerId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  status: { type: String, enum: ['pending','active','suspended','rejected'], default: 'pending', index: true },
  reviewedBy: mongoose.Schema.Types.ObjectId, reviewedAt: Date, acceptedTermsVersion: Number, activatedAt: Date
}, { timestamps: true, strict: 'throw' });
const hostSchema = new mongoose.Schema({
  publicId: { type: String, required: true, unique: true }, displayName: { type: String, required: true, trim: true, maxlength: 60 },
  avatarUrl: { type: String, default: '' }, contact: { type: String, required: true, maxlength: 160 },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true, index: true },
  requestedMode: { type: String, enum: ['agency','independent'], required: true }, requestedAgencyId: mongoose.Schema.Types.ObjectId,
  agencyId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
  status: { type: String, enum: ['pending','active','inactive','suspended','rejected'], default: 'pending', index: true },
  workStartAt: Date, reviewedBy: mongoose.Schema.Types.ObjectId, reviewedAt: Date
}, { timestamps: true, strict: 'throw' });
const termsSchema = new mongoose.Schema({ version: { type: Number, required: true, unique: true }, approvalFeeUsd: { type: Number, required: true, min: 0 }, graceDays: { type: Number, required: true, min: 0, max: 366 }, monthlySalesTargetCoins: { type: Number, required: true, min: 0 }, effectiveAt: { type: Date, required: true }, changedBy: { type: mongoose.Schema.Types.ObjectId, default: null } }, { timestamps: true, strict: 'throw' });
const agencyLedgerSchema = new mongoose.Schema({
  agencyId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  amount: { type: Number, required: true },
  balanceAfter: { type: Number, required: true, min: 0 },
  type: { type: String, enum: ['inventory_credit','user_recharge','admin_correction'], required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, default: null },
  actorId: { type: mongoose.Schema.Types.ObjectId, required: true },
  reason: { type: String, required: true, maxlength: 160 },
  idempotencyKey: { type: String, required: true }
}, { timestamps: true, versionKey: false, strict: 'throw' });
agencyLedgerSchema.index({ agencyId: 1, idempotencyKey: 1 }, { unique: true });
const agencyWalletSchema = new mongoose.Schema({
  agencyId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true, index: true },
  balance: { type: Number, required: true, min: 0, default: 0 },
  updatedAt: { type: Date, default: Date.now }
}, { versionKey: false });
const AgencyLedger = mongoose.models.SahraAgencyLedger || mongoose.model('SahraAgencyLedger', agencyLedgerSchema);
const AgencyWallet = mongoose.models.SahraAgencyWallet || mongoose.model('SahraAgencyWallet', agencyWalletSchema);
const agencyStaffSchema = new mongoose.Schema({
  agencyId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  staffRole: { type: String, enum: ['manager','charger'], required: true },
  canRecharge: { type: Boolean, default: true },
  dailyLimitCoins: { type: Number, required: true, min: 0, default: 0 },
  active: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, required: true },
  updatedBy: mongoose.Schema.Types.ObjectId
}, { timestamps: true, strict: 'throw' });
agencyStaffSchema.index({ agencyId: 1, userId: 1 }, { unique: true });
const AgencyStaff = mongoose.models.SahraAgencyStaff || mongoose.model('SahraAgencyStaff', agencyStaffSchema);

const auditSchema = new mongoose.Schema({ actorId: { type: mongoose.Schema.Types.ObjectId, required: true }, action: { type: String, required: true }, entityType: { type: String, required: true }, entityId: { type: mongoose.Schema.Types.ObjectId, required: true }, details: { type: mongoose.Schema.Types.Mixed, default: {} } }, { timestamps: true, strict: 'throw' });
const Agency = mongoose.models.SahraAgency || mongoose.model('SahraAgency', agencySchema);
const Host = mongoose.models.SahraHost || mongoose.model('SahraHost', hostSchema);
const AgencyTerms = mongoose.models.SahraAgencyTerms || mongoose.model('SahraAgencyTerms', termsSchema);
const AgencyHostAudit = mongoose.models.SahraAgencyHostAudit || mongoose.model('SahraAgencyHostAudit', auditSchema);
const agencyApply = z.object({ name: z.string().trim().min(2).max(80), logoUrl: z.string().url().max(500).optional().or(z.literal('')), contact: z.string().trim().min(3).max(160) }).strict();
const hostApply = z.object({ displayName: z.string().trim().min(2).max(60), avatarUrl: z.string().url().max(500).optional().or(z.literal('')), contact: z.string().trim().min(3).max(160), mode: z.enum(['agency','independent']), agencyId: z.string().regex(/^[a-f0-9]{24}$/i).optional() }).strict();

const makeId = prefix => `${prefix}-${new mongoose.Types.ObjectId().toString().slice(-10).toUpperCase()}`;
const isAdmin = role => ['owner','admin'].includes(role);
async function audit(actorId, action, entityType, entityId, details = {}) { await AgencyHostAudit.create({ actorId, action, entityType, entityId, details }); }

export async function initAgencyHostModels() {
  await Promise.all([Agency.init(), Host.init(), AgencyTerms.init(), AgencyHostAudit.init(), AgencyLedger.init(), AgencyWallet.init(), AgencyStaff.init()]);
  if (!(await AgencyTerms.exists({})) ) await AgencyTerms.create({ version: 1, approvalFeeUsd: 500, graceDays: 30, monthlySalesTargetCoins: 5000000, effectiveAt: new Date(), changedBy: null });
}

export function mountAgencyHostRoutes(app, { requireAuth }) {
  app.post('/api/agencies/apply', requireAuth, async (req, res, next) => {
    try { const data = agencyApply.parse(req.body); if (await Agency.exists({ ownerId: req.claims.sub, status: { $in: ['pending','active'] } })) return res.status(409).json({ error: 'AGENCY_APPLICATION_EXISTS' });
      const agency = await Agency.create({ ...data, publicId: makeId('AG'), ownerId: req.claims.sub }); await audit(req.claims.sub, 'agency.applied', 'agency', agency._id);
      res.status(201).json({ id: agency.id, publicId: agency.publicId, status: agency.status });
    } catch (e) { next(e); }
  });
  // Owner/admin allocates inventory to an approved agency. Agency users cannot mint coins.
  app.post('/api/admin/agencies/:id/inventory/credit', requireAuth, async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      if (!isAdmin(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const data = z.object({ amount: z.number().int().min(1).max(1000000000), reason: z.string().trim().min(3).max(160), idempotencyKey: z.string().trim().min(16).max(100).regex(/^[A-Za-z0-9._:-]+$/) }).strict().parse(req.body);
      const agencyId = new mongoose.Types.ObjectId(req.params.id), actorId = new mongoose.Types.ObjectId(req.claims.sub);
      let result;
      await session.withTransaction(async () => {
        const agency = await Agency.findOne({ _id: agencyId, status: 'active' }).session(session);
        if (!agency) { const e = new Error('AGENCY_NOT_ACTIVE'); e.status = 404; throw e; }
        const prior = await AgencyLedger.findOne({ agencyId, idempotencyKey: data.idempotencyKey }).session(session);
        if (prior) { if (prior.type !== 'inventory_credit' || prior.amount !== data.amount) { const e = new Error('IDEMPOTENCY_CONFLICT'); e.status = 409; throw e; } result = { balance: prior.balanceAfter, duplicate: true, ledgerId: prior.id }; return; }
        const wallet = await AgencyWallet.findOneAndUpdate({ agencyId }, { $inc: { balance: data.amount }, $set: { updatedAt: new Date() }, $setOnInsert: { agencyId } }, { new: true, upsert: true, session });
        const [entry] = await AgencyLedger.create([{ agencyId, amount: data.amount, balanceAfter: wallet.balance, type: 'inventory_credit', actorId, reason: data.reason, idempotencyKey: data.idempotencyKey }], { session });
        result = { balance: wallet.balance, duplicate: false, ledgerId: entry.id };
      });
      res.json(result);
    } catch (e) { if (e?.code === 11000) return res.status(409).json({ error: 'IDEMPOTENCY_CONFLICT' }); next(e); }
    finally { await session.endSession(); }
  });

  // Agency owner manages staff access and per-person daily recharge limits.
  app.post('/api/agencies/:id/staff', requireAuth, async (req, res, next) => {
    try {
      const data = z.object({ userId: z.string().regex(/^[a-f0-9]{24}$/i), staffRole: z.enum(['manager','charger']), dailyLimitCoins: z.number().int().min(0).max(100000000), canRecharge: z.boolean().default(true) }).strict().parse(req.body);
      const agency = await Agency.findOne({ _id: req.params.id, ownerId: req.claims.sub, status: 'active' });
      if (!agency && !isAdmin(req.claims.role)) return res.status(404).json({ error: 'AGENCY_NOT_FOUND' });
      if (!agency) return res.status(404).json({ error: 'AGENCY_NOT_FOUND' });
      const user = await mongoose.model('User').findById(data.userId).select('_id role active');
      if (!user || user.role !== 'user' || !user.active) return res.status(400).json({ error: 'STAFF_USER_NOT_ELIGIBLE' });
      const staff = await AgencyStaff.findOneAndUpdate({ agencyId: agency._id, userId: user._id }, { $set: { staffRole: data.staffRole, dailyLimitCoins: data.dailyLimitCoins, canRecharge: data.canRecharge, active: true, updatedBy: req.claims.sub }, $setOnInsert: { createdBy: req.claims.sub } }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
      await audit(req.claims.sub, 'agency.staff.upsert', 'agency', agency._id, { staffUserId: user.id, staffRole: data.staffRole, dailyLimitCoins: data.dailyLimitCoins });
      res.status(200).json({ id: staff.id, userId: staff.userId, staffRole: staff.staffRole, dailyLimitCoins: staff.dailyLimitCoins, canRecharge: staff.canRecharge, active: staff.active });
    } catch (e) { if (e?.code === 11000) return res.status(409).json({ error: 'STAFF_ALREADY_EXISTS' }); next(e); }
  });

  app.get('/api/agencies/:id/staff', requireAuth, async (req, res, next) => {
    try {
      const agency = await Agency.findOne({ _id: req.params.id, ownerId: req.claims.sub, status: 'active' });
      if (!agency && !isAdmin(req.claims.role)) return res.status(404).json({ error: 'AGENCY_NOT_FOUND' });
      const items = await AgencyStaff.find({ agencyId: req.params.id }).select('-__v').lean();
      res.json({ items });
    } catch (e) { next(e); }
  });

  app.patch('/api/agencies/:id/staff/:staffId', requireAuth, async (req, res, next) => {
    try {
      const data = z.object({ active: z.boolean().optional(), canRecharge: z.boolean().optional(), dailyLimitCoins: z.number().int().min(0).max(100000000).optional(), staffRole: z.enum(['manager','charger']).optional() }).strict().refine(x => Object.keys(x).length > 0).parse(req.body);
      const agency = await Agency.findOne({ _id: req.params.id, ownerId: req.claims.sub, status: 'active' });
      if (!agency && !isAdmin(req.claims.role)) return res.status(404).json({ error: 'AGENCY_NOT_FOUND' });
      const staff = await AgencyStaff.findOneAndUpdate({ _id: req.params.staffId, agencyId: req.params.id }, { $set: { ...data, updatedBy: req.claims.sub } }, { new: true, runValidators: true });
      if (!staff) return res.status(404).json({ error: 'STAFF_NOT_FOUND' });
      await audit(req.claims.sub, 'agency.staff.updated', 'agency', agency?._id || staff.agencyId, { staffId: staff.id, changes: data });
      res.json({ id: staff.id, active: staff.active, canRecharge: staff.canRecharge, dailyLimitCoins: staff.dailyLimitCoins, staffRole: staff.staffRole });
    } catch (e) { next(e); }
  });

  // Agency owner recharges a normal user: inventory debit and user credit are atomic.
  app.post('/api/agencies/:id/recharge', requireAuth, async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      const data = z.object({ userId: z.string().regex(/^[a-f0-9]{24}$/i), amount: z.number().int().min(1).max(10000000), idempotencyKey: z.string().trim().min(16).max(100).regex(/^[A-Za-z0-9._:-]+$/) }).strict().parse(req.body);
      const agencyId = new mongoose.Types.ObjectId(req.params.id), userId = new mongoose.Types.ObjectId(data.userId), actorId = new mongoose.Types.ObjectId(req.claims.sub);
      let result;
      await session.withTransaction(async () => {
        const agency = await Agency.findOne({ _id: agencyId, status: 'active' }).session(session);
        if (!agency) { const e = new Error('AGENCY_NOT_FOUND'); e.status = 404; throw e; }
        let staffAccess = null;
        if (String(agency.ownerId) !== String(actorId) && !isAdmin(req.claims.role)) {
          staffAccess = await AgencyStaff.findOne({ agencyId, userId: actorId, active: true, canRecharge: true }).session(session);
          if (!staffAccess) { const e = new Error('AGENCY_RECHARGE_FORBIDDEN'); e.status = 403; throw e; }
          if (data.amount > staffAccess.dailyLimitCoins) { const e = new Error('STAFF_TRANSACTION_LIMIT_EXCEEDED'); e.status = 403; throw e; }
          const dayStart = new Date(); dayStart.setUTCHours(0,0,0,0);
          const daily = await AgencyLedger.aggregate([{ $match: { agencyId, actorId, type: 'user_recharge', createdAt: { $gte: dayStart } } }, { $group: { _id: null, total: { $sum: { $abs: '$amount' } } } }]).session(session);
          if ((daily[0]?.total || 0) + data.amount > staffAccess.dailyLimitCoins) { const e = new Error('STAFF_DAILY_LIMIT_EXCEEDED'); e.status = 403; throw e; }
        }
        const target = await mongoose.model('User').findById(userId).session(session);
        if (!target || target.role !== 'user' || !target.active) { const e = new Error('USER_NOT_ELIGIBLE_FOR_AGENCY_RECHARGE'); e.status = 400; throw e; }
        const prior = await AgencyLedger.findOne({ agencyId, idempotencyKey: data.idempotencyKey }).session(session);
        if (prior) { if (prior.type !== 'user_recharge' || prior.amount !== -data.amount || String(prior.userId) !== String(userId)) { const e = new Error('IDEMPOTENCY_CONFLICT'); e.status = 409; throw e; } result = { agencyBalance: prior.balanceAfter, duplicate: true, ledgerId: prior.id }; return; }
        const agencyWallet = await AgencyWallet.findOneAndUpdate({ agencyId, balance: { $gte: data.amount } }, { $inc: { balance: -data.amount }, $set: { updatedAt: new Date() } }, { new: true, session });
        if (!agencyWallet) { const e = new Error('INSUFFICIENT_AGENCY_INVENTORY'); e.status = 409; throw e; }
        const userWallet = await Wallet.findOneAndUpdate({ userId }, { $inc: { balance: data.amount }, $set: { updatedAt: new Date() }, $setOnInsert: { userId } }, { new: true, upsert: true, session, setDefaultsOnInsert: true });
        const [agencyEntry] = await AgencyLedger.create([{ agencyId, amount: -data.amount, balanceAfter: agencyWallet.balance, type: 'user_recharge', userId, actorId, reason: 'Agency recharge to ordinary user', idempotencyKey: data.idempotencyKey }], { session });
        await WalletLedger.create([{ userId, amount: data.amount, balanceAfter: userWallet.balance, type: 'credit', reason: 'Agency recharge', idempotencyKey: `agency:${agencyId}:${data.idempotencyKey}`, actorId }], { session });
        result = { agencyBalance: agencyWallet.balance, userBalance: userWallet.balance, duplicate: false, ledgerId: agencyEntry.id };
      });
      res.json(result);
    } catch (e) { if (e?.code === 11000) return res.status(409).json({ error: 'IDEMPOTENCY_CONFLICT' }); if (e?.status === 409) return res.status(409).json({ error: e.message }); next(e); }
    finally { await session.endSession(); }
  });

  app.get('/api/agencies/:id/wallet', requireAuth, async (req, res, next) => {
    try {
      const agency = await Agency.findOne({ _id: req.params.id, ownerId: req.claims.sub, status: 'active' });
      if (!agency && !isAdmin(req.claims.role)) return res.status(404).json({ error: 'AGENCY_NOT_FOUND' });
      const wallet = await AgencyWallet.findOne({ agencyId: req.params.id }).lean();
      res.json({ balance: wallet?.balance ?? 0 });
    } catch (e) { next(e); }
  });

  app.get('/api/agencies/mine', requireAuth, async (req, res, next) => { try { const items = await Agency.find({ ownerId: req.claims.sub }).lean(); res.json({ items }); } catch (e) { next(e); } });
  app.get('/api/admin/agencies', requireAuth, async (req, res, next) => { try { if (!isAdmin(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' }); const items = await Agency.find().sort({ createdAt: -1 }).lean(); res.json({ items }); } catch (e) { next(e); } });
  app.post('/api/admin/agencies/:id/review', requireAuth, async (req, res, next) => {
    try { if (!isAdmin(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' }); const data = z.object({ decision: z.enum(['approve','reject','suspend']) }).strict().parse(req.body);
      const status = ({ approve: 'active', reject: 'rejected', suspend: 'suspended' })[data.decision]; const agency = await Agency.findByIdAndUpdate(req.params.id, { $set: { status, reviewedBy: req.claims.sub, reviewedAt: new Date(), ...(status === 'active' ? { activatedAt: new Date() } : {}) } }, { new: true, runValidators: true });
      if (!agency) return res.status(404).json({ error: 'AGENCY_NOT_FOUND' }); await audit(req.claims.sub, `agency.${data.decision}`, 'agency', agency._id); res.json({ id: agency.id, status: agency.status });
    } catch (e) { next(e); }
  });
  app.post('/api/hosts/apply', requireAuth, async (req, res, next) => {
    try { const data = hostApply.parse(req.body); if (data.mode === 'independent' && data.agencyId) return res.status(400).json({ error: 'AGENCY_NOT_ALLOWED_FOR_INDEPENDENT_HOST' }); const existingHost = await Host.findOne({ userId: req.claims.sub }); if (existingHost && ['pending','active','suspended'].includes(existingHost.status)) return res.status(409).json({ error: 'HOST_APPLICATION_EXISTS' });
      let requestedAgencyId; if (data.mode === 'agency') { if (!data.agencyId) return res.status(400).json({ error: 'AGENCY_REQUIRED' }); const agency = await Agency.findOne({ _id: data.agencyId, status: 'active' }); if (!agency) return res.status(400).json({ error: 'AGENCY_NOT_AVAILABLE' }); requestedAgencyId = agency._id; }
      const host = existingHost ? await Host.findOneAndUpdate({ _id: existingHost._id, status: { $in: ['rejected','inactive'] } }, { $set: { displayName: data.displayName, avatarUrl: data.avatarUrl || '', contact: data.contact, requestedMode: data.mode, requestedAgencyId: requestedAgencyId || null, agencyId: null, status: 'pending', reviewedBy: null, reviewedAt: null, workStartAt: null } }, { new: true, runValidators: true }) : await Host.create({ userId: req.claims.sub, displayName: data.displayName, avatarUrl: data.avatarUrl || '', contact: data.contact, requestedMode: data.mode, requestedAgencyId, publicId: makeId('HT') });
      if (!host) return res.status(409).json({ error: 'HOST_APPLICATION_CHANGED_RETRY' }); await audit(req.claims.sub, 'host.applied', 'host', host._id); res.status(existingHost ? 200 : 201).json({ id: host.id, publicId: host.publicId, status: host.status });
    } catch (e) { next(e); }
  });
  app.get('/api/hosts/me', requireAuth, async (req, res, next) => { try { const host = await Host.findOne({ userId: req.claims.sub }).lean(); res.json({ host }); } catch (e) { next(e); } });
  app.get('/api/admin/hosts', requireAuth, async (req, res, next) => { try { if (!isAdmin(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' }); const items = await Host.find().sort({ createdAt: -1 }).lean(); res.json({ items }); } catch (e) { next(e); } });
  app.post('/api/admin/hosts/:id/review', requireAuth, async (req, res, next) => {
    try { if (!isAdmin(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' }); const data = z.object({ decision: z.enum(['approve','reject','suspend','deactivate']) }).strict().parse(req.body); const host = await Host.findById(req.params.id); if (!host) return res.status(404).json({ error: 'HOST_NOT_FOUND' });
      if (data.decision === 'approve' && host.requestedMode === 'agency') { const agency = await Agency.findOne({ _id: host.requestedAgencyId, status: 'active' }); if (!agency) return res.status(409).json({ error: 'AGENCY_NOT_ACTIVE' }); const existing = await Host.exists({ userId: host.userId, status: 'active', _id: { $ne: host._id } }); if (existing) return res.status(409).json({ error: 'HOST_ALREADY_ACTIVE' }); host.agencyId = agency._id; }
      host.status = ({ approve: 'active', reject: 'rejected', suspend: 'suspended', deactivate: 'inactive' })[data.decision]; host.reviewedBy = req.claims.sub; host.reviewedAt = new Date(); if (data.decision === 'approve') host.workStartAt = new Date(); await host.save();
      await audit(req.claims.sub, `host.${data.decision}`, 'host', host._id, { agencyId: host.agencyId }); res.json({ id: host.id, status: host.status, agencyId: host.agencyId });
    } catch (e) { next(e); }
  });
  // Admin-only host lookup and controlled agency assignment/removal.
  app.get('/api/admin/hosts/lookup/:publicId', requireAuth, async (req, res, next) => {
    try {
      if (!isAdmin(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const host = await Host.findOne({ publicId: String(req.params.publicId).trim().toUpperCase() }).lean();
      if (!host) return res.status(404).json({ error: 'HOST_NOT_FOUND' });
      const agency = host.agencyId ? await Agency.findById(host.agencyId).select('publicId name status').lean() : null;
      res.json({ host, agency });
    } catch (e) { next(e); }
  });

  app.post('/api/admin/hosts/:id/agency', requireAuth, async (req, res, next) => {
    try {
      if (!isAdmin(req.claims.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const data = z.object({ agencyId: z.string().regex(/^[a-f0-9]{24}$/i).nullable(), reason: z.string().trim().min(3).max(160) }).strict().parse(req.body);
      const host = await Host.findById(req.params.id);
      if (!host) return res.status(404).json({ error: 'HOST_NOT_FOUND' });
      if (host.status !== 'active') return res.status(409).json({ error: 'HOST_NOT_ACTIVE' });
      let agencyId = null;
      if (data.agencyId) {
        const agency = await Agency.findOne({ _id: data.agencyId, status: 'active' });
        if (!agency) return res.status(400).json({ error: 'AGENCY_NOT_AVAILABLE' });
        agencyId = agency._id;
      }
      const previousAgencyId = host.agencyId || null;
      host.agencyId = agencyId;
      host.requestedMode = agencyId ? 'agency' : 'independent';
      host.requestedAgencyId = agencyId;
      host.reviewedBy = req.claims.sub;
      host.reviewedAt = new Date();
      await host.save();
      await audit(req.claims.sub, agencyId ? 'host.agency.transferred' : 'host.agency.removed', 'host', host._id, { previousAgencyId, agencyId, reason: data.reason });
      res.json({ id: host.id, status: host.status, agencyId: host.agencyId, requestedMode: host.requestedMode });
    } catch (e) { next(e); }
  });

  app.get('/api/agencies/:id/hosts', requireAuth, async (req, res, next) => { try { const agency = await Agency.findOne({ _id: req.params.id, ownerId: req.claims.sub, status: 'active' }); if (!agency && !isAdmin(req.claims.role)) return res.status(404).json({ error: 'AGENCY_NOT_FOUND' }); const filter = isAdmin(req.claims.role) ? { agencyId: req.params.id } : { agencyId: agency._id }; const items = await Host.find(filter).lean(); res.json({ items }); } catch (e) { next(e); } });
}

export const agencyHostModels = { Agency, Host, AgencyTerms, AgencyHostAudit, AgencyWallet, AgencyLedger, AgencyStaff };
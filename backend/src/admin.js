import mongoose from 'mongoose';
import { z } from 'zod';

const auditSchema = new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  action: { type: String, required: true, maxlength: 80 },
  targetType: { type: String, required: true, maxlength: 40 },
  targetId: { type: String, required: true, maxlength: 80 },
  changes: { type: mongoose.Schema.Types.Mixed, default: {} },
  ip: { type: String, default: '' }
}, { timestamps: true, strict: 'throw', versionKey: false });
auditSchema.index({ createdAt: -1 });
const AdminAudit = mongoose.models.SahraAdminAudit || mongoose.model('SahraAdminAudit', auditSchema);


const appSettingsSchema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
  data: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true, strict: 'throw', versionKey: false });
const AppSettings = mongoose.models.SahraAppSettings || mongoose.model('SahraAppSettings', appSettingsSchema);

const appSettingsSchemaInput = z.object({
  appName: z.string().trim().min(1).max(80).optional(),
  announcement: z.string().max(1000).optional(),
  topupNote: z.string().max(1000).optional(),
  payWallet: z.string().trim().max(80).optional(),
  payName: z.string().trim().max(100).optional(),
  payChannel: z.string().trim().max(80).optional(),
  minTopup: z.number().int().min(0).max(100000000).optional(),
  allowRoomCreation: z.boolean().optional(),
  giftEnabled: z.boolean().optional()
}).strict();

const isStaff = role => role === 'owner' || role === 'admin';
const requireStaff = (req, res, next) => isStaff(req.claims?.role) ? next() : res.status(403).json({ error: 'FORBIDDEN' });
const requireOwner = (req, res, next) => req.claims?.role === 'owner' ? next() : res.status(403).json({ error: 'OWNER_ONLY' });

async function recordAudit(req, action, targetType, targetId, changes = {}) {
  await AdminAudit.create({
    actorId: req.claims.sub, action, targetType, targetId: String(targetId),
    changes, ip: String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').slice(0, 120)
  });
}

export function mountAdminRoutes(app, { requireAuth, User }) {
  app.get('/api/settings/public', requireAuth, async (_req, res, next) => {
    try {
      const owner = await User.findOne({ role: 'owner', active: true }).select('_id').lean();
      if (!owner) return res.json({ settings: {} });
      const row = await AppSettings.findOne({ ownerId: owner._id }).select('data').lean();
      res.json({ settings: row?.data || {} });
    } catch (e) { next(e); }
  });
  app.use('/api/admin', requireAuth, requireStaff);

  app.get('/api/admin/settings', requireOwner, async (req, res, next) => {
    try { const row = await AppSettings.findOne({ ownerId: req.claims.sub }).lean(); res.json({ settings: row?.data || {} }); }
    catch (e) { next(e); }
  });

  app.put('/api/admin/settings', requireOwner, async (req, res, next) => {
    try {
      const patch = appSettingsSchemaInput.parse(req.body);
      const current = await AppSettings.findOne({ ownerId: req.claims.sub }).lean();
      const data = { ...(current?.data || {}), ...patch };
      const row = await AppSettings.findOneAndUpdate(
        { ownerId: req.claims.sub }, { $set: { data } }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
      ).lean();
      await recordAudit(req, 'settings.updated', 'settings', String(row._id), { fields: Object.keys(patch) });
      res.json({ settings: row.data });
    } catch (e) { next(e); }
  });

  app.get('/api/admin/overview', async (_req, res, next) => {
    try {
      const Record = mongoose.model('SahraRecord');
      const Wallet = mongoose.model('Wallet');
      const Agency = mongoose.model('SahraAgency');
      const Host = mongoose.model('SahraHost');
      const [users, activeUsers, rooms, messages, giftMessages, agencies, activeAgencies, hosts, activeHosts, wallets, ledger, database] = await Promise.all([
        User.countDocuments(),
        User.countDocuments({ active: true }),
        Record.countDocuments({ collection: 'rooms' }),
        Record.countDocuments({ collection: 'messages' }),
        Record.countDocuments({ collection: 'messages', 'data.kind': 'gift' }),
        Agency.countDocuments(),
        Agency.countDocuments({ status: 'active' }),
        Host.countDocuments(),
        Host.countDocuments({ status: 'active' }),
        Wallet.aggregate([{ $group: { _id: null, totalBalance: { $sum: '$balance' }, walletCount: { $sum: 1 } } }]),
        mongoose.connection.db.collection('walletledgers').aggregate([{ $group: { _id: null, credits: { $sum: { $cond: [{ $gt: ['$amount', 0] }, '$amount', 0] } }, debits: { $sum: { $cond: [{ $lt: ['$amount', 0] }, { $abs: '$amount' }, 0] } } } }]).toArray(),
        mongoose.connection.readyState
      ]);
      res.json({
        users: { total: users, active: activeUsers },
        rooms: { total: rooms },
        messages: { total: messages, gifts: giftMessages },
        agencies: { total: agencies, active: activeAgencies },
        hosts: { total: hosts, active: activeHosts },
        wallet: { totalBalance: wallets[0]?.totalBalance || 0, wallets: wallets[0]?.walletCount || 0, ledgerCredits: ledger[0]?.credits || 0, ledgerDebits: ledger[0]?.debits || 0 },
        services: { database: database === 1 ? 'connected' : 'disconnected', livekit: Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET) ? 'configured' : 'not_configured' }
      });
    } catch (e) { next(e); }
  });

  app.get('/api/admin/users', async (req, res, next) => {
    try {
      const page = Math.max(1, Math.min(100000, Number(req.query.page) || 1));
      const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 25));
      const query = String(req.query.q || '').trim().slice(0, 80);
      const filter = query ? { $or: [
        { email: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
        { displayName: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }
      ] } : {};
      const [items, total] = await Promise.all([
        User.find(filter).select('_id email displayName role active legacyUserId createdAt updatedAt').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        User.countDocuments(filter)
      ]);
      res.json({ items: items.map(u => ({ id: String(u._id), email: u.email, displayName: u.displayName, role: u.role, active: u.active, legacyUserId: u.legacyUserId || null, createdAt: u.createdAt, updatedAt: u.updatedAt })), page, limit, total, pages: Math.ceil(total / limit) });
    } catch (e) { next(e); }
  });

  app.patch('/api/admin/users/:id/status', requireOwner, async (req, res, next) => {
    try {
      const body = z.object({ active: z.boolean(), reason: z.string().trim().min(3).max(160) }).strict().parse(req.body);
      const target = await User.findById(req.params.id);
      if (!target) return res.status(404).json({ error: 'USER_NOT_FOUND' });
      if (target.role === 'owner') return res.status(409).json({ error: 'OWNER_PROTECTED' });
      if (String(target._id) === String(req.claims.sub) && body.active === false) return res.status(409).json({ error: 'CANNOT_DISABLE_SELF' });
      const before = target.active;
      target.active = body.active;
      await target.save();
      await recordAudit(req, body.active ? 'user.activated' : 'user.suspended', 'user', target.id, { before, after: body.active, reason: body.reason });
      res.json({ id: target.id, active: target.active });
    } catch (e) { next(e); }
  });

  app.patch('/api/admin/users/:id/role', requireOwner, async (req, res, next) => {
    try {
      const body = z.object({ role: z.enum(['admin', 'user']), reason: z.string().trim().min(3).max(160) }).strict().parse(req.body);
      const target = await User.findById(req.params.id);
      if (!target) return res.status(404).json({ error: 'USER_NOT_FOUND' });
      if (target.role === 'owner' || String(target._id) === String(req.claims.sub)) return res.status(409).json({ error: 'OWNER_PROTECTED' });
      const before = target.role;
      target.role = body.role;
      await target.save();
      await recordAudit(req, 'user.role_changed', 'user', target.id, { before, after: body.role, reason: body.reason });
      res.json({ id: target.id, role: target.role });
    } catch (e) { next(e); }
  });

  app.get('/api/admin/audit', async (req, res, next) => {
    try {
      const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 50));
      const items = await AdminAudit.find().sort({ createdAt: -1 }).limit(limit).lean();
      res.json({ items: items.map(x => ({ id: String(x._id), actorId: String(x.actorId), action: x.action, targetType: x.targetType, targetId: x.targetId, changes: x.changes, createdAt: x.createdAt, ip: x.ip })) });
    } catch (e) { next(e); }
  });
}

import 'dotenv/config';
import express from 'express';
import mongoose from 'mongoose';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { mountAdminRoutes } from './admin.js';
import { registerSchema, loginSchema, normalizeRegistrationInput } from './auth-validation.js';
import { mountWalletRoutes } from './wallet.js';
import { mountTopupRoutes } from './topups.js';
import { mountDataRoutes, roomPermission, initDataModels } from './data.js';
import { mountLiveKitRoutes } from './livekit.js';
import { matchesBootstrapSecret } from './security.js';
import { mountAgencyHostRoutes, initAgencyHostModels } from './agencies-hosts.js';
import { mountFamilyRoutes } from './families.js';
import { mountMessagingRoutes } from './messaging.js';
import { mountPayoutRoutes, initPayoutModels } from './payouts.js';
import { mountGiftAccountingRoutes, initGiftAccountingModels } from './gift-accounting.js';
import { mountGiftSendRoutes } from './gift-send.js';
import { mountGiftCatalogRoutes, initGiftCatalogModels } from './gift-catalog.js';
import { mountPackageRoutes, initPackageModels } from './package-catalog.js';
import { mountLegacyLinkRoutes, initLegacyLinkModels } from './legacy-linking.js';

const required = ['MONGODB_URI', 'JWT_SECRET'];
for (const key of required) if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
if (process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');

const app = express();
app.disable('x-powered-by');
app.use(helmet());
const origins = (process.env.CORS_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
app.use(cors({ origin(origin, cb) { if (!origin || origins.includes(origin)) return cb(null, true); cb(new Error('Origin not allowed')); }, credentials: true }));
app.use(express.json({ limit: '256kb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false }));
const ownerBootstrapLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'TOO_MANY_BOOTSTRAP_ATTEMPTS' }
});
const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  displayName: { type: String, required: true, trim: true, maxlength: 60 },
  avatarUrl: { type: String, default: '', maxlength: 2048 },
  country: { type: String, default: '', trim: true, maxlength: 60 },
  countryLocked: { type: Boolean, default: false },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['owner', 'admin', 'user'], default: 'user' },
  legacyUserId: { type: String, index: true, sparse: true },
  active: { type: Boolean, default: true }
}, { timestamps: true, strict: 'throw' });
userSchema.index({ role: 1 }, { unique: true, partialFilterExpression: { role: 'owner' } });
const User = mongoose.model('User', userSchema);

const tokenFor = user => jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '12h', issuer: 'sahra-api', audience: 'sahra-app' });
const publicUser = user => ({
  id: String(user.id || user._id),
  email: user.email,
  displayName: user.displayName,
  name: user.displayName,
  avatarUrl: user.avatarUrl || '',
  country: user.country || '',
  countryLocked: Boolean(user.countryLocked),
  joinedAt: user.createdAt || null,
  role: user.role,
  banned: !user.active
});

async function profilePayload(user) {
  const profile = publicUser(user);
  const Host = mongoose.models.SahraHost;
  if (Host && await Host.exists({ userId: user._id, status: 'active' })) profile.role = 'agent';
  return profile;
}


async function requireAuth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  try {
    const claims = jwt.verify(token, process.env.JWT_SECRET, { issuer: 'sahra-api', audience: 'sahra-app' });
    const user = await User.findById(claims.sub);
    if (!user || !user.active) return res.status(401).json({ error: 'UNAUTHORIZED' });
    // Use the current database role, not a stale role embedded in a JWT.
    req.claims = { ...claims, role: user.role };
    next();
  } catch { res.status(401).json({ error: 'UNAUTHORIZED' }); }
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'sahra-api' }));

mountWalletRoutes(app, { requireAuth });
mountTopupRoutes(app, { requireAuth, User });
mountDataRoutes(app, { requireAuth, User });
mountLiveKitRoutes(app, { requireAuth, roomPermission });
mountAgencyHostRoutes(app, { requireAuth });
mountFamilyRoutes(app, { requireAuth, User });
mountMessagingRoutes(app, { requireAuth, User });
mountPayoutRoutes(app, { requireAuth });
mountGiftAccountingRoutes(app, { requireAuth });
mountGiftSendRoutes(app, { requireAuth });
mountGiftCatalogRoutes(app, { requireAuth });
mountPackageRoutes(app, { requireAuth });
mountAdminRoutes(app, { requireAuth, User });
mountLegacyLinkRoutes(app, { requireAuth, User, recordAudit: async (req, action, targetType, targetId, changes = {}) => {
  const Audit = mongoose.models.SahraAdminAudit;
  if (!Audit) throw new Error('ADMIN_AUDIT_MODEL_NOT_READY');
  await Audit.create({ actorId: req.claims.sub, action, targetType, targetId: String(targetId), changes, ip: String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').slice(0, 120) });
} });

async function registerUser(req, res, next) {
  try {
    const raw = req.body || {};
    // Older Sahra frontend forms allow an omitted display name. Derive a neutral
    // initial label from the email; the user can edit it in their profile later.
    const data = registerSchema.parse(normalizeRegistrationInput(raw));
    const email = data.email.toLowerCase();
    if (await User.exists({ email })) return res.status(409).json({ error: 'EMAIL_IN_USE', code: 'email_taken' });
    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await User.create({ email, displayName: data.displayName, passwordHash, role: 'user' });
    res.status(201).json({ token: tokenFor(user), user: publicUser(user) });
  } catch (e) { next(e); }
}

async function loginUser(req, res, next) {
  try {
    const data = loginSchema.parse(req.body);
    const user = await User.findOne({ email: data.email.toLowerCase(), active: true }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(data.password, user.passwordHash))) return res.status(401).json({ error: 'INVALID_CREDENTIALS', code: 'invalid_credentials' });
    res.json({ token: tokenFor(user), user: publicUser(user) });
  } catch (e) { next(e); }
}

// Canonical Sahra endpoints plus compatibility aliases used by the imported
// email/password form. OAuth, password reset, and one-time-code flows remain
// deliberately unsupported until their Sahra implementations are complete.
app.post('/api/auth/register', registerUser);
app.post('/api/auth/signup', registerUser);
app.post('/api/auth/login', loginUser);
app.post('/api/auth/signin', loginUser);

app.get('/api/users/search', requireAuth, async (req, res, next) => {
  try {
    const query = String(req.query.q || '').trim().slice(0, 60);
    if (query.length < 2) return res.json({ users: [] });
    const escaped = query.split('').map(ch => /[.*+?^$()|[\\]{}]/.test(ch) ? '\\' + ch : ch).join('');
    const users = await User.find({
      active: true,
      _id: { $ne: req.claims.sub },
      $or: [
        { displayName: { $regex: escaped, $options: 'i' } },
        ...(query.includes('@') ? [{ email: query.toLowerCase() }] : [])
      ]
    }).select('_id displayName').sort({ displayName: 1 }).limit(20).lean();
    res.json({ users: users.map(user => ({ id: String(user._id), displayName: user.displayName, avatarUrl: '' })) });
  } catch (e) { next(e); }
});

const profilePatchSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  avatarUrl: z.string().max(2048).refine(value => value === '' || (() => { try { return new URL(value).protocol === 'https:'; } catch { return false; } })(), 'HTTPS avatar URL required').optional(),
  country: z.string().trim().min(2).max(60).optional()
}).strict();

app.get('/api/profile/me', requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.claims.sub);
    if (!user || !user.active) return res.status(401).json({ error: 'UNAUTHORIZED' });
    res.json({ profile: await profilePayload(user) });
  } catch (e) { next(e); }
});

app.patch('/api/profile/me', requireAuth, async (req, res, next) => {
  try {
    const patch = profilePatchSchema.parse(req.body);
    const user = await User.findById(req.claims.sub);
    if (!user || !user.active) return res.status(401).json({ error: 'UNAUTHORIZED' });
    if (patch.country !== undefined && user.countryLocked && patch.country !== user.country) {
      return res.status(403).json({ error: 'COUNTRY_LOCKED' });
    }
    if (patch.name !== undefined) user.displayName = patch.name;
    if (patch.avatarUrl !== undefined) user.avatarUrl = patch.avatarUrl;
    if (patch.country !== undefined && patch.country !== user.country) {
      user.country = patch.country;
      user.countryLocked = true;
    }
    await user.save();
    res.json({ profile: await profilePayload(user) });
  } catch (e) { next(e); }
});

app.get('/api/auth/me', requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.claims.sub);
    if (!user || !user.active) return res.status(401).json({ error: 'UNAUTHORIZED' });
    res.json({ user: publicUser(user) });
  } catch (e) { next(e); }
});

// One-time bootstrap: only works while no owner exists. Never expose this secret in frontend code.
app.post('/api/auth/bootstrap-owner', ownerBootstrapLimiter, async (req, res, next) => {
  try {
    const supplied = req.get('x-owner-bootstrap-secret');
    const expected = process.env.OWNER_BOOTSTRAP_SECRET;
    if (!matchesBootstrapSecret(supplied, expected)) return res.status(404).json({ error: 'NOT_FOUND' });
    if (await User.exists({ role: 'owner' })) return res.status(409).json({ error: 'OWNER_ALREADY_EXISTS' });
    const data = registerSchema.parse(req.body);
    const user = await User.create({ email: data.email.toLowerCase(), displayName: data.displayName, passwordHash: await bcrypt.hash(data.password, 12), role: 'owner' });
    res.status(201).json({ token: tokenFor(user), user: publicUser(user) });
  } catch (e) { next(e); }
});

app.use((err, _req, res, _next) => {
  if (err instanceof z.ZodError) return res.status(400).json({ error: 'VALIDATION_ERROR', details: err.issues.map(x => ({ path: x.path, message: x.message })) });
  if (err?.code === 11000) return res.status(409).json({ error: 'DUPLICATE' });
  if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error('[sahra-api]', err);
  res.status(500).json({ error: 'INTERNAL_ERROR' });
});

const port = Number(process.env.PORT || 3000);
await mongoose.connect(process.env.MONGODB_URI);
await initDataModels();
// Build the partial unique index before accepting traffic: concurrent bootstrap
// requests must never be able to create two owner accounts.
await User.init();
await initAgencyHostModels();
await initPayoutModels();
await initGiftAccountingModels();
await initGiftCatalogModels();
await initPackageModels();
await initLegacyLinkModels();
app.listen(port, '0.0.0.0', () => console.log(`Sahra API listening on ${port}`));

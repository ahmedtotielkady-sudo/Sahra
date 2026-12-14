import express from 'express';
import mongoose from 'mongoose';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { mountWalletRoutes } from './wallet.js';
import { mountDataRoutes, roomPermission } from './data.js';
import { mountLiveKitRoutes } from './livekit.js';
import { matchesBootstrapSecret } from './security.js';

const required = ['MONGODB_URI', 'JWT_SECRET', 'CLOUDFLARE_GATEWAY_SECRET'];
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
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['owner', 'admin', 'user'], default: 'user' },
  legacyUserId: { type: String, index: true, sparse: true },
  active: { type: Boolean, default: true }
}, { timestamps: true, strict: 'throw' });
userSchema.index({ role: 1 }, { unique: true, partialFilterExpression: { role: 'owner' } });
const User = mongoose.model('User', userSchema);

const registerSchema = z.object({ email: z.string().email().max(254), displayName: z.string().trim().min(2).max(60), password: z.string().min(10).max(128) });
const loginSchema = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(128) });
const tokenFor = user => jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '12h', issuer: 'sahra-api', audience: 'sahra-app' });
const publicUser = user => ({ id: user.id, email: user.email, displayName: user.displayName, role: user.role });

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

// Only the Cloudflare gateway may reach application routes. Keep health public
// so Railway can perform its own process health check.
app.use((req, res, next) => {
  if (matchesBootstrapSecret(req.get('x-sahra-gateway-secret'), process.env.CLOUDFLARE_GATEWAY_SECRET)) return next();
  return res.status(403).json({ error: 'GATEWAY_ONLY' });
});

mountWalletRoutes(app, { requireAuth });
mountDataRoutes(app, { requireAuth });
mountLiveKitRoutes(app, { requireAuth, roomPermission });

app.post('/api/auth/register', async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);
    const email = data.email.toLowerCase();
    if (await User.exists({ email })) return res.status(409).json({ error: 'EMAIL_IN_USE' });
    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await User.create({ email, displayName: data.displayName, passwordHash, role: 'user' });
    res.status(201).json({ token: tokenFor(user), user: publicUser(user) });
  } catch (e) { next(e); }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);
    const user = await User.findOne({ email: data.email.toLowerCase(), active: true }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(data.password, user.passwordHash))) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    res.json({ token: tokenFor(user), user: publicUser(user) });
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
// Build the partial unique index before accepting traffic: concurrent bootstrap
// requests must never be able to create two owner accounts.
await User.init();
app.listen(port, '0.0.0.0', () => console.log(`Sahra API listening on ${port}`));

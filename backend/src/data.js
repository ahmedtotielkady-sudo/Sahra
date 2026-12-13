import mongoose from 'mongoose';
import { z } from 'zod';

const COLLECTIONS = new Set(['gifts', 'messages', 'packages', 'profiles', 'requests', 'rooms', 'settings']);
const MAX_DOC_BYTES = 48 * 1024;
const forbiddenKeys = new Set(['__proto__', 'prototype', 'constructor', 'password', 'passwordHash', 'token', 'secret', 'balance', 'coins', 'walletBalance', 'role', 'isOwner', 'isAdmin']);

const recordSchema = new mongoose.Schema({
  collection: { type: String, required: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  docId: { type: String, required: true, maxlength: 160 },
  data: { type: mongoose.Schema.Types.Mixed, required: true },
  expiresAt: { type: Date, default: null }
}, { timestamps: true, versionKey: false, strict: 'throw' });
recordSchema.index({ collection: 1, ownerId: 1, docId: 1 }, { unique: true });
recordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true });
const Record = mongoose.models.SahraRecord || mongoose.model('SahraRecord', recordSchema);

const writeSchema = z.object({
  id: z.string().trim().min(1).max(160).optional(),
  data: z.record(z.string(), z.unknown()),
  expiresAt: z.string().datetime().optional()
}).strict();

export function validateData(data) {
  const json = JSON.stringify(data);
  if (!json || Buffer.byteLength(json, 'utf8') > MAX_DOC_BYTES) {
    const err = new Error('DOCUMENT_TOO_LARGE'); err.status = 413; throw err;
  }
  const inspect = value => {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (forbiddenKeys.has(key)) { const err = new Error('FORBIDDEN_FIELD'); err.status = 400; throw err; }
      inspect(child);
    }
  };
  inspect(data);
  return JSON.parse(json);
}

function collectionFrom(req, res) {
  const name = req.params.collection;
  if (!COLLECTIONS.has(name)) { res.status(404).json({ error: 'COLLECTION_NOT_FOUND' }); return null; }
  return name;
}

export function mountDataRoutes(app, { requireAuth }) {
  app.post('/api/data/:collection', requireAuth, async (req, res, next) => {
    try {
      const collection = collectionFrom(req, res); if (!collection) return;
      const parsed = writeSchema.parse(req.body);
      const data = validateData(parsed.data);
      const docId = parsed.id || new mongoose.Types.ObjectId().toString();
      const record = await Record.create({
        collection, ownerId: req.claims.sub, docId, data,
        expiresAt: parsed.expiresAt ? new Date(parsed.expiresAt) : null
      });
      res.status(201).json({ id: record.docId, data: record.data, createdAt: record.createdAt });
    } catch (e) { if (e?.code === 11000) return res.status(409).json({ error: 'ID_ALREADY_EXISTS' }); next(e); }
  });

  app.get('/api/data/:collection', requireAuth, async (req, res, next) => {
    try {
      const collection = collectionFrom(req, res); if (!collection) return;
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
      const filter = { collection, ownerId: req.claims.sub, ...(req.query.id ? { docId: String(req.query.id).slice(0,160) } : {}) };
      const rows = await Record.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
      res.json({ items: rows.map(row => ({ id: row.docId, data: row.data, createdAt: row.createdAt, updatedAt: row.updatedAt })) });
    } catch (e) { next(e); }
  });

  app.patch('/api/data/:collection/:id', requireAuth, async (req, res, next) => {
    try {
      const collection = collectionFrom(req, res); if (!collection) return;
      const body = z.object({ data: z.record(z.string(), z.unknown()) }).strict().parse(req.body);
      const patch = validateData(body.data);
      const record = await Record.findOne({ collection, ownerId: req.claims.sub, docId: req.params.id }).lean();
      if (!record) return res.status(404).json({ error: 'NOT_FOUND' });
      const merged = validateData({ ...record.data, ...patch });
      const updated = await Record.findOneAndUpdate(
        { _id: record._id, collection, ownerId: req.claims.sub },
        { $set: { data: merged } }, { new: true }
      ).lean();
      res.json({ id: updated.docId, data: updated.data, updatedAt: updated.updatedAt });
    } catch (e) { next(e); }
  });

  app.delete('/api/data/:collection/:id', requireAuth, async (req, res, next) => {
    try {
      const collection = collectionFrom(req, res); if (!collection) return;
      const result = await Record.deleteOne({ collection, ownerId: req.claims.sub, docId: req.params.id });
      if (!result.deletedCount) return res.status(404).json({ error: 'NOT_FOUND' });
      res.json({ deleted: true });
    } catch (e) { next(e); }
  });
}

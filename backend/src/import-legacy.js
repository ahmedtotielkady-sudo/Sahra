import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';

const ALLOWED = new Set(['gifts', 'messages', 'packages', 'profiles', 'requests', 'rooms', 'settings', 'wallet']);
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_ROWS_PER_COLLECTION = 100000;
const apply = process.argv.includes('--apply');
const sourceArg = process.argv.find((arg, i) => i > 1 && !arg.startsWith('--'));
const sourceDir = sourceArg ? path.resolve(sourceArg) : '';

if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
if (apply && process.env.SAHRA_IMPORT_MODE !== 'staging') {
  throw new Error('Refusing import: set SAHRA_IMPORT_MODE=staging before using --apply');
}
if (!sourceDir) throw new Error('Usage: node src/import-legacy.js <export-data-directory> [--apply]');

const legacySchema = new mongoose.Schema({
  collection: { type: String, required: true },
  legacyId: { type: String, required: true },
  createdAt: Date,
  updatedAt: Date,
  visibility: String,
  groupId: String,
  data: { type: mongoose.Schema.Types.Mixed, required: true },
  importedAt: { type: Date, default: Date.now }
}, { versionKey: false, strict: 'throw' });
legacySchema.index({ collection: 1, legacyId: 1 }, { unique: true });
const LegacyRecord = mongoose.models.LegacyRecord || mongoose.model('LegacyRecord', legacySchema);

function validateRow(row, collection, index) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error(`${collection}[${index}] must be an object`);
  if (typeof row.id !== 'string' || !row.id || row.id.length > 200) throw new Error(`${collection}[${index}] has an invalid id`);
  if (!row.data || typeof row.data !== 'object' || Array.isArray(row.data)) throw new Error(`${collection}[${index}] has invalid data`);
  if (row.data.password || row.data.passwordHash || row.data.token || row.data.secret) throw new Error(`${collection}[${index}] contains a credential-like field; manual review required`);
  return {
    collection,
    legacyId: row.id,
    createdAt: row.createdAt ? new Date(row.createdAt) : undefined,
    updatedAt: row.updatedAt ? new Date(row.updatedAt) : undefined,
    visibility: typeof row.visibility === 'string' ? row.visibility : undefined,
    groupId: typeof row.groupId === 'string' ? row.groupId : undefined,
    // Keep exported records as legacy snapshots. Never translate legacy wallet
    // rows into spendable balances or promote a profile role to owner here.
    data: row.data
  };
}

await mongoose.connect(process.env.MONGODB_URI);
try {
  await LegacyRecord.init();
  const files = (await fs.readdir(sourceDir)).filter(name => name.endsWith('.json')).sort();
  let total = 0;
  for (const filename of files) {
    const collection = path.basename(filename, '.json');
    if (!ALLOWED.has(collection)) continue;
    const fullPath = path.join(sourceDir, filename);
    const stat = await fs.stat(fullPath);
    if (stat.size > MAX_FILE_BYTES) throw new Error(`${filename} exceeds the 20 MiB safety limit`);
    const rows = JSON.parse(await fs.readFile(fullPath, 'utf8'));
    if (!Array.isArray(rows) || rows.length > MAX_ROWS_PER_COLLECTION) throw new Error(`${filename} must contain an array of at most ${MAX_ROWS_PER_COLLECTION} rows`);
    const docs = rows.map((row, index) => validateRow(row, collection, index));
    total += docs.length;
    console.log(`${apply ? 'IMPORT' : 'DRY-RUN'} ${collection}: ${docs.length} records`);
    if (apply && docs.length) {
      const ops = docs.map(doc => ({
        updateOne: {
          filter: { collection: doc.collection, legacyId: doc.legacyId },
          update: { $setOnInsert: doc },
          upsert: true
        }
      }));
      for (let offset = 0; offset < ops.length; offset += 500) {
        await LegacyRecord.bulkWrite(ops.slice(offset, offset + 500), { ordered: false });
      }
    }
  }
  console.log(`Total validated records: ${total}`);
  console.log(apply
    ? 'Import completed into LegacyRecord snapshots. No users, owner roles, or spendable wallet balances were created.'
    : 'Dry run only. Re-run with --apply and SAHRA_IMPORT_MODE=staging to write snapshots.');
} finally {
  await mongoose.disconnect();
}

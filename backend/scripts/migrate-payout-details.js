import 'dotenv/config';
import mongoose from 'mongoose';
import { encryptPayoutDetails, decryptPayoutDetails } from '../src/payouts.js';

const apply = process.argv.includes('--apply');
const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error('MONGODB_URI is not configured.');
  process.exit(1);
}
if (!process.env.PAYOUT_ENCRYPTION_KEY) {
  console.error('PAYOUT_ENCRYPTION_KEY is not configured.');
  process.exit(1);
}

const collectionName = 'sahrawithdrawals';
let scanned = 0;
let migrated = 0;
let skipped = 0;

try {
  await mongoose.connect(uri);
  const collection = mongoose.connection.collection(collectionName);
  const cursor = collection.find({
    payoutDetails: { $type: 'string', $not: /^enc:v1:/ }
  }).batchSize(100);

  for await (const record of cursor) {
    scanned += 1;
    const original = record.payoutDetails;
    const encrypted = encryptPayoutDetails(original);
    if (decryptPayoutDetails(encrypted) !== original) {
      throw new Error('Encryption verification failed; migration stopped.');
    }

    if (!apply) continue;

    // Compare-and-set prevents overwriting a record changed after it was read.
    const result = await collection.updateOne(
      { _id: record._id, payoutDetails: original },
      { $set: { payoutDetails: encrypted, updatedAt: new Date() } }
    );
    if (result.modifiedCount === 1) migrated += 1;
    else skipped += 1;
  }

  console.log(JSON.stringify({
    mode: apply ? 'apply' : 'dry-run',
    scanned,
    migrated,
    skipped,
    collection: collectionName
  }, null, 2));
  if (!apply) {
    console.log('Dry run only. Back up the database, stop concurrent payout writes, then rerun with --apply.');
  }
} catch (error) {
  console.error('Payout destination migration failed:', error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect().catch(() => {});
}

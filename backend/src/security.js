import { timingSafeEqual } from 'node:crypto';

// Compare only equal-length byte buffers; timingSafeEqual throws on length mismatch.
export function matchesBootstrapSecret(supplied, expected) {
  if (typeof supplied !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(supplied, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

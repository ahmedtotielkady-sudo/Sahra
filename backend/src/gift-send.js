import { z } from 'zod';

// Fail closed until the Sahra-owned gift catalog, room authorization, active
// owner split, and atomic wallet/ledger accounting are all implemented.
const giftSendSchema = z.object({
  roomId: z.string().trim().min(1).max(160),
  giftId: z.string().trim().min(1).max(160)
}).strict();

export function mountGiftSendRoutes(app, { requireAuth }) {
  app.post('/api/gifts/send', requireAuth, (req, res) => {
    giftSendSchema.parse(req.body);
    return res.status(503).json({ error: 'GIFT_SENDING_NOT_READY' });
  });
}

# Sahra shared room API (initial phase)

All routes require `Authorization: Bearer <JWT>`. Room IDs are the existing `rooms` record IDs.

## Authorization model
- The room record owner is the room owner.
- The owner can read the shared room and add/remove member user IDs.
- Only the owner and explicitly added members can read or post room messages.
- A member cannot manage membership or edit/delete the room through these routes.
- Unauthorized and unknown rooms both return `404 ROOM_NOT_FOUND` to avoid disclosing room existence.
- Message sender identity is taken from the verified token; clients cannot submit a sender ID.

## Routes
- `GET /api/rooms/:roomId/shared` — room data for owner/member.
- `POST /api/rooms/:roomId/members` with `{"userId":"<24-char Mongo user id>" }` — owner adds a member.
- `DELETE /api/rooms/:roomId/members/:userId` — owner removes a member.
- `GET /api/rooms/:roomId/messages?limit=50` — messages, oldest first within the returned page.
- `POST /api/rooms/:roomId/messages` with `{"text":"..." }` — member posts a message (1–2000 characters).

## Important rollout limits
This is an initial server-side authorization boundary, not a complete replacement for the legacy SDK. It does not yet provide realtime delivery, mic/seat state, host/moderator roles, bans/kicks, invitations, presence, message attachments, pagination cursors, or room lifecycle operations. Member IDs must refer to Sahra accounts; legacy IDs must be mapped before migration. Do not switch the production frontend to these endpoints until account mapping, integration tests, and staged migration are complete.

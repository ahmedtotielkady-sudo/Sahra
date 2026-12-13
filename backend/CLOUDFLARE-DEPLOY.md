# Sahra API on Cloudflare Workers

## Runtime

The Worker uses the existing Express API through Cloudflare's Node HTTP bridge. The backend uses Mongoose 9 because Cloudflare's current Workers MongoDB integration documents Mongoose 9+ support. This first setup opens MongoDB connections from the Worker runtime. Cloudflare recommends a Durable Object to persist and reuse MongoDB connections for sustained traffic, so this must be treated as a low-traffic migration target until connection reuse and load tests are completed.

## Cloudflare Worker secrets

Add these in Cloudflare Dashboard > Workers & Pages > sahra-api > Settings > Variables and Secrets. Mark all secret values as secrets:

- MONGODB_URI — MongoDB Atlas connection string for SahraDB.
- JWT_SECRET — random secret, at least 32 characters.
- OWNER_BOOTSTRAP_SECRET — separate random secret used only for one-time owner creation.
- LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET — only if LiveKit is configured.
- CORS_ORIGINS — comma-separated trusted frontend origins, once the frontend domain is known.

Do not commit secret values to GitHub.

## GitHub Actions deployment

Add repository Actions secrets named CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID. The API token must be allowed to edit Workers scripts for this account.

Then run the workflow named Deploy Sahra API to Cloudflare Workers manually. It deploys the API on the workers.dev subdomain.

## Verification required before switching the app

1. GET /api/health returns { ok: true, service: sahra-api }.
2. Registration, login, and /api/auth/me pass against SahraDB.
3. Wallet and room endpoints pass tests.
4. Set the final Worker URL in the frontend API configuration only after the above checks pass.
5. Keep the existing backend configuration until the Cloudflare Worker is verified.

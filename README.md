# The Snack Tab

A small Home Screen app for an office drinks fridge: tap a product to record a sale, keep tabs for people who pay later or pay ahead, and track the kitty (with cash-outs).

- Works offline once installed. Each phone keeps its copy encrypted (AES-GCM, key derived with PBKDF2 from mobile number + passcode).
- **Phone-only** (default): nothing leaves the phone.
- **Shared tracker** (Settings → Share with other people, needs the owner code): records sync through a small API on Vercel (`server/`) backed by Neon Postgres in Sydney. The owner adds people by mobile number with an optional end date and gives them a one-time invite code; the server enforces the end date. Sync is per record, last change wins; changes made offline are sent when back online.

Install on iPhone: open the site in Safari → Share → **Add to Home Screen**.

API: `server/api/rpc.js` (deploy from `server/` with `vercel deploy --prod`; schema in `server/schema.sql`).

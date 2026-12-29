# Caldor ERP — Deployment & Migration Guide (Vercel + PostgreSQL)

## 1. Prerequisites
- **PostgreSQL Database**: Neon, Supabase, or managed PostgreSQL 16+
- **Clerk Account**: Production/Staging application at [clerk.com](https://clerk.com)
- **Vercel Account**: Connected to your Git repository
- **Element14 Partner API Key**: Register at [partner.element14.com](https://partner.element14.com/)

## 2. Database Migration
1. Set `DATABASE_URL` and `DIRECT_URL` in your environment.
2. Apply Prisma migrations:
   ```bash
   npx prisma migrate deploy
   ```
3. Generate Prisma Client:
   ```bash
   npx prisma generate
   ```
4. (Development/Staging only) Seed demonstration data:
   ```bash
   npm run db:seed
   ```

## 3. Vercel Deployment
1. Import the repository into Vercel.
2. Configure all environment variables from `.env.example` in **Project Settings → Environment Variables**.
   - Ensure `DEV_AUTH_BYPASS` is **unset** or `"false"` in production.
   - Set `CRON_SECRET` to a secure 32+ character random string.
3. Deploy! Vercel automatically provisions the Cron Job defined in `vercel.json`:
   - `GET /api/cron/stock-monitor` runs every 6 hours (`0 */6 * * *`) to monitor reorder levels and generate deduplicated low-stock alerts.
4. Configure Clerk Webhook pointing to `https://your-domain.vercel.app/api/webhooks/clerk` for `user.created`, `user.updated`, and `user.deleted`.

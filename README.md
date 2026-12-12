# Classbook

Online assignment submission system for **MVJ College of Engineering**, designed to run locally with PostgreSQL, local disk storage, and SMTP email.

## Local setup

1. Install **Node.js (LTS)** and **Docker Desktop**.
2. Start PostgreSQL and Mailpit:
   ```bash
   docker compose up -d
   ```
3. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   Update `AUTH_SECRET` and `CRON_SECRET` in `.env` with random values.
4. Run database migrations:
   ```bash
   npx prisma migrate dev
   ```
5. Seed sample accounts, courses, and assignments:
   ```bash
   npx prisma db seed
   ```
   Seeded login credentials (password for all accounts is `Password123!`):
   - Admin: `admin@mvjce.edu.in`
   - Faculty: `arvind.kulkarni@mvjce.edu.in`, `meera.deshmukh@mvjce.edu.in`
   - Students: `student01@mvjce.edu.in` .. `student20@mvjce.edu.in`
6. Start the development server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Viewing emails (Mailpit)

All outgoing emails in development go to the local Mailpit container defined in `docker-compose.yml` (`SMTP_HOST=localhost`, `SMTP_PORT=1025`).

Open the Mailpit inbox viewer in your browser at:

- [http://localhost:8025](http://localhost:8025)

To switch to a real SMTP server later (such as Gmail with an app password), update `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` in `.env`.

## Running for real use (LAN)

Build the production bundle and start the server bound to `0.0.0.0` so students and faculty on the same Wi-Fi / LAN can connect:

```bash
npm run build
npm run start:lan
```

The terminal will print the local URL and your machine's LAN IP address (for example `http://192.168.1.24:3000`).

## Scheduled reminders

When `ENABLE_REMINDERS="true"` in `.env`, the Next.js server registers a 15-minute background interval via `src/instrumentation.ts`. You can also trigger reminders manually:

```bash
curl -X POST http://localhost:3000/api/cron/reminders -H "x-cron-secret: your-cron-secret"
```

## Backups

Run a backup of the PostgreSQL database and uploaded files (`./storage/uploads`) to `./backups/`:

```bash
npm run backup
```

This creates timestamped files:
- `./backups/db-YYYYMMDD-HHmmss.sql`
- `./backups/uploads-YYYYMMDD-HHmmss.zip`

## Restoring from a backup

1. Ensure the database container is running (`docker compose up -d`).
2. Restore the PostgreSQL dump (replace the filename with your backup file):
   ```bash
   docker compose exec -T postgres psql -U postgres -d classbook < backups/db-YYYYMMDD-HHmmss.sql
   ```
3. Restore uploaded files into `./storage/uploads`:
   ```bash
   unzip -o backups/uploads-YYYYMMDD-HHmmss.zip -d .
   ```


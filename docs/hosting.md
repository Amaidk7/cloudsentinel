# Hosting (optional)

**The recommended "deployment" for a portfolio is the local demo plus screenshots and a short video.**
It costs nothing, always works, and cannot leak anything.

## Why public hosting is not "free"

CloudSentinel needs a web app, PostgreSQL, Redis **and a long-running Python worker**. Free plans of hosting
providers change and usually do not include an always-on worker. This repository guarantees a zero-cost *local*
build and test path, not unlimited free public hosting. Check each provider's **current** pricing and terms
before relying on them, and never enter a payment method just to follow this project.

## Option A: README, screenshots and a video (recommended)

1. `npm run screenshots` and commit `docs/screenshots/`.
2. Record the [demo script](demo/demo-script.md) and put the link in the README.
3. Pin the repository on your GitHub profile.

## Option B: public UI only (read-only look)

You could host the Next.js app on a free tier and use a free hosted PostgreSQL. Limits to expect:

- A free frontend plan is usually for personal, non-commercial use and has usage limits.
- **The worker would not run**, so scans stay "Waiting for worker". Visitors could browse data you prepared, nothing more.
- Redis is only needed for scans, so scanning stays disabled.

### Checklist before anything is public

- [ ] **Do not run `npm run db:seed`** on the public database. It creates users with a publicly known password.
- [ ] Set a strong random `AUTH_SECRET` (32+ characters). In production the app refuses to start without it.
- [ ] Put `DATABASE_URL` and `AUTH_SECRET` in the provider's secret settings, never in the repository.
- [ ] Run `npx prisma migrate deploy` (not `migrate dev`), then `npx prisma generate`.
- [ ] Apply `prisma/sql/audit_append_only.sql` (it is part of the Stage 8 migration if you followed the README).
- [ ] Decide how people get accounts: signup is open by default. Consider disabling it or limiting it.
- [ ] Remember the in-memory rate limiter only protects a single server process.
- [ ] Do not connect real cloud accounts. There is no real adapter, and there should not be one without a security review.

## Option C: everything public

Needs a host that runs a persistent worker and Redis (for example a small virtual machine). That is a paid or
quota-limited service. Not recommended for this project.

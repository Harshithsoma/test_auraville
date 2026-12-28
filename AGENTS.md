# Auraville

Read [project context](docs/PROJECT_CONTEXT.md), [development history](docs/DEVELOPMENT_HISTORY.md), and [current baseline](docs/CURRENT_BASELINE.md) before changing the application. Check the branch, working tree, and database target first.

Use the [development roadmap](docs/DEVELOPMENT_ROADMAP.md) for phase scope and status, the [engineering standards](docs/ENGINEERING_STANDARDS.md) for implementation and verification, and [production readiness](docs/PRODUCTION_READINESS.md) for release gates. Start only the requested phase and keep local, deployed, and production verification distinct.

- ProductVariant controls active status, stock, and purchasability. The backend calculates prices, discounts, shipping, and checkout totals.
- Keep guest cart persistence, idempotent account merge, request identity guards, and display-only buffered pricing.
- Preserve refresh rotation, cookie and CSRF handling, backend authorization, order ownership, and fixed authenticated checkout email.
- Payment confirmation must preserve terminal states and consume inventory and coupon usage at most once. Use isolated data and test-only provider configuration for payment work.
- One user has one current rating per product. Rating aggregation spans variants and remains independent of written-text moderation and testimonials.
- Use additive migrations and preserve historical migrations. Confirm the database target before any command that connects to it. Keep credentials and customer data out of code, reports, and command output.
- Use the saved regression suites and distinguish source review, isolated runtime evidence, and deployed verification.

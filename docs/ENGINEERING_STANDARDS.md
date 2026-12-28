# Auraville engineering standards

These requirements apply to feature, maintenance and release work at every stage. Track phase-specific scope in the [roadmap](DEVELOPMENT_ROADMAP.md) and release evidence in [production readiness](PRODUCTION_READINESS.md). Record deviations, owners, reasons, mitigation and expiry where exceptions are allowed.

## Quality targets

| Area | Target and verification |
|---|---|
| Web performance | LCP at or below 2.5 s, INP at or below 200 ms, CLS at or below 0.1. Assess real-user 75th percentile when sufficient data exists, with mobile and desktop segmented where meaningful. Report coverage and time window. Label lab proxies separately and use them to investigate low-traffic routes. |
| Accessibility | WCAG 2.2 AA for applicable interactions and content. Combine automated checks with keyboard, screen-reader, contrast, zoom/reflow, touch and focus verification. |
| Security | Applicable OWASP ASVS Level 2 requirements, with applicability and evidence recorded. Use OWASP Top 10 and API Security Top 10 to inform threat modelling and coverage. |
| Release quality | Zero unresolved critical release-blocking defects. The explicit high-severity and other mandatory gates in the readiness register must be resolved and verified before a controlled release. |

These are acceptance targets. Current compliance and production results require measured evidence. Review current official standards and specialist evidence during the relevant phase.

## Architecture and compatibility

- Preserve repository ownership boundaries. The frontend renders the UI and manages transient state. Pricing, eligibility, auth, order state and inventory authority belong to backend services.
- Keep variant-level purchasability, the server-priced cart, idempotent guest merge, database-backed order/role authorization, fixed authenticated checkout identity, signed payment verification and product-level canonical rating semantics.
- Reuse domain services, validators, UI primitives and shared DTOs. Keep dependencies and client bundles lean. Document the justification, maintenance and security cost of a new dependency.
- Design asynchronous operations for stale responses, cancellation, retries, concurrency, user/account context changes and duplicate/out-of-order delivery. Verify transaction boundaries and observable failure states. Use optimistic state only when reconciliation and rollback are defined.
- Review API compatibility, rolling deploy compatibility and legacy data. Use additive schema changes where practical. Keep applied migrations immutable and rehearse backfills, validation, locks and recovery on representative isolated data. Document intentional contract changes and rollout order.

## Security, privacy and environment separation

- Review trust boundaries and abuse cases as features are designed. Enforce identity, ownership and least privilege server-side. Validate at boundaries, bind SQL parameters, use safe output serialization and apply appropriate rate limits and replay guards.
- Preserve token rotation and cookie/CSRF policy, signature checks and payment/order/inventory/coupon invariants. Keep secrets scoped to environment and service. Treat all external events and client input as untrusted until verified. Minimize gateway metadata returned by APIs.
- Collect and retain the minimum customer data needed for stated purposes. Document retention, deletion/export obligations and access. Keep credentials, tokens, customer PII and raw payment data out of logs, traces, fixtures and evidence. Use privacy-safe telemetry and synthetic or anonymized data.
- Verify database host, database name and access before running database commands. Both local backend dotenv files have pointed to remote Neon. Explicitly select isolated targets and test-only integration configuration. Keep staging, production, test, CI and developer credentials separate.
- Use defensive checks and authorized, bounded assessment procedures. Track dependencies, secret scanning, browser security headers, monitoring and incident response. Any independent assessment requires agreed scope and controlled test environments.

## UI, accessibility and performance

- Follow the approved brand system. Review representative task flows and prototypes before large visual changes. Keep palette/font proposals provisional until approved. Preserve shared components and consistent navigation, semantics, states and typography.
- Check meaningful loading, empty, error, retry and success states. Use accessible names, semantic controls, visible focus, usable touch targets, reduced-motion support, proper announcements and layouts that reflow. Test supported desktop, tablet and mobile widths.
- Measure user-visible speed and correctness together. Record route, device, network, caches, sample count, environment and revision. Evaluate bundles, images/fonts, hydration, request counts, API latency, queries and third parties.
- Keep rendering resilient under slow networks. Use image dimensions and appropriate loading priorities, reduce unnecessary client work and duplicate fetches, and define freshness/invalidation before introducing caches. Document performance budgets and justify regressions with tradeoffs and approval.

## Discovery and compliance

- Design discoverable server-rendered content, canonical URL and metadata consistency, sitemap and crawler rules, scoped redirects, accessible media and internal linking into affected changes.
- Use structured data only where applicable and consistent with visible, authoritative price, variant, stock and rating data. Publish factual FAQs and clear brand/product entities for AEO and GEO. Cite credible sources and use reviewed AI crawler policies. Treat experimental discovery tactics as optional and measurable.
- Verify current obligations, product declarations and claim evidence before changes to disclosures, packaging, customer data and communications. Keep legal interpretation and certification with qualified owners. Record reviewed sources, dates, decisions and content approval.

## Workflow and evidence

1. Inspect the baseline and existing changes. Define scope, expected invariant, risk, environment and evidence to collect.
2. Gather measurements and current standards as needed. Reproduce findings, prioritize by effect, and identify dependencies.
3. Propose targeted options and obtain approval where the phase, business rules, design, test authorization or production state requires it. Verify and close requirements already met by existing code.
4. Implement the smallest coherent change. Preserve uncommitted work, historical migrations and baseline verification. Integrate cross-cutting requirements in the relevant phase.
5. Run applicable lint, typecheck, builds and regression tests. Cover positive/negative paths, legacy data, race conditions, error states and downstream effects. Use isolated, repeatable tests and manual evidence for browser/provider flows.
6. Record revision, commands, results, limitations and evidence. Update phase and release gate status in the roadmap and readiness records. Distinguish local simulations, isolated runtime, deployed evidence and production verification.

Recurring validation should be automated in CI with clear owners and failure action. Keep targeted test procedures available to future maintainers. Prioritize critical exposures and release-blocking dependencies when new evidence changes the plan.

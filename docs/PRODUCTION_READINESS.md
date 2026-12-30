# Auraville production readiness

**Release decision: Blocked.** Phase 11A and Phase 11B have local verification. [Batch 3 evidence](PERFORMANCE_BATCH_3_EVIDENCE.md) does not establish hosted performance, private-cache behavior, or release readiness. The deployed revision, production migration state and hosted Razorpay E2E remain unverified. [Batch 4 evidence](PERFORMANCE_BATCH_4_EVIDENCE.md) adds bounded public timing and commercial-hosting assessment, not release or provider parity approval. Historical public health/readiness confirms reachability and a database connection at the time checked.

Use the [roadmap](DEVELOPMENT_ROADMAP.md) for delivery order, [engineering standards](ENGINEERING_STANDARDS.md) for acceptance targets, and [baseline](CURRENT_BASELINE.md#defects-and-debt) for the full defect/debt register. The register below distinguishes local remediation from open or hosted release gates.

The [consolidated report](PERFORMANCE_CONSOLIDATED_REPORT.md) records partial local verification, not candidate promotion. Preserve P-01 through P-03, hosted parity and the recovery/security gates.

## Known release blockers

| ID / severity / owner phase | Evidence and impact | Required closure |
|---|---|---|
| **P-01 · HIGH · 13A** | Locally corrected and verified. Historical signed synthetic failures demoted paid fulfillment and refunded/cancelled orders; the correction and persisted regression evidence are in [Phase 13A evidence](PHASE_13A_PAYMENT_FAILURE_PROTECTION.md). | Verify the intended release candidate in authorized hosted Test Mode; not production verified. |
| **P-02 · HIGH · 13B** | Reproduced HTTP 409 after webhook-first confirmation; locally corrected and verified for both event orders, concurrent retries, interrupted UI and scoped cart effects. [Phase 13B evidence](PHASE_13B_PAYMENT_RECONCILIATION.md). | Verify hosted Test Mode, mixed-version/in-flight guest checkout handling and release-candidate compatibility. Blocks payment release until qualified. |
| **P-03 · HIGH · 13C** | Reproduced unpaid fulfillment, rating and token generation; locally corrected with payment-backed fulfillment and verified delivery rules. [Phase 13C evidence](PHASE_13C_FULFILLMENT_INTEGRITY.md). | Hosted candidate verification; authorized read-only historical assessment and approved operational handling for exceptions. |

Phase 14A locally verifies scoped refresh and account/cart/coupon corrections. The original hosted intermittent logout, older guest-token rollout, broader multi-tab and hosted checkout testing remain open. [Phase 14A evidence](PHASE_14A_AUTH_SESSION_CART_INTEGRITY.md). Phase 14B locally addressed structured-data safety, loaded-page price filtering, stale Search error fallback, onboarding and tooling. Cross-instance stale windows were reproduced locally; hosted/security qualification remains open. [Phase 14B evidence](PHASE_14B_CATALOG_INTEGRITY.md). Later phases track security, operational, UX and regulatory evidence. Keep findings open until remediation or an approved eligible risk disposition is documented. Track blockers by ID in release decisions and retain the underlying evidence.

[Phase 14 consolidated verification and handoff](PHASE_14_AUTH_AND_CONSISTENCY_CONSOLIDATED_REPORT.md) confirms the local regression record only. All-surface product projections and deployed private cache behavior are not qualified. Phase 15A can begin only after explicit approval of its source/config review scope; no release authorization is implied.

Phase 15A source/configuration assessment is complete; it does not verify live deployments or authorize release. Confirm candidate identity, effective hosting and provider controls in 15B, then close blocking risks or document eligible dispositions with Phase 15C–15E/19 evidence. Detailed evidence is kept outside the repository. No production readiness gate was closed by this assessment.

Phase 15B source/configuration and public metadata assessment is partially verified. Deployed revisions, provider settings, environment isolation, and commercial eligibility still require owner evidence. No production release gate closed, and remediation has not begun.

Phase 15C-0 verified local isolation guardrails only. Deployed environment isolation and production migration qualification remain open. No release gate closed.

Phase 15C Batch 1 local results do not establish hosted session compatibility, privileged-access acceptance or release readiness. Existing blockers and owner approval gates remain open.

Phase 15C Batch 2 locally verifies priority dependency updates only. The remaining dependency, supported-runtime, deployed artifact and provider verification gates are open. No production release authorization or gate closure.

Phase 15C Batch 3 confirms isolated payment recovery only. Hosted Test Mode, operational recovery ownership, retention and rollout gates remain open. No production release authorization or gate closure.

Phase 15C Batch 4 verifies scoped input and media protections locally. Hosted ingress, provider isolation, compatibility and release gates remain open. No production release authorization or gate closure.

Phase 15C Batch 5 confirms scoped local browser and sensitive-data controls. Hosted compatibility, security policy and remaining release gates are open. Scoped local Phase 15D passed and was accepted; remaining assessment coverage is tracked in the deferred-work register. [Phase 15E automation](PHASE_15E_SECURITY_AUTOMATION_REPORT.md) passed local validation, including a cache-free Linux ARM64 build and clean secret scans. Backend High advisory failures remain enforced; hosted CI, signed provenance and repository protection are pending separate approval. See the [Phase 15 handoff](PHASE_15_SECURITY_HANDOFF.md).

Security qualification step 1 verifies the local Node 24 and backend validation candidate only. Hosted runtime parity, artifact provenance, and the outstanding security and operational gates remain open. This is not release approval.

## Candidate gates

| Gate | Status and evidence required |
|---|---|
| Hosting eligibility and availability | Open. Confirm the effective Vercel plan and commercial eligibility under its terms. Select production-suitable API compute and document database recovery objectives before release. Batch 4 did not approve a purchase, region, or deployment. |
| Candidate identity and environments | Open. Record frontend/backend SHAs, change list, deployed build/environment identity, service owners and explicit approvals. Verify production credentials and provider mode using redacted evidence. |
| Payment, fulfillment and hosted sessions | Blocked. Qualify locally corrected P-01 through P-03 on the intended candidate, assess historical data and guest-token cutover compatibility. Verify hosted Razorpay Test Mode with authentic provider delivery, success/cancellation/failure as supported, signature verification, replay/retry, customer/admin consistency, session stability and exactly-once inventory/coupons. Require authorized dedicated test data and sanitized logs. The local credential 401 and placeholder webhook value are historical local findings. Hosted credentials have a separate status. |
| Migrations, backups and rollback | Open. Historical isolated rehearsal used representative legacy rows and ended at 18 migrations with no schema difference. Record target production migration history and drift, confirm compatibility and rollout ordering, rehearse production-sized timing/locks, and verify a restore plus actual rollback procedures. [Phase 10C evidence](../qa-results/phase10c-20260920/REPORT.md) |
| Regression, capacity and UX | Open. Existing state/browser and backend fixture checks establish local coverage. Run release-candidate end-to-end regression and approved load/concurrency tests, compare measured performance budgets, qualify physical devices, verify WCAG 2.2 AA, and obtain customer/admin acceptance. [Phase 10B evidence](../qa-results/phase10b-20260920/AUDIT.md) |
| Security and privacy | Open. Close critical and blocking findings, review applicable ASVS Level 2 controls, verify infrastructure and privacy boundaries, validate CI security checks, and record independent assessment decision and evidence where required. |
| Compliance and business operations | Open. Obtain reviewed applicability, required disclosures and product claim evidence, data/retention decisions, verified cancellation/returns/refund and support workflows, traceability and communications sign-off. |
| Search and content correctness | Open. Verify public render/canonical/redirect/crawl behavior and authoritative product/feed data, then record owners and monitoring. Experimental features and speculative visibility gains are outside launch acceptance. |
| Observability and response | Open. Confirm alerts, dashboards and privacy-safe logs, owner/on-call contacts, incident severity and escalation, vendor-outage handling and recovery runbooks. Exercise representative failure and escalation paths in staging. |

For each gate record evidence links, advisory or QA owner, candidate revision, verification date, result, outstanding risk and approval. Use **Passed**, **Open**, **Blocked**, or **Not applicable** with justification. Missing evidence keeps a mandatory gate open. The [roadmap status vocabulary](DEVELOPMENT_ROADMAP.md#phase-records) describes phase progress.

## Controlled release procedure

### Prepare in Phase 20A

1. Name the decision owner, database operator, deploy operator, QA reviewer and watch-window lead. Identify the candidate SHAs, apps, database target, required variables by name and approved window.
2. Verify backup age, a successful isolated restore, retention and recovery expectations. Snapshot counts and integrity indicators with privacy-safe evidence. Check schema and migration history and rehearse exact forward/rollback steps on representative data.
3. Specify compatible sequencing. For additive schema required by the candidate, verify the old API tolerates the expanded schema, apply only approved migrations at the planned step, then verify schema before deploying the dependent backend and frontend. Incompatible changes need a separate expand/contract or controlled cutover plan.
4. Define smoke scope, measurable abort/rollback thresholds, post-release watch duration and incident communications. Plan application revert separately from data/schema recovery. Leave compatible additive schema in place for application rollback where safe. Do not assume old code can run after a backfill or that a down migration restores data.
5. Review all gates and record go/no-go approval. Keep release blocked until hosted verification of P-01 through P-03, historical payment reconciliation, and all other mandatory gates are complete.

### Execute in Phase 20B after approval

Confirm the target and authorization before each production step. Record backup verification, migration result, deployed versions, timings, smoke-test outcomes, deviations and owner decisions. Check API health/readiness, catalog and safe customer/admin journeys under the approved scope. Pause or roll back when the agreed thresholds are breached.

### Verify in Phase 20C

Compare request latency, frontend errors, auth failures, checkout and webhook outcomes and order/payment/inventory/coupon signals with the pre-release baseline. Check SEO metadata and crawl/feed errors. Use approved, privacy-safe verification and named on-call ownership through the watch window. Mark the candidate production verified only after recorded acceptance, and link the release and operational runbooks.

# Hosted qualification for five operator games

This runbook covers the fixed `QUALIFICATION_PLAN=operator_integration` plan in
[cloud-runner.mjs](cloud-runner.mjs). It exercises the real hosted Core, the
operator reference wallet, and five native game servers in an isolated
**sandbox**. It uses protected operator sessions, native server outcomes, actual
wallet callbacks, persistent journals, and actual service restarts.

The reference wallet owns the test balances and transaction receipts. Core and
the game servers cannot replace that wallet with browser balances. All funds
are synthetic, production remains disabled, and usage fees are draft
calculations with `commercial_invoice_eligible:false`.

A passing run is internal integration evidence. It does not certify WeTube's
external wallet, real-money operation, game mathematics or RNG, browser
performance, capacity, or production readiness. The existing preproduction load,
soak, wallet-conformance, and volume-recovery plans retain their separate scopes;
see [README.md](README.md).

## 1. Fixed workload and isolation

The plan calls [runOperatorIntegration](operator-integration.mjs) with two player
identities, two sessions per game, and two baseline rounds per session. The same
player identity must remain stable across all five games; the two players must
remain distinct.

| Work | Required result |
| --- | --- |
| Native games | `uno-luck`, `mahjong-wild`, `skygate-5000`, `legend-ball-x1000`, `gachamon` |
| Protected sessions | 10 accepted sessions, two per game |
| Baseline rounds | 20 completed rounds with identical duplicate results |
| Wallet faults | One `after_disconnect` debit and one credit fault for each game |
| Total completed rounds | 30, exactly six per game |
| Service restarts | Core, wallet, and all five native servers |
| Run-scoped financial effects | 60 Core ledger entries and 60 matching wallet transactions |
| Cleanup | All 10 sessions revoked; armed faults cleared; no unresolved launch |

Only the dedicated `op_qualification_...` operator may be used. Do not run
another qualification or unrelated traffic against that operator until usage
comparison, paginated reconciliation, and cleanup finish. Whole-wallet account
and ledger counts can include earlier runs or separate UI checks; acceptance
uses the current run's players, sessions, rounds, and receipts.

There is no deterministic expected payout total: native RNG and game mathematics
are unchanged. Compare each actual outcome and exact minor-unit amount across
the native response, Core, and wallet. Do not inject an outcome or change a seed
to make a run pass.

## 2. Pin all seven target sources and identities

The runner's source commit is separate from the seven target service commits.
Deploy the reviewed runner commit and let `RAILWAY_GIT_COMMIT_SHA` identify it;
a full `SOURCE_COMMIT` is the fallback outside Railway. Do not label an
unpublished working tree as the deployed runner.

The published Beta02 target source set is:

| Canonical map key | Source repository | Full source commit |
| --- | --- | --- |
| `core` | `9dbit/XDPLAY` | `9a962b28fe4983c9c2858b850372285abdeca7a7` |
| `wallet` | `9dbit/XDPLAY` | `9a962b28fe4983c9c2858b850372285abdeca7a7` |
| `uno-luck` | `9dbit/uno-luck` | `61a49abcf0a6994e27df796e1b3ee57423dd37c6` |
| `mahjong-wild` | `9dbit/Mahjong-legend` | `776d35cc5f3006fe2ab91d41ed2192dc3bd64782` |
| `skygate-5000` | `9dbit/Skygate` | `c934b4841f7c75175be98449ccb45cb4a150c7c6` |
| `legend-ball-x1000` | `9dbit/Legend-Ball-X1000` | `46b5819a3f7d6e047005caad638437c048b218b3` |
| `gachamon` | `9dbit/gachamon` | `ca24b8e1dd292c267151dc5d4305225e0ec7e27b` |

These are source pins for a reviewed candidate, not a statement that a new run
has passed. Confirm every pin against the actual deployment and public
`/health` before configuring the run. A later candidate needs reviewed source
pins and a new run ID; do not change the expected map merely to silence a
mismatch.

For this plan, both maps below are mandatory and use **all seven canonical
keys** from the table:

- `QUALIFICATION_EXPECTED_SOURCES_JSON`: each value is the exact 40-character
  source SHA.
- `QUALIFICATION_EXPECTED_DEPLOYMENTS_JSON`: each value is the immutable
  `deployment_id` from that service's health `deployment_identity` or
  `identity` object.

The identity values belong in protected deployment configuration and evidence,
not this public document. They are application deployment identities and need
not equal Railway service or deployment UUIDs. Keep the mapping to the actual
platform service separately so that each restart reaches the intended target.

All seven health identities must say `sandbox`. Core's identity must equal
`core_audience`; wallet and native identities must bind to that same Core
audience. Each native identity must identify its exact game. Health must expose
the full source SHA and a nonempty `process_boot_id`, and must not enable
production. Core qualification must be ready before gameplay begins. Source
and identity checks apply before the run, around restarts, and at completion.

## 3. Configure the dedicated runner

Set these values directly on the dedicated Railway runner service:

| Service setting | Value |
| --- | --- |
| Root directory / build context | `/` (repository root) |
| Dockerfile path | [`qualification/Dockerfile`](Dockerfile) |
| Start command | `node qualification/cloud-runner.mjs` |
| Healthcheck path | `/health` |
| Healthcheck timeout | 120 seconds |
| Restart policy | `NEVER` |
| Region | `sfo` |
| Replicas | 1 |
| CPU limit | 0.5 vCPU |
| Memory limit | 0.5 GB |

The image uses Node 24 and listens on `PORT` (default 8080). The fixed plan must
not be automatically replayed after an interrupted process. Keep the reviewed
source pin unchanged for the active run, including when documentation is
published in a later commit.

Attach a dedicated persistent volume mounted at `/data`. The runner validates that
its data directory is inside the mounted volume and binds the volume to its
runner identity and Core audience.

Configure the existing authorized environment through protected platform
settings. The runner does not accept configuration or jobs through HTTP.

| Variable | Value or source |
| --- | --- |
| `QUALIFICATION_PLAN` | `operator_integration` |
| `QUALIFICATION_CONFIG_JSON` | An internal Railway variable reference to the existing Core service's `CORE_QUALIFICATION_CONFIG_JSON` |
| `QUALIFICATION_CORE_URL` | Reviewed public HTTPS origin of the sandbox Core |
| `QUALIFICATION_ENGINE_ORIGINS_JSON` | JSON map of the five exact game IDs to their reviewed public HTTPS origins |
| `QUALIFICATION_EXPECTED_SOURCES_JSON` | Complete seven-key source map from section 2 |
| `QUALIFICATION_EXPECTED_DEPLOYMENTS_JSON` | Complete seven-key immutable health identity map |
| `RUNNER_READ_TOKEN` | A dedicated CSPRNG-generated 64-character report-reader token, or an explicitly authorized existing protected reference; must be distinct from all three bootstrap credentials |
| `QUALIFICATION_RUNNER_ID` | Stable runner deployment identity; Railway service ID is the fallback |
| `RUNNER_DATA_DIR` | `/data` |
| `RAILWAY_VOLUME_MOUNT_PATH` | Railway-provided mount path; must cover the runner data directory |
| `RAILWAY_GIT_COMMIT_SHA` | Platform-provided full reviewed runner SHA |
| `QUALIFICATION_RUN_ID` | Initially unset; set a unique ID only when ready to start |
| `QUALIFICATION_NATIVE_TRANSPORT` | Optional existing transport choice: `shared_fetch` or `per_user_https`; preserve it for the whole run |
| `PORT` | 8080, matching the domain target port |

Use the platform's internal service-variable reference syntax for the existing
qualification JSON. Resolve the actual authorized Core service name inside the
environment. Keep the operator API secret, wallet secret, and wallet admin token
unchanged; do not extract their values, paste the complete JSON into a public
issue or command transcript, or rotate the operator as part of this run.

Provision the separate report-reader token with a cryptographically secure
random generator when this dedicated reader has no existing token. Use 64
characters for this deployment and store any local copy with mode 0600 outside
Git, alongside its protected platform setting. An explicitly authorized existing
protected reference is also acceptable. The sandbox plan requires each of the
three bootstrap credentials and the reader token to be 40–256 characters, with
all four values distinct. A new reader token does not replace or rotate any
operator, wallet, or admin credential.

The origin overlays are nonsecret routing inputs. They preserve the protected
configuration's `environment:"sandbox"`, operator identity and protocol version
2, `core_audience`, wallet origin, currency, scale, API secret, wallet secret,
and wallet admin token. They are not a way to change financial identity. The
five engine origins and Core origin must be HTTPS origins without credentials,
query strings, fragments, or non-root paths. The plan sets `return_url` to the
normalized Core origin; this sandbox return path does not verify WeTube's final
navigation integration. Local transport is disabled for this hosted plan.

The general [config.example.json](config.example.json) describes older
preproduction plans; do not substitute it for the existing sandbox
qualification configuration or relabel this plan as preproduction.

## 4. Start once and observe through read-only endpoints

1. Deploy the reviewed runner with `QUALIFICATION_RUN_ID` unset. Confirm its
   actual source SHA, identity, mounted volume, and `/health.status:"IDLE"`.
   No test traffic should have started.
2. Check that all seven authorized target services are healthy at the expected
   sources and identities, and that no other run uses the qualification
   operator. Have the platform operator available for the seven restart requests.
3. Review the configured fixed plan and pins, then set a fresh
   `QUALIFICATION_RUN_ID` through protected deployment configuration and deploy
   that runner configuration. Setting the run ID starts the fixed plan; there is
   no HTTP start endpoint.
4. Follow `GET /health` for sanitized progress and restart requests. Fetch the
   protected reports while the run progresses and after it finishes.

The HTTP surface is:

| Request | Access and meaning |
| --- | --- |
| `GET /health` | Public sanitized runner identity, source, status, progress, and `waiting_restart` |
| `GET /reports` | Bearer-protected plan state and available report filenames |
| `GET /reports/<RUN_ID>-plan.json` | Bearer-protected plan, pins, per-step status, and completion metadata |
| `GET /reports/<RUN_ID>-operator-integration.json` | Bearer-protected functional evidence for this plan |
| Any non-GET request | Rejected with 405; it cannot trigger work or acknowledge a restart |

Send `Authorization: Bearer <RUNNER_READ_TOKEN>` as an HTTP header when reading
reports. Do not put the token in a URL. Protected report routes reject query
strings. Discover filenames through `/reports` and retain the original JSON.

A healthy HTTP listener or `ok:true` does not imply test success. A report that
has not finished cleanup is still incomplete even if an intermediate status
says PASS.

## 5. Perform each actual platform restart

The cloud plan waits for an external platform operator. It never invokes a
Railway mutation itself.

1. Read the current `/health.waiting_restart`. It identifies the exact
   `target`, `deployment_id`, `environment`, `source_commit`, previous
   `process_boot_id`, request time, and deadline.
2. Match that application identity to the approved sandbox Railway service.
   Confirm that its running source still matches the expected pin.
3. Restart **that service** through Railway. Preserve the actual platform
   request and response or operation reference, target, deployment, and time
   in the private evidence package.
4. Wait for the runner to observe a changed process boot ID with the same
   source and identity. Core must regain qualification readiness. The runner
   then checks retained protected displays and replays saved native requests
   against their original outcome hashes.
5. Proceed only when the next distinct restart request appears. Complete
   Core, wallet, and the five native targets within their individual deadlines.

Use the restart operation, not a rebuild with a new source, volume replacement,
database reset, or runner restart. The runner allows five minutes for each
ordinary restart. A platform success message alone does not satisfy the
application check; a changed boot ID alone does not prove a volume replacement.

There is no cloud acknowledgement API or acknowledgement file. Do not copy the
control-file handshake from the standalone CLI chaos runner into this plan.
The cloud runner observes the real service health transition. Keep platform
operation proof separately and correlate it with the report's target, source,
identity, boot IDs, and timestamps. Do not invent an operation ID when the
application report does not contain one.

Total wait time includes the human/platform response interval. An observed
unavailable-to-ready interval is a separate measurement and may be absent when
the probe did not observe downtime.

## 6. Require a complete final proof

Both the step report and plan must finish. The strict cloud validator runs
before accepting a new result and again before reusing a completed report.
The wrapper stamps `phase:"finished"` only after the integration function has
returned through cleanup and adds a computed `cleanup_complete` gate.

| Acceptance area | Required evidence |
| --- | --- |
| Final state | Plan PASS with `finished_at`; operator report PASS, `phase:"finished"`, and valid `finished_at` |
| Scope | `real_hosted_seven_service_operator_integration`, `environment:"sandbox"`, production, external-operator certification, and commercial invoicing all false |
| Launches | 10 established sessions, `launch_recovery.accepted:10`, no unresolved launch |
| Authentication | Unsigned request rejected; signed nonce replay and wrong Core audience rejected |
| Session binding | Missing or wrong `X-XDPLAY-Session`, and a cookie from the other session, rejected for every game |
| Player identity | Stable protected player identity across all five games and distinct identities for the two players |
| Native outcomes | Exactly 30 rounds, six per game; saved duplicate and restart replays preserve the authoritative outcome |
| Ambiguous responses | 10 unique consumed debit/credit `after_disconnect` fault cases; actual native failure observed before recovery |
| Restarts | Seven distinct expected targets in both `restarts` and `runner.observed_restarts`; changed boot IDs; unchanged pinned sources and full identities; saved displays and outcomes replay successfully |
| Reconciliation | PASS with no issues: 30 native and provider rounds, 60 Core ledger entries, and 60 matching run wallet transactions |
| Usage | PASS, 30 settled rounds and 60 ledger entries; exact stake/payout/draft-fee amounts match the run ledger |
| Cleanup | `cleanup.sessions:10`, `cleanup.revoked:10`, `cleanup.faults_cleared:true`, no cleanup error |
| Gates | Every required and effective gate is true, including `launch_outcomes_resolved` and wrapper `cleanup_complete` |
| Provenance | Before/after health, seven source and identity pins, runner source, plan hash, configuration fingerprint, and run ID all agree |

Do not accept PARTIAL, a missing gate, a null gate, a stopped process, an
unresolved launch, or a successful HTTP response in place of this proof.
Reconciliation is paginated and scoped to the run; do not compare a latest-N
summary or the whole wallet's seed entries to the 60 game transactions.

Retain the exact final plan and report, seven-service deployment/health evidence,
and seven actual restart operation records in a private review package. Record
file byte counts and SHA-256 hashes. Reports exclude signing secrets, launch
tokens, and session cookies, but contain operational identities and opaque
transaction/session references; do not commit the operational package to the
public repository.

## 7. Failure, interruption, and interpretation

The integration function attempts fault clearing and session revocation in its
cleanup path even when a scenario fails. Read those results. A runner crash or
forced termination can interrupt cleanup; it is not evidence that faults or
sessions were removed. Preserve the failed report and use the existing
authorized operator controls to resolve outstanding sessions and faults before
another attempt. An accepted but unobserved launch remains unresolved until
the exact launch request is reconciled; never infer cleanup from a zero count
of observed sessions.

A completed passing report can be reused only under the same run ID, runner
source, plan, configuration fingerprint, expected pins, and strict completion
checks. An incomplete or failed attempt, or any source/configuration change,
requires a fresh run ID. Preserve previous evidence; do not overwrite it or
restart a second runner replica to repeat an uncertain step.

This plan measures functional behavior with a small sequential workload. Retain
request and round latency as measured, including state reads, retries, and
duplicate checks. A functional PASS does not establish a latency SLO or
concurrent-user capacity; this plan does not use the load plan's acceptance
thresholds to certify performance. A slow result still needs investigation
along the actual WeTube/backend/browser path, without attributing the cause
to a platform or component before measuring it.

After a full PASS, the supported claim is: the seven pinned sandbox services
completed protected five-game integration, exact financial reconciliation,
fault recovery, restart replay, and cleanup against the reference operator
wallet. WeTube's external-wallet conformance, final launch/return integration,
browser acceptance, performance targets, and any production decision require
their own evidence.


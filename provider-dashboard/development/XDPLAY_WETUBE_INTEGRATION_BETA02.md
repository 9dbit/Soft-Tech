# XDPLAY operator integration contract — Beta 02

WeTube is the target first operator. This document describes the protected
nonredeemable sandbox contract and the Node backend SDK. It is an engineering
handoff, not a deployment certificate, external wallet conformance result or
production authorization. The operator retains ownership of its authoritative
wallet. Internal reference-wallet qualification does not certify WeTube's wallet.

Provider/native HTTPS origins, immutable deployment IDs and credentials are issued
through private onboarding configuration. Do not publish those credentials or
embed them in browser bundles. The application environment is `sandbox`; a hosting
platform's environment name is independent of this protocol field.

## WeTube onboarding inputs and ownership

Prepare one private onboarding record for WeTube's own nonredeemable sandbox.
WeTube owns account authentication, its stable player references, wallet balances,
and durable wallet receipts. XDPLAY owns provider enrollment, game permissions,
Core/native configuration, and provider journal evidence. Reconcile those records
jointly; an internal `op_qualification_...` identity is not the WeTube operator.

| Input or decision | Owner | Acceptance evidence |
| --- | --- | --- |
| Sandbox endpoints and source identity | XDPLAY supplies the approved Core/native HTTPS origins and immutable Core audience; WeTube confirms its backend can reach them | Exact deployed source/identity pins and healthy services; the protocol environment remains `sandbox` |
| WeTube operator enrollment | XDPLAY registers WeTube after receiving the agreed inputs | A separate operator with the five permitted game IDs, `protocol_version:2`, `wallet_mode:"seamless"`, and the required `games:read`, `sessions:write`, and `reports:read` scopes |
| Backend credentials | XDPLAY issues operator API and separate wallet-signing credentials privately; WeTube stores them server-side | Requests bind to the issued operator, sandbox, and Core audience; credentials are absent from frontend bundles, URLs, analytics, and ordinary logs |
| Wallet callback base | WeTube supplies and operates its sandbox HTTPS callback base; XDPLAY registers it and checks any configured wallet-origin allowlist | `/balance`, `/debit`, `/credit`, `/status`, and `/reversal` validate the exact signed contract and return durable receipts |
| Account-to-player mapping | WeTube resolves `player_ref` from its authenticated account, not browser assertions | The same test account retains its opaque identity across five games and new sessions; different accounts remain distinct; unauthenticated and cross-account launches fail |
| Transaction units, limits, and display | Both teams agree currency, scale, nonredeemable funding, `max_stake_minor`, `max_payout_minor`, and versioned `currency_display` | Exact minor-unit wallet amounts and limits match; display rate/rounding changes rendered text only; an existing session keeps its pinned display version |
| Catalog, launch, and return navigation | WeTube supplies its approved HTTPS return origins and implements an authenticated backend launch route; XDPLAY registers the origins | All five catalog choices obtain operator-authorized launch URLs, complete native play, and return to the permitted WeTube page |
| Retry and session lifecycle | WeTube persists launch payloads/business keys and handles unknown responses; XDPLAY preserves accepted native outcomes and settlement | Exact-request retries with fresh signatures converge; expiry/revocation blocks new play while accepted rounds remain recoverable |
| Reconciliation and support | WeTube owns wallet-side investigation; XDPLAY owns Core/native evidence; both name a contact for unresolved transactions | Run-scoped receipts, rounds, balances, and journal entries agree; pending results, missing receipts, and cleanup failures remain visible until resolved |
| Browser and performance acceptance | WeTube owns the target app/device matrix; both teams agree measurements and thresholds before testing | Protected desktop/mobile gameplay, return navigation, latency, and the intended concurrency are tested on the actual WeTube/backend/wallet path |

Deliver credentials through the approved private onboarding channel. The
Development preview and local contract fixture are not credential stores or
operator provisioning tools. Native `agency.v2` credentials remain with the
native servers; the WeTube backend uses the operator `/v1` contract.

The wallet callback transport has a fixed end-to-end deadline and bounded body
sizes; review [WALLET_TRANSPORT.md](../WALLET_TRANSPORT.md) when agreeing backend
timeouts and response handling. A deadline or disconnect must enter the documented
status-recovery flow rather than cause a new transaction, automatic refund, or
browser balance reset.

## Evidence stages and current acceptance boundaries

Keep a dated evidence index for each stage. Identify the tested operator, service
sources, deployment identities, run ID, and the scope actually exercised in the
private record. Public handoffs may link to approved summaries, but must not
contain credentials, launch tokens, session cookies, or private runtime reports.

| Stage | What its evidence establishes | Acceptance boundary |
| --- | --- | --- |
| Contract and source tests | SDK behavior, signing, source safeguards, and fixture scenarios at an exact revision | Available engineering material; CI success is not a deployed transaction or a WeTube wallet certificate |
| Target deployment and health | Reviewed images are running at the expected source and immutable identities | Health alone does not prove launch, settlement, recovery, or cleanup |
| Hosted five-game reference-wallet run | Protected sessions, real native outcomes, wallet faults, seven restarts, reconciliation, and cleanup across the seven pinned services | PASS on 2026-12-02 after final cleanup; limited to the pinned internal sandbox/reference-wallet scope recorded below |
| WeTube wallet conformance | WeTube's own sandbox wallet implements authentication, exact units, durable receipts, conflicts, uncertain-response recovery, and restart durability | Pending actual WeTube acceptance; internal reference-wallet results cannot satisfy this stage |
| WeTube application acceptance | An authenticated WeTube account launches, plays, and returns from all five games on the agreed desktop/mobile targets | Pending actual WeTube acceptance; catalog screenshots and source-fixture browser tests do not establish it |
| Performance and operations | Measured WeTube-to-provider-to-wallet timings, agreed load/soak behavior, and operational recovery evidence | Separate measured acceptance; a small sequential functional run does not establish an SLO or capacity |
| Commercial or production release | The existing independently reviewed release evidence and distinct-person controls are satisfied | Remains locked; this handoff and its sandbox results do not enable production or payable invoices |

For the fixed hosted reference-wallet plan, use the
[five-game runbook](../../qualification/OPERATOR_HOSTED_FIVE.md). Accept its result
only when the plan and step have finished, every required gate is true, all 10
sessions are revoked, faults are cleared, and no launch remains unresolved. The
expected workload is 30 completed rounds, 10 consumed wallet faults, seven
verified service restarts, 60 Core ledger entries, and 60 matching wallet
transactions.
Preserve the original reports and actual platform restart evidence.

### Hosted reference-wallet result 2026-12-02

The full-five hosted functional run completed **PASS**. Its integration step ran
from **2026-12-02T02:40:45.447Z** to **2026-12-02T02:46:20.790Z**
(09:40:45–09:46:20 WIB), and the plan finished at
**2026-12-02T02:46:20.794Z**. The executed runner source was
[`26a04db40204787caa7b5b03508a5a0d968051dc`](https://github.com/9dbit/XDPLAY/commit/26a04db40204787caa7b5b03508a5a0d968051dc).
The final step has `phase:"finished"`; its result includes completed cleanup.

| Final check | Observed result |
| --- | --- |
| Required gates | 12/12 true |
| Protected sessions | 10 |
| Completed rounds | 30, exactly six per native game |
| Consumed debit/credit faults | 10, with recovery and identical-result verification |
| Actual platform restarts | Seven targets verified against changed boot IDs and unchanged source/identity pins |
| Reconciliation | PASS with no issues: 60 Core ledger entries and 60 matching run wallet transactions |
| Cleanup | 10/10 sessions revoked; faults cleared; zero unresolved launches |
| Private offline evidence audit | 55 checks passed |

This is completed functional evidence for the seven pinned sandbox services and
the internal reference wallet. Actual WeTube wallet conformance, WeTube application
acceptance, and capacity acceptance remain pending. Production and commercial
invoicing remain disabled. The reference runner uses the normalized Core origin
as its `return_url`; it does not test navigation back into the WeTube application.

Track documentation revisions separately from executable source evidence. A
later docs-only commit does not replace the active runner's deployed source pin,
the seven target pins, or the source recorded in an existing run. Preserve each
run's original identifiers, timestamps, and measured amounts when adding evidence.

## Operator endpoints

The real operator API remains under `/v1`; HMAC version 2 does not change the URL
version. Development `/contract` clients and local fixtures are not operator
integration endpoints.

| Method and path | Purpose |
| --- | --- |
| `GET /v1/games` | List games allowed for the authenticated operator. |
| `POST /v1/game-launches` | Create an expiring launch for an opaque player reference. |
| `GET /v1/sessions` | Read paginated operator-owned sessions. |
| `GET /v1/sessions/{session_id}` | Read one session and its pinned metadata. |
| `POST /v1/sessions/{session_id}/revoke` | Block new play while preserving accepted-round settlement. |
| `GET /v1/rounds/{round_id}` | Read the authoritative status of a known round. |
| `GET /v1/transactions` | Read the provider's immutable transaction journal. |
| `GET /v1/usage?from=…&to=…` | Read bounded usage and a nonpayable 20% draft. |
| `GET /v1/reconciliation` | Reconcile the response's explicitly bounded scope. |
| `GET /v1/openapi.json` | Read the executable API and callback contract. |

Pagination uses explicit `limit` (1–200) and nonnegative `offset`. Session and
transaction queries remain scoped to the authenticated operator. A client-supplied
operator ID never changes that scope.

## Launch and native game paths

| Canonical game ID | Path on the configured native origin |
| --- | --- |
| `uno-luck` | `/` |
| `mahjong-wild` | `/` |
| `skygate-5000` | `/play/` |
| `legend-ball-x1000` | `/play/` |
| `gachamon` | `/spin-gacha` |

Launch body fields are `game_id`, `player_ref`, optional `currency`, and optional
`return_url`. Currency must match the operator's registered currency, and return
URL origins must be allowlisted. Do not send balance, payout or identity/display
overrides. Resolve `player_ref` from the authenticated operator account on the
backend; a browser-supplied reference is not proof of account ownership.

Supply a business `Idempotency-Key` (8–100 characters), persisted before calling
Core. Identical retries return the original launch; a changed normalized payload
under that key conflicts. Every HTTP attempt still needs a fresh HMAC nonce and
timestamp.

The returned URL carries `#softtech_launch=<token>`. The native frontend passes
that token to its own backend, which redeems it through Core. A launch token
expires after 120 seconds; identical redemption retries use the same persisted
request ID. The resulting session has a separate eight-hour expiry. Return launch
URLs only to their authenticated player and exclude them from logs.

The first-operator application flow uses top-level navigation to the returned
launch URL. The native app consumes the launch fragment and establishes its own
protected session. Validate the complete WeTube launch, gameplay, and return flow
on the selected devices, including expired launches, reloads, session revocation,
and two tabs with different sessions. Native cookie/session-pin enforcement must
keep one tab from acting as the other player. A direct public game link or a
development fixture is not a substitute for this authenticated flow.

## Node backend SDK

[sdk/operator-client.mjs](../sdk/operator-client.mjs) is a Node-only client using built-in modules and the
project's Node 24 runtime. It has no browser build. Copy that standalone file into
the operator backend's trusted vendor directory, or import it from this package.

```js
// Operator backend only. Never expose these variables through frontend env.
import {createOperatorClient} from './vendor/xdplay/operator-client.mjs';

const xdplay = createOperatorClient({
  origin: process.env.XDPLAY_CORE_ORIGIN,
  environment: process.env.XDPLAY_ENVIRONMENT, // issued value: sandbox
  audience: process.env.XDPLAY_CORE_DEPLOYMENT_ID,
  keyId: process.env.XDPLAY_OPERATOR_KEY_ID,
  secret: process.env.XDPLAY_OPERATOR_SECRET,
  timeoutMs: 10000
});

// Call only after backend authentication. Resolve playerRef from that account
// and persist launchRequestId before making the Core request.
export async function launchForAuthenticatedPlayer(playerRef, launchRequestId) {
  const launch = await xdplay.launch({
    game_id: 'uno-luck', player_ref: playerRef, currency: 'VCOIN'
  }, {idempotencyKey: launchRequestId});
  return {session_id: launch.session_id, launch_url: launch.launch_url};
}

export async function readSandboxUsage(from, to) {
  return xdplay.usage({from, to});
}
```

The browser talks to its authenticated operator backend and receives only the
player's launch result. It never receives signing credentials, raw signed headers
or the SDK instance. Wallet callbacks also remain backend-to-backend operations.

Methods are `games()`, `launch(input, {idempotencyKey})`,
`sessions({limit, offset})`, `session(id)`, `revokeSession(id)`, `round(id)`,
`transactions({limit, offset})`, `reconciliation()` and `usage({from, to})`.
The client does not automatically paginate or retry requests.

The SDK requires HTTPS and an issued sandbox audience, rejects redirects, caps a
response at 1 MiB, and applies one timeout to connection and response-body reading
(10 seconds by default; maximum 30 seconds). `OperatorClientError` exposes `code`,
HTTP `status` (zero if unavailable), and `outcomeUnknown`, without raw bodies or
secrets. Unknown mutation outcomes must be recovered deliberately. A launch retry
reuses the persisted payload and business key; the SDK generates a fresh HMAC.

## HMAC v2 domains and exact bytes

| Caller → destination | Domain | Signature headers | Binding headers |
| --- | --- | --- | --- |
| Operator → Core `/v1` | `softtech.v2` | `X-SoftTech-Key/Timestamp/Nonce/Signature` | `X-SoftTech-Version/Environment/Audience` |
| Native backend → Core | `agency.v2` | `X-Agency-Key/Timestamp/Nonce/Signature` | `X-Agency-Version/Environment/Audience` |
| Core → operator wallet | `softtech.wallet.v2` | `X-SoftTech-Key/Timestamp/Nonce/Signature` | `X-Wallet-Version/Environment/Audience` |

Version is the string `2`, environment is `sandbox`, and audience is the issued
immutable Core deployment ID, never a URL or platform environment name. Canonical
bytes are the following eight lines, joined by one LF with no trailing LF:

```text
domain
environment
Core_deployment_id
UPPERCASE_METHOD
exact_pathname_and_query
unix_timestamp_seconds
nonce
sha256_hex_of_exact_UTF8_request_body
```

Sign with HMAC-SHA256 and lowercase hexadecimal output. GET hashes an empty body.
The path includes exact query ordering and encoding, excluding origin/fragment.
Each attempt uses a unique 16–80-character URL-safe nonce and timestamp within the
300-second clock tolerance. Keep keys separate per operator, game and environment.
An operator key cannot authorize a native callback, and v2 keys cannot downgrade
to v1 compatibility.

## Wallet amounts and recovery

Register an operator-owned HTTPS callback base. Core appends `/balance`, `/debit`,
`/credit`, `/reversal` or `/status`. The key header is `wallet-<operator_id>` with
the separately issued wallet secret. Validate signature, nonce, environment, Core
audience, operator, currency and scale before business actions.

Amounts are canonical nonnegative integer strings in minor units. At VCOIN scale
2, `"500"` means 5.00 test coins. No floating-point currency, exponent notation,
numeric JSON amounts or noncanonical leading zeros are accepted. Balance replies
include `balance_minor`, `currency`, `scale`. Applied receipts include
`transaction_id`, `status: "applied"`, `amount_minor`, `balance_minor`, `currency`
and `scale`; status returns the original receipt for a known transaction.

Commit balance changes and receipts atomically. Deduplicate durable transaction
IDs, return the original receipt on identical retries, and reject changed
payloads. After an uncertain response, Core checks status before resubmitting the
same action. A timeout never authorizes a refund or a newly generated outcome.
Reversals use their own durable reference and the original debit transaction ID.

Trusted native POST callbacks use `/api/v4/agency-game/{action}`:

| Action | Essential request fields |
| --- | --- |
| `redeem` | `token`, `request_id` |
| `status` | `tenant_id`, `session_id` |
| `reserve` | `tenant_id`, `session_id`, `round_ref`, `stake`, `max_payout` |
| `settle` | `tenant_id`, `round_id`, `payout`, `evidence` |
| `void` | `tenant_id`, `round_id` |
| `round-status` | `tenant_id`, `session_id`, `round_ref` |

`round-status` binds engine game, tenant and exact session. It returns
`not_found`, `intent`, `reserved`, `settled`, `rejected` or `voided`, and a pending
action of `reserve`, `settle`, `void` or null. A stored payout on a reserved round
is an unresolved settlement intent, not a completed credit. Previously accepted
rounds remain recoverable after session expiry/revocation or operator disablement;
new play is blocked. Native outcomes must be stored before remote effects and
reused on retry.

## Stable identity and pinned display

Protected metadata requires `CORE_OPERATOR_V2_ENABLED=true` with explicit
`CORE_ENVIRONMENT=sandbox`. It is mutually exclusive with local V2 rehearsal
flags; those loopback-only guards remain intact. The source fields are
`v2_session_kind: "operator-sandbox"`, `v2_synthetic_only: false` and
`commercial_invoice_eligible: false`.

Opaque `xdplay_player_id` (`xp_…`) and `player_fingerprint` (`xf_…`) remain stable
per operator/player reference across games, sessions and restarts. Different
operators have separate identities. Existing wallet/ledger player IDs remain
unchanged; protected identities are additive aliases.

Authenticated staff operator creation/update accepts versioned `currency_display`:

```json
{
  "expected_version": 0,
  "transaction": {"code": "VCOIN", "scale": 2},
  "display": {"code": "IDR", "scale": 0, "symbol": "Rp",
    "rate": {"numerator": "3", "denominator": "2"}},
  "locale": "id-ID",
  "rounding": "HALF_EVEN"
}
```

The exact rate means display minor units per transaction minor unit. It is not a
live FX rate or promise of redemption. This example renders `"1001"` as
`Rp 1.502`; the wallet still receives exactly `"1001"` VCOIN minor units.
Creation defaults `expected_version` to zero. An update from version 1 requires
`expected_version: 1`; stale updates fail and old sessions retain version 1.

Native backends choose `createOperatorGameDisplay` using authenticated Core
session data. It pins game, operator, session, player, Core audience, currency,
source and expiry. A browser-asserted source flag is not authentication. The
synthetic `createGameDisplay` path retains its local-fixture requirement.

## Usage and nonpayable 20% draft

`GET /v1/usage` requires `reports:read` on an enabled protected v2 operator. Supply
exactly one `from` and `to`, each canonical UTC ISO with milliseconds, such as
`2026-12-01T12:00:00.000Z`. The interval is inclusive from and exclusive to,
maximum 31 days, with no future `to`. Sign the URL-encoded query exactly as sent.

The time basis is Core settlement completion (`round.finished_at`). A round begun
before `to` but completed at or after `to` belongs to the later completion period.
Intent, reserved, rejected and voided rounds are excluded; retries count once.
Every included round needs exactly matching debit and credit journal entries,
including operator/player/session/game/reference, amount, currency and scale.
`USAGE_JOURNAL_MISMATCH` blocks the whole draft when those checks fail.

The report sums amounts with BigInt and returns per-game and total
`settled_rounds`, `coin_played_minor`, `payout_minor` and `draft_fee_minor`, together
with period, as-of time and evidence classification. Above 10000 settled rounds,
`USAGE_PERIOD_TOO_LARGE` requires a shorter interval.

The draft is 2000 bps of verified gross settled stake, rounded **DOWN per game**;
its total fee is the sum of game drafts. Payout does not reduce this gross basis.
For example, separate game bases of 11 and 9 minor units produce fees of 2 and 1,
totaling 3. Do not recompute a differently rounded percentage from total stake or
apply a display rate as an invoice conversion rate.

Every report is **DRAFT — NOT AN INVOICE — NOT PAYABLE**, with
`commercial_invoice_eligible: false` and `production_enabled: false`. It is a
read-time observation, not a signed immutable billing-period statement. It does
not certify unrelated operator wallet activity. The transaction API uses offset
pagination; general reconciliation explicitly covers its latest-1000-round scope.
There is no payable invoice workflow or exhaustive snapshot cursor in this
sandbox contract.

External acceptance must use the operator's own sandbox backend and wallet:
signature/scope checks, exact units, duplicates and mismatched payloads, uncertain
response recovery, five native launch paths, restart durability and reconciled
usage. Production still requires the existing isolation, backup/recovery,
independent math/RNG and security review, legal clearance and distinct-person MFA
release controls. A protocol document or reference-wallet run cannot unlock it.

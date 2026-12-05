# WeTube × XDPLAY shared integration handoff

**5 December 2026 · X01 audit · joint qualification BLOCKED.** This revision records the provider source/deployment baseline and the operator findings. The branded player and eligible game list await joint approval. For this integration the scope below takes precedence over the broader Beta 02 reference retained at the end. No wallet onboarding, paid balances, stakes (including test wagers), purchases, prizes, settlement or production activation are in scope.

## Contract pin

The [machine-readable lock](./wetube-contract-lock.json) is part of this same Git revision. It contains the source, schema and deployment pins, owner decisions and outstanding approvals. Both teams consume this one record.

Source generator and catalog were retrieved at this commit and checked against Git blob IDs. Runner and Core use different source commits. The immutable deployment identifier in this table is Railway metadata. HMAC audience must come from the sandbox issuer and be matched against Core's application identity. The authenticated `GET /v1/openapi.json` needs `reports:read`. The live document has not been read with an issued WeTube identity. The source advertises ten paths, with descriptive rather than fully typed success responses for several operations. Validate response semantics against the same-revision handlers, SDK and a signed sandbox response. Local `/contract/v2/*` examples use a separate fixture protocol.

Both teams pin this exact handoff by its Git commit, alongside the provider commit above. Reject release if the source tuple, authenticated schema, deployment, approved game build, route or ownership record changes without review by both projects. Hash the parsed JSON in Node with arrays in original order, object keys sorted recursively by JS default sort and UTF-8 compact serialization. A missing value for deployed schema, grants, origin, return or gateway agreement blocks qualification. A changed deployment requires a new comparison even when the schema digest matches. Use the same comparator in both projects. From `provider-dashboard` in the reviewed handoff checkout, run `node scripts/check-wetube-schema.mjs --source-only` to check the generated schema. For the sandbox, obtain the JSON body via the existing authenticated operator request and run `node scripts/check-wetube-schema.mjs --schema <file>`. Missing input, malformed JSON or a different digest returns a nonzero exit. A matching file verifies schema contents only. Verify credential, deployed audience, revision and game grant separately. The comparator is exercised by the existing operator test suite. Consumer release-pipeline adoption and hosted evidence remain open.

## Runtime and repository evidence

Railway project XDPLAY-Operator-Integration `958c531b-3c87-481a-aed2-f2e40376131c`, environment integration `7f1c2df3-7fc8-418f-a751-4683be849c01`. All eight listed deployments reported SUCCESS. Legend Ball and Gachamon also had staged changes; those changes are outside this snapshot. The Core service host is `core-integration.up.railway.app`. This identifies deployed infrastructure; WeTube's approved endpoint, operator ID and credential audience are pending onboarding. No custom domain was listed on any of these eight services. DNS ownership, certificate status and paths at the proposed player host are unverified.

| Service | GitHub repository | Deployed source | Railway deployment |
| --- | --- | --- | --- |
| operator-qualification | 9dbit/XDPLAY | `26a04db40204787caa7b5b03508a5a0d968051dc` | `8176cc06-5228-4089-b9eb-8db56afae584` |
| mahjong | 9dbit/Mahjong-legend | `776d35cc5f3006fe2ab91d41ed2192dc3bd64782` | `4d9dca27-cda7-4162-8e25-e6a46d233e3a` |
| skygate | 9dbit/Skygate | `c934b4841f7c75175be98449ccb45cb4a150c7c6` | `45de55fa-3d91-483d-8130-8143dce66db3` |
| gachamon | 9dbit/gachamon | `ca24b8e1dd292c267151dc5d4305225e0ec7e27b` | `3e89eef2-ba33-42b4-8644-db262a888669` |
| core | 9dbit/XDPLAY | `9a962b28fe4983c9c2858b850372285abdeca7a7` | `96dd4953-e8ce-48c2-aa8b-57e5db5f977d` |
| uno | 9dbit/uno-luck | `61a49abcf0a6994e27df796e1b3ee57423dd37c6` | `55204328-b2dc-4449-9a4f-ce8f36a3e3ba` |
| legendball | 9dbit/Legend-Ball-X1000 | `46b5819a3f7d6e047005caad638437c048b218b3` | `13cdb39d-a7f5-4c75-8e02-6857ee25958f` |
| reference-wallet | 9dbit/XDPLAY | `9a962b28fe4983c9c2858b850372285abdeca7a7` | `bde9d4aa-cf92-4bd6-b16a-3f6a635c74be` |

WeTube GitLab group `pt-drama-kreasi-indonesia/wetube`. In `web` main `fc23e70c021440d00803e10e324f132e150a703a`, `app/(site)/game/page.tsx` renders the existing Game Zone. `lib/games/xdplay.ts` holds four display cards. Both the card and Continue anchors in `components/games/game-zone.tsx` open external demo URLs with `target="_blank"`. GitLab pipeline 3153957635 and external status “Workers Builds: wetube-web” succeeded for this SHA, Cloudflare build `c9407ede-e62e-43b4-b1e2-3980ad241c82`. This proves the web build only. Web development was `8124142fad0d94b60b5cc39b6f783d0fee195096`; the inspected development tree did not contain the main Game Zone paths. Confirm the integration base before editing the operator. Backend main `0cd987fa71eb261cf33392d0ded01c9c0d8fc43b` and admin main `d6f191b07d0ad3fc3ac59eedbf4c7c5f6666fadc` had zero GitLab blob search matches for “xdplay”. This search does not exclude a differently named adapter. A separate Railway WeTube mobile UI deployment has no linked source SHA and supplies no operator qualification.

## Capability reconciliation

| Boundary | Classification | Evidence and consequence |
| --- | --- | --- |
| Provider Core, operator management and registry, game registry and catalog API | REUSE | Existing Core, games, operators, per-game grants/modes and return-origin settings in `lib/core.mjs` and `lib/schema.sql`. Keep these as the registration sources. |
| Operator auth, player identity, launch, session creation/status/expiry/revocation, error handling | REUSE | `server.mjs`, `lib/operator-identity.mjs`, `sdk/operator-client.mjs`. Use the existing operator-scoped contract detailed below. Hosted WeTube enrollment pending. |
| Provider runtime, native delivery | REUSE | Five existing services and native paths. Operator-specific host/path and free-play qualification pending. |
| Operator-specific branded delivery | EXTEND (candidate) | Core emits `g.origin + g.play_path` plus the one-use fragment. This is per game. No compatible operator-specific gateway verified. Decide ownership and prove one game first. |
| Provider dashboard, security and monitoring | REUSE | Existing provider dashboard, return allowlists, HMAC/scopes, health/qualification infrastructure. Any operator delivery status belongs in existing management only after a verified need. End-to-end security and browser evidence pending. |
| Currency, wallet, usage analytics, billing, invoices, reconciliation, commercial settings | SKIP | Existing Core schema/wallet and development commercial/reporting modules are outside free branded delivery. No changes or connections required. Production/commercial readiness is outside this review. |
| WeTube portal, authentication, catalog presentation, operator admin | REUSE | Keep existing viewer/server-side auth boundary, Game Zone, artwork and admin. Work inside the authenticated integration boundary; keep signed launch and player data out of publicly cached HTML. |
| WeTube Play and Continue navigation | FIX | Both currently open external demo tabs. Once approved, drive both from the authenticated same-tab launch and approved return flow. |
| WeTube provider adapter and access policy | EXTEND (conditional) | Extend existing operator backend integration only after counterpart confirms the correct module, contract pin and sandbox policy. No standalone new service or duplicate identity store is justified. |
| New registry, dashboard, protocol, engine, commercial work | SKIP | No BUILD item has been established. Operator-wide search and joint gateway decision remain open. |
| DNS, routing, certs and browser qualification | EXTEND (configuration only, gated) | WeTube controls DNS for its verified zone. The agreed gateway owner supplies the verified destination and routing proof. No DNS target is issued here. |

## Owner decision on WeTube coins

The XDPLAY owner controls provider-side game eligibility, configuration and release approval. WeTube coins are the intended means for players to access XDPLAY games. XDPLAY does not grant a player reward. WeTube retains account authentication, operator access policy, coin ledger and its domain. Neither the amount, the unit of charging (per session, per play or another unit), the refund rules nor how WeTube handles any operator-side rewards has been decided here. This decision does not authorize a live debit or domain activation.

In WeTube backend `0cd987fa71eb261cf33392d0ded01c9c0d8fc43b`, the viewer CoinService exposes balance and ledger reads, purchases and an episode-specific `UnlockWithCoins(episode_id)`. No general game access debit is declared in that interface. Do not repurpose an episode purchase or duplicate the ledger. WeTube should confirm any existing backend entitlement capability before proposing a minimal change. Any later sandbox cost rehearsal must use isolated test units and must not reach purchased balances.

In pinned Core `lib/core.mjs`, the round reservation requires a positive stake. Settlement records a payout credit, and in seamless mode calls the operator wallet's credit callback. Sending zero on a winning round or hiding the client result would not establish the owner's model. Use an independently qualified reward-free game mode for this pilot. Any future WeTube charge must have an agreed charging boundary and retry semantics, separate from game outcomes.

| Deployed native path inspected | Round flow in source |
| --- | --- |
| [uno-luck](https://github.com/9dbit/uno-luck/blob/61a49abcf0a6994e27df796e1b3ee57423dd37c6/app/agency.py#L178) | Calls reserve with stake and settle with computed payout. |
| [Mahjong-legend](https://github.com/9dbit/Mahjong-legend/blob/776d35cc5f3006fe2ab91d41ed2192dc3bd64782/agency_runtime.py#L157) | Calls reserve with stake and settle with computed payout. |
| [Skygate](https://github.com/9dbit/Skygate/blob/c934b4841f7c75175be98449ccb45cb4a150c7c6/agency-runtime.mjs#L104) | Calls reserve with stake and settle with computed payout. |
| [Legend-Ball-X1000](https://github.com/9dbit/Legend-Ball-X1000/blob/46b5819a3f7d6e047005caad638437c048b218b3/agency-runtime.mjs#L110) | Calls reserve with stake and settle with computed payout. |
| [gachamon](https://github.com/9dbit/gachamon/blob/ca24b8e1dd292c267151dc5d4305225e0ec7e27b/agency/runtime.mjs#L235) | Calls reserve with stake and settle with computed payout. |

The XDPLAY owner selected UNO Classic as the sandbox pilot candidate on 5 December 2026. The choice identifies the Classic card ruleset. The currently registered UNO Luck launch points to a different runtime. Its rules engine at `61a49abcf0a6994e27df796e1b3ee57423dd37c6` (file `app/engine.py`, Git blob `5eaa3264124897b43f9bb2c87880edb6d8a7e04e`) completed 50 four-bot rounds, seeds 0 through 49, with the winning player's in-game score matching the round points. That local check did not exercise HTTP, branded delivery or a coin ledger. The general app exposes `/classic` and a room WebSocket at `/ws`. The provider Dockerfile starts `app.provider_main:app`, which does not mount them. Hekaton snapshot `555ab452-3cbd-45ce-9266-6be362dc9455` on TRADEVICEPC returned `{"detail":"Not Found"}` at the integration service's `/classic` URL. A pilot would need a provider-session-bound entry, server-authorized room/socket access and isolated routing for assets/socket paths. Its game ID, gateway and hosted grant are open. A new Classic URL or a switch on the existing UNO launch must not be inferred from this audit.

## Native game inventory

| Catalog ID | Provider entry | WeTube card at main | Source observation and eligibility |
| --- | --- | --- | --- |
| uno-luck | / | Yes | Candidate for technical inspection only. The native client stores a game-specific session ID, redeems via same-origin `/api/agency/launch`, reads `/api/agency/context` and loads root-relative `/assets/provider.css`. A slug or CNAME alone cannot qualify this runtime. |
| mahjong-wild | / | Yes | Native client uses root-level API paths and session storage. Grant and wager-free build unverified. |
| skygate-5000 | /play/ | Yes | Native client uses root-level agency mode endpoint. Grant and wager-free build unverified. |
| legend-ball-x1000 | /play/ | Yes | Native mode and agency calls are root-relative. Grant and wager-free build unverified. |
| gachamon | /spin-gacha | No | Distinct native entry and agency backend transport. Grant, client base-path compatibility and wager-free build unverified. |
| Empire of Atlantis | No entry in pinned Core catalog | No | SKIP this qualification. An independent game build or artwork does not establish a launch grant. |

**One candidate selected; zero hosted builds cleared for a WeTube grant.** Before the first hosted launch, XDPLAY must identify one exact build and mode where gameplay cannot place a stake, debit a paid balance, pay out or issue a redeemable reward, and WeTube must confirm the operator grant and isolated account. A sandbox label or virtual currency is insufficient. Per-game assets, runtime calls, storage/cookies, service worker scope, socket usage, CSP, audio/touch, orientation and browser support remain unqualified.

## When WeTube starts implementation

**Current status: HOLD for the WeTube build.** The provider confirms the chosen game; the hosted UNO service is still at Railway deployment `55204328-b2dc-4449-9a4f-ce8f36a3e3ba`, the same revision previously observed returning Not Found at `/classic`.

The existing public XDPLAY launcher was checked separately. Railway deployment `6ff46122-7370-41f9-98fd-9006118f907d` serves xd-play.com from `a63de3d0d83fc2f21753afaa98345ee3f017bdcb`. At that revision, `src/app/games/[gameId]/play/page.tsx` renders a catalog-backed viewer. `src/components/game-viewer.tsx` embeds the runtime or links to its native URL. `src/proxy.ts` redirects the UNO vanity host to a fixed marketing page. That delivery path supplies no verified operator-specific branded Classic document or room WebSocket binding.

**Architecture decision for the two owners.** Prefer reuse if XDPLAY demonstrates operator-scoped native delivery for the document, assets and Classic socket on a single host. The currently deployed public viewer cannot establish that capability. For decision B, agree on one WeTube-side player adapter and the exact restricted interface XDPLAY supports, including session redemption, WebSocket routing and exit. In both cases, keep the current UNO Luck launch stable and scope Classic admission to the approved pilot. The choice of a game conveys no gateway approval.

**Build GO is earlier than joint QA.** Notify the WeTube owner when both teams agree on the gateway and the reviewed sandbox interface for an actionable operator task is pinned and verifiable. Name the first task, the provider commit, sandbox deployment/source evidence and any remaining QA dependencies. WeTube can then wire its authenticated Game Zone Play/Continue actions to the existing provider adapter, or implement its approved player-adapter portion under decision B. Real operator enrollment, a qualified hosted Classic build, signed sandbox schema and browser E2E evidence remain gates for their respective tests. Completing those joint tests cannot be a prerequisite to starting the operator implementation they exercise.

## Single gateway and contract differences

Target journey: `https://wetubeapp.com/game` → `https://play.wetubeapp.com/{game-slug}/` → approved return to Game Zone, same tab, top-level native document, visible XDPLAY identity. The two URLs are proposed UX settings; exact sandbox portal origin and return destination require approval. Core validates a return **origin**. WeTube must supply a fixed approved destination from trusted configuration. This check is separate from authorizing the incoming player host/origin. The wire provider value `soft-tech` and fragment key `softtech_launch` are compatibility values. Validate visible branding at runtime.

Gateway decision **OPEN / BLOCKED**. First ask XDPLAY to demonstrate an existing fixed-target, operator-scoped host/path binding for a single eligible game, including its root-relative API and assets and unaffected native URL. If demonstrated, choose **A**, existing XDPLAY gateway with WeTube DNS binding only. If the existing provider interface requires operator-side delivery, document that interface and jointly choose **B**, one minimal WeTube adapter serving the branded document. Do not bind a second gateway, forward arbitrary hosts, substitute the host in a signed launch URL or change a global per-game origin for all operators. No architecture selection or DNS activation has been approved.

Contract delta: none approved. Confirm the existing interface can return a branded standalone launch and enforce host/return policy. If additional delivery metadata/configuration is necessary, record the exact change, optionality and old-client behavior against Core first. No new API path, field name or schema is proposed as a fact.

## Qualification record and recovery

| Required evidence | Current result |
| --- | --- |
| Provider regression (selected local suites) | 41 passed, 0 failed, 0 skipped on Node 24.22.3. The underlying Core is at the pinned SHA. The review adds a contract pin check to SDK tests and compares the schema returned by a real HMAC v2 HTTP request to isolated loopback Core. All HTTP suite identities and balances are generated locally. The CLI also rejected a removed route, malformed JSON and missing arguments. Command below. |
| Live unsigned request | Hekaton Staging isolated desktop Chromium on TRADEVICEPC returned `{"error":"INVALID_SIGNATURE","message":"INVALID_SIGNATURE"}` for the published Core schema URL. Snapshot job `a2c3387c-933c-49be-8d7f-5817df7ebb16`, snapshot `fa61253d-3ed7-4a63-9ebb-905a7e59c0b9`. This checks unsigned access only. |
| Catalog, player identity, authorized access, session lifecycle | BLOCKED on an issued WeTube sandbox identity, game eligibility, verified signed schema and real operator backend. Compare allowed catalog, player isolation and stable identity; exercise create/retry, redeem, refresh, expiry, revoke and re-entry. |
| Branded domain and standalone delivery | BLOCKED on gateway agreement, ownership/HTTPS/routing and one approved runtime. Verify 1 top-level document, exact host/path, same tab, provider identity, complete assets and runtime calls. |
| Refresh, browser Back, exit and provider failure | BLOCKED. Verify after redemption and expiry, preserve correct account on refresh, return to the approved destination, and recover normally when provider is unavailable without leaking a token. |
| Unauthorized origin and security review | BLOCKED. Verify rejection using an ordinary unapproved test origin, tenant isolation and secret-free logs; review host, exit and browser credential handling. An unsigned request is a separate test. |
| Existing engine regressions, cross-browser and joint signoff | BLOCKED overall. Re-run existing provider and WeTube suites plus direct native launches, Chrome desktop, mobile Chromium and actual iPhone Safari against the same revision/build. Record build, time, device, result and sanitized evidence for each. |

```sh
cd provider-dashboard
node --test --test-concurrency=1 test/core.test.mjs test/operator-client.test.mjs test/operator-identity.test.mjs test/game-display.test.mjs test/operator-v2-http.test.mjs
```

**Counterpart actions.** XDPLAY supplies the exact approved free-game build, operator-scoped grant, deployment audience and supported delivery interface, and enables normal secret issuance through private onboarding. WeTube confirms the backend mapping, accepted contract pointer, sandbox portal/return values, DNS ownership and operator release owner. Both owners sign the same gateway decision and resolve any delta before implementation. No credentials belong in this handoff. Production requires a separate owner review.

**Rollback.** This review changes the integration handoff, a read-only schema comparison command and operator tests. It has no runtime migration. If a future isolated pilot fails, disable the single operator/game grant for new launches using existing controls, revoke pilot sessions, restore the prior operator-specific delivery settings and web adapter revision. Revert any pilot DNS binding via the operator only if one was approved and changed. Verify ordinary portal and provider-native routes, preserve evidence, and require fresh joint qualification before enabling again.

---

## Existing broader Beta 02 API reference

The following pre-existing provider reference is retained for wire compatibility. Its wallet, five-game and commercial instructions do not apply to this free-only branded qualification.


WeTube is the target first operator. This document describes the protected
nonredeemable sandbox contract and the Node backend SDK. It is an engineering
handoff, not a deployment certificate, external wallet conformance result or
production authorization. The operator retains ownership of its authoritative
wallet. Internal reference-wallet qualification does not certify WeTube's wallet.

Provider/native HTTPS origins, immutable deployment IDs and credentials are issued
through private onboarding configuration. Do not publish those credentials or
embed them in browser bundles. The application environment is `sandbox`; a hosting
platform's environment name is independent of this protocol field.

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

## Node backend SDK

`sdk/operator-client.mjs` is a Node-only client using built-in modules and the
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

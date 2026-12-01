# XDPLAY × WeTube: developer handoff 2.0.0-preview.1

## What the team can test now

Use the Development dashboard to inspect synthetic operator configuration,
currency snapshots, stable sample identity, reconciliation, analytics, nonpayable
finance and the locked manual release control. Do not enter actual user data,
wallet credentials, signing keys or commercial records in that dashboard.

The separately runnable local contract rehearsal is read-only. It validates
HTTP client construction, exact request signature format, environment/audience
binding, nonce replay rejection, and parsing fixed JSON examples. It does not
launch games, mutate balances, accept real statements, issue invoices, connect
to Core or qualify an external operator.

## Local QA: Node.js 24

From provider-dashboard in this exact repository revision:
    npm run contract:smoke

This runs deterministic contract and security tests without provisioning any
external service or accounts. For interactive backend client testing:
    npm run contract:local

The process binds 127.0.0.1 on an ephemeral port and prints temporary local
fixture credentials to its private terminal. Do not send them through chat,
put them in source code, or enter them in the hosted dashboard. Set the printed
origin, key_id, secret and audience in your local environment as
XDPLAY_CONTRACT_ORIGIN, XDPLAY_CONTRACT_KEY_ID, XDPLAY_CONTRACT_SECRET and
XDPLAY_CONTRACT_AUDIENCE, respectively, then run:
    npm run contract:client

The client refuses non-loopback addresses. Each new fixture process generates
new credentials. End the process to revoke them. Do not tunnel or expose it to
a public network. The test signature domain is xdplay.contract.v2 and its
environment is contract-test, intentionally distinct from protected Core.
It is a client-format rehearsal, not a Core authentication implementation.

## API compatibility matrix

| Area | Contract fixture | Protected integration |
| --- | --- | --- |
| Authentication | Temporary HMAC test key, environment/audience and fresh nonce | Existing Core HMAC v2; separately issued credentials required |
| Session | Fixed synthetic JSON, no launch URL | Hosted native adapter acceptance still pending |
| Identity | Opaque sample player ID and fingerprint | Operator-scoped identity validation requires independent tests |
| Currency | Fixed immutable display snapshot | Verify currency, precision and rate snapshot against operator source |
| Reconciliation | Fixed mismatch example | Independently verified operator-owned evidence required |
| Invoice | Explicitly ineligible, no invoice | Qualified billing and finance acceptance required |
| Production | False; no activation route | Named staff, independent signoff and all release gates |

Download OpenAPI for the local fixture from Developer Portal V2. Its paths
/contract/v2/status, /contract/v2/session-example, and
/contract/v2/reconciliation-example are local only. All three are GET only.
No /contract/ endpoint is installed on the hosted Development server.

## Responsibilities and acceptance

WeTube owns authentication, player reference mapping, user wallet and account
records. XDPLAY owns game-provider configuration, display normalization,
usage evidence, reconciliation and qualified billing. No party should
interpret sample records or UI simulations as actual revenue or a receipt.
For the protected contract, review the existing Core /v1 OpenAPI source
(provider-dashboard/lib/docs.mjs), the V2 operator handoff, and the Beta 01
release record. They are separate from this fixture OpenAPI.

Before external testing: jointly approve an isolated protected sandbox
identity, a nonredeemable test dataset, server-to-server credential handling,
a test-only source evidence contract, supported game list and independent
acceptance criteria. No external endpoint or real operator credential is
provisioned by this package. Actual Cloudflare R2 recovery, hosted service
recovery, five-game adapter qualification, security/legal review and manual
release approval remain required. The Development production button stays
disabled; no automatic commercial activation is permitted.

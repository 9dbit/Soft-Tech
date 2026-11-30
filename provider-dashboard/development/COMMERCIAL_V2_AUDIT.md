# XDPLAY V2 initial audit and release boundaries (2026-11-30)

Scope: isolated development preview, synthetic nonredeemable test currency only.
No real wallet credentials, player records, purchase evidence, commercial invoice
issuance, production admission or native game activation. No WeTube changes.

## Verified repository/deployment inspection

All nine requested repositories were accessible. Provider Core is **not in main**
at 377c63d; it lives on separate provider/rebrand/development branches. Development
dashboard actual source commit: 9f0e7f2b6f3edc4d7a1a3ea4f302ba039580a333.
It is 22 commits ahead of d072609 (provider core head), and diverges from
5f4a2fb (provider rebrand; 23 ahead, 3 behind). Use the deployed development head
as this branch's base. Do not merge unrelated public marketing main.

| Railway project | Actual core/dashboard commit | Existing staged changes |
|---|---|---:|
| XDPLAY-Development | 9f0e7f2 | 0 |
| Soft-Tech (sandbox service) | a0ef528 | 24 |
| Soft-Tech-Preproduction | 5f4a2fb | 9 |
| Soft-Tech-Production | a0ef528 | 24 |

Native sources inspected at repository tree level: UNO demo 6977b2a,
Mahjong staging web c8cdd41, Skygate fa558fb, Legend demo 3aa6c1e,
Gachamon b6c4e7e. Actual game adapter conformance and full source audits remain pending.

## Existing reusable components and gaps

- Core schema: operators, keys, players, sessions, rounds, immutable ledger/audit,
  wallet operations, staff MFA and release signoffs. Existing migration must be additive.
- Core player id currently hashes operator + player ref + currency. Do not rewrite
  historical player/ledger keys. Future identity mapping must be currency independent.
- Core provides signed launch, session and wallet calls with HMAC v2 binding and
  nonce protection, wallet status before retry, durable operation journal, and
  production gate. The cached balance in seamless mode is not authoritative.
- Development is a passwordless, isolated sample workspace; SQLite persists session
  JSON until expiry. Finance sample profile is IDR-only with fixed monthly/session
  fees. Existing UI cannot import real evidence; preserve this boundary.
- Genesis evidence branch 7eb49c3 exposes protected settled round counts for fully
  reconciled complete signed sandbox statements, not stakes, returns, player
  identity, prices or purchase revenue. Its commercial_invoice_eligible is always false.
- Reference-wallet and qualification files exist; their production fitness is not
  established by deployment status. Review separately.
- Playground has virtual/source wallet modules. Agent-Frontend-Ui has its own
  frontend package. No changes to either or to native game repos in this checkpoint.

## Initial implementation decision

Add pure exact-rational currency conversion and hypothetical four-model fee
simulation in the existing development-only service; retain existing finance
workflow and gates. Currency versions are append-only within each sample workspace.
Rates are target minor units per transaction minor unit. No actual evidence or
invoice import/export, no live game launch, no authoritative balance.

Protected core integration, production finance approval, verified evidence,
identity migration, native SDK qualification, reconciliation, immutable
commercial invoices and backup/restore qualification require separate review.

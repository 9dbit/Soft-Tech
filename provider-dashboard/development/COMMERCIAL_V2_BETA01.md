# Beta 01 — internal synthetic contract qualification

This document establishes the **Internal Beta 01** acceptance scope for this
continuation. Earlier repository checkpoints ended at Alpha 04e; they did not
define a previously approved Beta 01 roadmap. This milestone brings the shared
display contract, independent synthetic wallet evidence, recovery checks and
Development browser checks into one reproducible, fail-closed qualification.

It is an internal engineering milestone. The Development dashboard continues to
use sample workspaces. The protected evidence listener remains an explicitly
enabled loopback test component. A passing manifest enables neither production
traffic nor commercial invoicing.

## Required evidence

Run the existing Node QA suites with `XDPLAY_QA_EXPORT=1`, run the Development
Playwright suite, then run the qualifier from `provider-dashboard`:

```sh
node scripts/beta01-qualification.mjs
```

Optional paths are `--artifact-root <directory>` and `--output <file>`.
The default output is `qa-artifacts/xdplay-beta01/qualification.json`.

| Required proof under `qa-artifacts` | Acceptance condition |
| --- | --- |
| `xdplay-evidence/signed-evidence-rehearsal.json` | Valid Ed25519 statement and report signatures; matching signer IDs, statement digest, operator, game, deployment and interval; the expected matched synthetic usage and `20000 TESTFEE` simulation. |
| `xdplay-reference/reference-integration-proof.json` | Independently stored reference wallet evidence; verified signatures and report binding; debit, credit and reversal receipts; four transactions, five operator ledger rows, matched reconciliation and balance `9200`; `16000 TESTFEE` simulation. |
| `xdplay-recovery/recovery-proof.json` | Fresh-path recovery after generated database copies were removed; two rounds, four provider ledger rows, four operator transactions and five operator ledger rows restored; integrity checks, replay protection, settlement/reversal retry idempotency and hourly schedule deduplication preserved. |
| `xdplay-offsite-tls/tls-object-storage-recovery-proof.json` | The same nonempty ledger recovery through encrypted archives in a local HTTPS storage fixture; certificate verification, untrusted-certificate rejection, cross-role credential denial and archive checksums pass. |
| `xdplay-v2/browser-proof.json` | Successful local Playwright interactions in desktop and mobile viewports for commercial configuration, identity, policies, reconciliation and the five-game display contract lab. |

The qualifier rejects missing, malformed, failed or inconsistent evidence. It
records the SHA-256 and byte length of each exact JSON file it validated. It
checks semantic results as well as boolean claims; for example, an empty wallet
ledger cannot qualify as a debit/credit/reversal recovery.

All proofs carry the same full `source_commit` and `source_tree_dirty: false`.
The exporter uses `GITHUB_SHA` when provided and checks it against the actual
Git HEAD; otherwise it uses HEAD. Git status includes untracked source files,
while generated QA artifacts are ignored. A dirty or uninspectable source tree
does not qualify. Local tests may export diagnostics while files are edited,
but those artifacts are explicitly marked dirty and cannot produce a passing
manifest. Run qualification again from the final clean checkout in CI.

The JSON manifest identifies `internal_contract_qualification: true` only after
all five evidence groups pass. A failed CLI rerun exits nonzero and removes an
earlier output at the selected destination, preventing a stale passing file
from representing the failed run. Tests may inject source metadata into private
temporary fixtures to exercise the validator; those fixtures are not release
evidence.

## What the milestone does not certify

The manifest keeps separate external qualifications at `not_qualified`:

- **Actual native game integration.** The five-game display lab validates the
  shared game-bound rendering contract. Native repository revisions, wrapper
  tests and actual hosted native sessions require their own source/execution
  evidence. The lab cannot attest them.
- **Protected hosted staging.** No public evidence gateway is created, and no
  local-only guard is removed. A hosted protected service needs its own
  identities, ingress and credential controls.
- **Cloudflare R2.** TLS storage is a loopback fixture using ephemeral test
  credentials. Its SigV4 checks reuse the existing signer and do not constitute
  independent AWS/R2 certification.
- **Railway volume-loss recovery.** The tests delete only generated temporary
  database files. They do not measure cloud restore time or destroy a deployed
  volume.

Production remains `locked`, and `commercial_invoice_eligible` remains false.
The existing production release gate remains authoritative for any future
production admission.

## Provenance and trust

Ed25519 signatures here prove internal artifact integrity and statement/report
consistency using ephemeral test keys. Public keys travel with the test proof;
they are not a production trust registry. Source stamps and SHA-256 receipts
make a CI run auditable, but do not turn a copied or manually edited JSON file
into independent operator evidence. Retain the associated successful CI run,
exact source commit and generated artifact bundle together.

The browser screenshots are produced by local Playwright in the QA environment.
They are not screenshots from TRADEVICEPC or proof of the deployed Railway
page. Any live deployment verification or live screenshot must name its own
source separately.

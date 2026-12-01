# Beta 01 release record

Recorded at **2026-12-01T04:28:46Z**. The [machine-readable record](BETA01_RELEASE_RECORD.json) preserves exact commits, runs, jobs, artifact SHA256 digests, proof fields, runtime/SDK hashes, generated-file hashes, and evidence retrieval methods.

**Internal Beta 01 evidence is consolidated. This record does not activate production, commercial invoicing, or a hosted deployment.** Every game is explicitly marked `live_deployment_tested: false`, `commercial: false`, and `commercial_invoice_eligible: false`.

## Tested game revisions

| Game | Exact tested commit | Successful CI run | Evidence artifact | Qualified scope |
| --- | --- | --- | --- | --- |
| UNO | [d88c3b89d02ed8aae5c3eb82ef575c1938601309](https://github.com/9dbit/uno-luck/commit/d88c3b89d02ed8aae5c3eb82ef575c1938601309) | [46558526367](https://github.com/9dbit/uno-luck/actions/runs/46558526367) | [15444591625](https://github.com/9dbit/uno-luck/actions/runs/46558526367/artifacts/15444591625) | Native adapter + synthetic wallet |
| Mahjong Wild | [88668e06ec93f9baf066ba0f73dee71e458ef253](https://github.com/9dbit/Mahjong-legend/commit/88668e06ec93f9baf066ba0f73dee71e458ef253) | [46558969010](https://github.com/9dbit/Mahjong-legend/actions/runs/46558969010) | [15445610439](https://github.com/9dbit/Mahjong-legend/actions/runs/46558969010/artifacts/15445610439) | Native adapter + synthetic wallet |
| Skygate | [b63d2155c201eedc33d03955a24b0614a946e2b3](https://github.com/9dbit/Skygate/commit/b63d2155c201eedc33d03955a24b0614a946e2b3) | [46560187282](https://github.com/9dbit/Skygate/actions/runs/46560187282) | [15446036206](https://github.com/9dbit/Skygate/actions/runs/46560187282/artifacts/15446036206) | Native adapter + synthetic wallet |
| Legend Ball X1000 | [431836efa9c0dfeb4e4e044abf82b6c036ee8a48](https://github.com/9dbit/Legend-Ball-X1000/commit/431836efa9c0dfeb4e4e044abf82b6c036ee8a48) | [46544923002](https://github.com/9dbit/Legend-Ball-X1000/actions/runs/46544923002) | [15437414698](https://github.com/9dbit/Legend-Ball-X1000/actions/runs/46544923002/artifacts/15437414698) | UI-only loopback harness |
| Gachamon | [7e1833587985f9c0df064d3d1a17e6493ffbbb7e](https://github.com/9dbit/gachamon/commit/7e1833587985f9c0df064d3d1a17e6493ffbbb7e) | [46545395942](https://github.com/9dbit/gachamon/actions/runs/46545395942) | [15437578146](https://github.com/9dbit/gachamon/actions/runs/46545395942/artifacts/15437578146) | UI-only loopback harness |

UNO, Mahjong, and Skygate exercise the actual native HTTP handler, authenticated session admission/binding, SQLite, and native engine against a **loopback synthetic wallet**. This is not hosted Provider Core-to-game qualification.

Legend Ball and Gachamon exercise their actual game UI through an isolated display-session harness. Their original proofs explicitly state `scope: local_native_ui` and `native_provider_connected: false`; they do not have authenticated Provider Core adapters in this qualification. The live/commercial false flags are release annotations for those two proofs, not fields retroactively inserted into the original artifacts.

Final regression results are UNO **69 Python + 3 Node**, Mahjong **58 Python + 3 Node**, Skygate **25 Node/native**, and **4 Node** each for Legend Ball and Gachamon. Browser cases include desktop/mobile currency rendering and rejection of invalid sessions. The three adapter suites also check original stake/settlement units, reload and legacy behavior; Skygate checks literal symbol text and expiry during animation with no subsequent native request.

## Core and shared SDK evidence

The tested code/SDK source is [Soft-Tech `7d6339453a07dbcb9efa86a4810a56c9d2a1c167`](https://github.com/9dbit/Soft-Tech/commit/7d6339453a07dbcb9efa86a4810a56c9d2a1c167), tree `e681d1383b6412d971466da7f3c5f4a04e2ca674`.

- [Synthetic preview run 46545008748](https://github.com/9dbit/Soft-Tech/actions/runs/46545008748) succeeded with Node test groups of **85, 34, and 10**, Development desktop/mobile browser QA, and a passing fail-closed internal qualifier.
- [Safeguards run 46545008778](https://github.com/9dbit/Soft-Tech/actions/runs/46545008778) succeeded with **96 tests**. Its unit fixture output is not hosted load, soak, or volume-loss evidence.
- [Internal qualification artifact 15437582746](https://github.com/9dbit/Soft-Tech/actions/runs/46545008748/artifacts/15437582746): ZIP SHA256 `96106609ad506b1fba91ff9858387bd67a3c2f6159ad038534cc40b16e346aca`.
- [Development browser artifact 15438627037](https://github.com/9dbit/Soft-Tech/actions/runs/46545008748/artifacts/15438627037): ZIP SHA256 `49fe8103e88f6fca66f38253fdb3d50a61641468f5ca9b0563b78adf73fe9a26`.

The JSON also records the signed-evidence rehearsal, independent reference-wallet evidence, local recovery and local TLS-storage recovery artifacts. Core statement/report signatures use ephemeral test Ed25519 keys; they are not production trust-registry certification. The original internal qualification manifest and its external-gate semantics are unchanged.

## Provenance and screenshots

The three native proofs were parsed in full from their exact successful job's `XDPLAY_PROOF` line. They began with clean source. UNO remained clean; Mahjong produced **140** and Skygate **48** explicitly recorded generated files. Their truthful post-build dirty flags and individual generated-file SHA256s are retained. Their browser proof JSONs have source/hash bindings, not separate digital signatures.

Legend Ball/Gachamon artifact proofs and screenshots were inspected by their integration agent before workspace replacement. Consolidation independently rechecked the exact refs, successful CI commits, PASS markers, artifact archive digests, and committed proof writers; it does not claim a fresh extraction of those ZIPs. The core qualifier's passed CLI summary and archive digest were independently verified; the complete qualifier ZIP was likewise not freshly extracted during consolidation.

Screenshots originate from **GitHub Actions Playwright/Chromium loading the exact source through loopback QA servers**, not TradevicePC or the deployed Railway page. Native screenshot review confirmed UNO wallet/plus spacing and full-opacity celebrations, Mahjong's positive settled win, and Skygate's mobile unavailable-ante label. Guaranteed-positive UNO/Mahjong scenarios are explicitly labeled native-engine replay fixtures; they do not qualify RNG distribution.

## Pending external gates

- Authenticated Provider Core adapters and end-to-end evidence for Legend Ball and Gachamon.
- Protected hosted staging across Core and native games.
- Actual Cloudflare R2 recovery and real Railway volume-loss recovery.
- Live Development deployment success and source-identified browser smoke.
- Separate production, commercial, live-wallet and RNG qualification where required.

**Development deployment is pending as of this record.** The staged source is `7d6339453a07dbcb9efa86a4810a56c9d2a1c167`; no successful deployment or matching live build was observed for consolidation. No older build is accepted as Beta 01.

## Publication boundary

This publication adds only `BETA01_RELEASE_RECORD.json` and `BETA01_RELEASE_RECORD.md` under `provider-dashboard/development/`, using `7d6339453a07dbcb9efa86a4810a56c9d2a1c167` as the expected parent. It changes no runtime, wallet, infrastructure, or release-activation code. The successful execution evidence remains bound to the exact tested revisions above.

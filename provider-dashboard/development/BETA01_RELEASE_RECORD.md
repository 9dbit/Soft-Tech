# Beta 01 release record

Originally recorded at **2026-12-01T04:28:46Z**; updated at **2026-12-01T05:37:58Z**. The [machine-readable record](BETA01_RELEASE_RECORD.json) preserves exact commits, runs, jobs, artifact SHA256 digests, proof fields, runtime/SDK hashes, generated-file hashes, and evidence retrieval methods.

**Internal Beta 01 evidence is consolidated, and the Development deployment and authenticated HTTP smoke have passed.** Every native game remains explicitly marked `live_deployment_tested: false`, `commercial: false`, and `commercial_invoice_eligible: false`. The live Development observations cover the dashboard and synthetic session API; no live native game was launched.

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
- Live Development visual browser smoke against the source-identified deployed build; deployment and authenticated synthetic HTTP smoke have passed.
- Separate production, commercial, live-wallet and RNG qualification where required.

No older build is accepted as Beta 01. The successful Development deployment and its precise source relationship are recorded below.

## Observed Development deployment and HTTP smoke

The [Development dashboard](https://xdplay-dashboard-development-development.up.railway.app/) has a deployment observed **SUCCESS**, created at **2026-12-01T04:59:14.513Z** and updated at **04:59:32.752Z**. Its actual deployed commit is [`004768fb3a9d53d878724a321a41d96ed33938b9`](https://github.com/9dbit/Soft-Tech/commit/004768fb3a9d53d878724a321a41d96ed33938b9). Railway configuration still names tested `7d633945`; deployment metadata and [live health](https://xdplay-dashboard-development-development.up.railway.app/health) identify the actual `004768fb` build.

Independent GitHub verification confirmed that `004768fb` is the direct child of tested `7d633945` and [changes only the two release-record documents](https://github.com/9dbit/Soft-Tech/compare/7d6339453a07dbcb9efa86a4810a56c9d2a1c167...004768fb3a9d53d878724a321a41d96ed33938b9). All runtime files are identical. External reads of `/sdk/game-display.mjs`, `/sdk/currency-display.mjs`, and `/display-lab.js` also matched the tested source exactly; their Git blob IDs and content lengths are retained in the JSON.

The task owner observed successful external HTTP reads from an authorized endpoint, plus the Railway health/container logs. `/health` reported `ok: true`, `environment: development`, `data_mode: sample`, `milestone: beta01-internal`, `production_enabled: false`, and deployed source `004768fb`. The root URL returned the correct Development HTML.

A bounded PowerShell HTTP smoke at **2026-12-01T05:35:28.0344688Z** verified an unauthenticated **401**, successful authenticated login, Development mode with Commercial V2 enabled, all five expected game IDs, **five distinct synthetic sessions** with shared player identity and fingerprint, and completed logout. The observed outcome fields are preserved in the JSON; device and infrastructure identifiers and the authenticated role value are omitted from the published record. It explicitly reported `synthetic_only: true`, `live_game_launch: false`, `production_enabled: false`, `commercial_invoice_eligible: false`, and `browser_rendering_tested: false`. No separate browser or filesystem artifact was created for this HTTP smoke.

**Hosted visual browser smoke remains unverified.** The browser extension lacked its originating context; a prior Hekaton open returned `OPERATION_UNCERTAIN`, and the later tab list contained no XDPLAY tab. The uncertain action was not replayed. The authorized external HTTP reads supplied these observations, while the screenshots cited above remain CI loopback captures.

## Publication boundary

This update changes only `BETA01_RELEASE_RECORD.json` and `BETA01_RELEASE_RECORD.md` under `provider-dashboard/development/`, with deployed `004768fb3a9d53d878724a321a41d96ed33938b9` as its direct parent. It is published on isolated branch `docs/xdplay-beta01-live-development-record-20261201` with `[skip ci]`. The deployed feature branch `feat/xdplay-commercial-v2-sandbox-20261130` remains at `004768fb`; this documentation revision is not claimed to be deployed. No runtime, wallet, infrastructure, deployment configuration, or release-activation code changes, and this publication requests no deployment. The execution evidence remains bound to the exact tested revisions above.

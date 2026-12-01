# XDPLAY branding and namespace migration — 2026-12-01

## Outcome

The remaining Mahjong branding build gate passed, the GitHub repository and four Railway projects were renamed, and both preview applications were successfully rebuilt from the canonical repository `9dbit/XDPLAY`.

The Development application's observed milestone remains **beta01-internal**, with sample data and `production_enabled: false`. This record closes the branding and namespace work described here; it does not assert commercial production or broader Beta 02 qualification.

## Namespace changes

| Previous name | Verified current name |
| --- | --- |
| 9dbit/Soft-Tech | [9dbit/XDPLAY](https://github.com/9dbit/XDPLAY) |
| Soft-Tech | XDPLAY |
| Soft-Tech-Preproduction | XDPLAY-Preproduction |
| Soft-Tech-Production | XDPLAY-Production |
| Soft-Tech-Game-Studio-Staging | XDPLAY-Game-Studio-Staging |

The repository rename was verified at **2026-12-01T11:35:35Z / 18:35:35 WIB**. The project renames were applied and verified sequentially from **11:36:02Z through 11:36:10Z / 18:36 WIB**.

The GitHub repository identity, public visibility, and default branch `main` were preserved. Before-and-after comparisons for each Railway project preserved project identity, service identities and names, environment identities and names, visibility, and PR-environment settings. Existing public domains remained unchanged.

A targeted workflow review fetched 53 workflow paths across seven exact source refs (51 unique file contents). It found no reusable action/workflow reference to `9dbit/Soft-Tech` and no old-name `github.repository` or `GITHUB_REPOSITORY` identity guard. An explicit local checkout path `repos/Soft-Tech` and matching path check remain internally consistent. This review did not claim to enumerate all external consumers.

## Canonical preview source migration

Both preview services initially retained the old Railway `source.repo` string after the repository rename. Each was then updated through its own clean environment patch.

Each reviewed patch contained **exactly one change**:

`source.repo: 9dbit/Soft-Tech -> 9dbit/XDPLAY`

The existing branch and exact commit pin were retained. Both resulting deployments completed successfully. This verifies an actual build/deployment from the canonical repository, beyond the availability of GitHub's old-name redirect.

### Development Dashboard

- Live URL: https://xdplay-dashboard-development-development.up.railway.app/
- Source repository: `9dbit/XDPLAY`
- Branch: `feat/xdplay-commercial-v2-sandbox-20261130`
- Exact source: [449de4fe3a7c7d08a5c98db84addcfc1854538cd](https://github.com/9dbit/XDPLAY/commit/449de4fe3a7c7d08a5c98db84addcfc1854538cd)
- [Commercial V2 sandbox QA 46635411365](https://github.com/9dbit/XDPLAY/actions/runs/46635411365): **SUCCESS**
- [Safeguards 46635410970](https://github.com/9dbit/XDPLAY/actions/runs/46635410970): **SUCCESS**
- Canonical-source deployment: **SUCCESS**, updated **2026-12-01T11:38:31.346Z / 18:38:31 WIB**
- Final service state: **live**, with no pending changes in this environment.

A fresh external [health read](https://xdplay-dashboard-development-development.up.railway.app/health) after the new deployment returned:

```json
{
  "ok": true,
  "app": "xdplay-dashboard-development",
  "environment": "development",
  "data_mode": "sample",
  "milestone": "beta01-internal",
  "production_enabled": false,
  "source_commit": "449de4fe3a7c7d08a5c98db84addcfc1854538cd"
}
```

### Universal Game Studio

- Live URL: https://game-studio-web-staging.up.railway.app/
- Source repository: `9dbit/XDPLAY`
- Branch: `feat/universal-game-studio-v1-20261111`
- Exact source: [9091b7089d2aee914086db50aef41255da0ea0a2](https://github.com/9dbit/XDPLAY/commit/9091b7089d2aee914086db50aef41255da0ea0a2)
- [CI 46635601075](https://github.com/9dbit/XDPLAY/actions/runs/46635601075): **SUCCESS**
- [CI 46635609516](https://github.com/9dbit/XDPLAY/actions/runs/46635609516): **SUCCESS**
- Canonical-source deployment: **SUCCESS**, updated **2026-12-01T11:59:01.408Z / 18:59:01 WIB**
- Final service state: **live**, with no pending changes in this environment.

A fresh external HTTP read returned the title **XDPLAY | Universal Game Studio (Staging)** and description **Isolated XDPLAY Universal Game Studio V1 staging preview.**

These external observations were HTTP checks through the authorized project workstation. They do not constitute hosted browser-rendering screenshots.

## Mahjong build correction and qualification

The first branding change, `74f84a9b64e5e9afe96cbf771ef8fe2181891fc9`, failed at the immutable v085 compiler because the reviewed HTML branding changed a source hash pinned in `tools/runtime_v085_edits.json`. The failing run was [46635935148](https://github.com/9dbit/Mahjong-legend/actions/runs/46635935148).

The correction [c69d963ca11dfdf95d1107862564502bf3d4d476](https://github.com/9dbit/Mahjong-legend/commit/c69d963ca11dfdf95d1107862564502bf3d4d476) updated only the two reviewed source/target digest values. Integrity verification remains enabled. The old input and transformed output matched their prior pins, and the new input/output differed only by the reviewed branding replacements.

| Evidence | Result |
| --- | --- |
| Branch | `feat/xdplay-v2-native-beta01-20261201` |
| Exact source | `c69d963ca11dfdf95d1107862564502bf3d4d476` |
| [Workflow 46636364710](https://github.com/9dbit/Mahjong-legend/actions/runs/46636364710) | SUCCESS |
| [Job 142603787422](https://github.com/9dbit/Mahjong-legend/actions/runs/46636364710/job/142603787422) | All steps passed |
| Completed | 2026-12-01T11:27:46Z / 18:27:46 WIB |
| Regression checks | 58 Python and 3 Node tests passed |
| Full runtime build | Passed, including the previously failing immutable transformation |
| Browser checks | Native desktop/mobile HUD, settled winning replay, legacy mode, malformed-V2 rejection passed |
| [Artifact 15480159500](https://github.com/9dbit/Mahjong-legend/actions/runs/46636364710/artifacts/15480159500) | `xdplay-beta01-mahjong-wild`, 4,512,625 bytes |

Artifact digest reported by GitHub:

```text
sha256:46b9e7f7d30786a8f02fd07f99a340c6e196adf9a08c6c26ff8c0ddc480fe3ca
```

The proof identifies a clean source tree before the build, 140 expected generated changes after the build, the actual native renderer and HTTP handler, SQLite and engine, and a loopback synthetic-wallet fixture. Malformed V2 was rejected before wallet access, with zero wallet calls. The settled winning case replays a verified native-generated outcome; it is not RNG-distribution qualification.

The proof explicitly retains `live_deployment_tested: false` and `commercial_invoice_eligible: false`. No live native Mahjong deployment was performed in this work.

### Screenshot provenance

Actual desktop/mobile/settled-winning JPEGs were recovered from this successful job's screenshot log chunks and visually inspected. The mobile view shows balance **Rp999.900** and bet **Rp100**. The settled winning desktop view shows **MENANG Rp100**.

These screenshots were captured by the **GitHub Actions browser running the native game against the loopback fixture**. They are not workstation desktop screenshots and not live Railway screenshots.

They show gameplay after the splash. Startup branding was verified separately in the tested [HTML source](https://github.com/9dbit/Mahjong-legend/blob/c69d963ca11dfdf95d1107862564502bf3d4d476/web/index.html) and its [XDPLAY logo asset](https://github.com/9dbit/Mahjong-legend/blob/c69d963ca11dfdf95d1107862564502bf3d4d476/web/assets/reel-v083/xdplay-logo.svg); the screenshots themselves do not demonstrate the startup logo.

## Existing production/preproduction patches

| Project | Environment | Source changes | Variable changes | Deploy changes | Total |
| --- | --- | ---: | ---: | ---: | ---: |
| XDPLAY | production | 9 | 15 | 0 | 24 |
| XDPLAY-Preproduction | preproduction | 0 | 8 | 1 | 9 |
| XDPLAY-Production | production | 9 | 15 | 0 | 24 |
| **Total** | | **18** | **38** | **1** | **57** |

A final audit after the preview redeployments found all three legacy patches still **STAGED**, with the same identities, counts, and November 9–10 update timestamps. None was applied or reverted.

The name-only project mutations and two isolated preview source changes did not migrate these legacy production/preproduction source aliases. Their pending configuration remains separately reviewable.

## Release boundaries and historical records

The [historical Beta 01 release record](https://github.com/9dbit/XDPLAY/blob/docs/xdplay-beta01-live-development-record-20261201/provider-dashboard/development/BETA01_RELEASE_RECORD.md) retains its original tested source, proof, and deployment bindings. This document is an additional migration record rather than a rewrite of that historical evidence.

Compatibility identifiers and wire protocol names remain preserved. No credentials, database contents, DNS records, wallet settlement logic, or production-activation flags were changed by this migration.

Hosted Core-to-game qualification, actual R2 and cloud-volume-loss recovery, and commercial activation remain separate release gates. Successful fixture CI, namespace migration, and preview deployments do not imply those gates have passed.

This documentation is published on an isolated documentation branch with `[skip ci]`. It requests no deployment.

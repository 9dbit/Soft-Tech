# XDPLAY namespace migration

## Canonical brand and scope
XDPLAY is the product brand; xd-play.com is the public domain.
Private package metadata: xdplay-portal, xdplay-provider-core,
xdplay-reference-wallet. Containers identify XDPLAY as vendor.
The approved XDPLAY logo assets are reused from prior rebrand branches.

This is a source-level brand consolidation, not an engine or infrastructure
migration. The older marketing tree in this consolidated V2 branch is not
the currently deployed public website. Do not deploy it over the current
public site or replace its active launcher catalog. Only the isolated
Development dashboard is a candidate for this branch's preview deployment.

## Infrastructure inventory (2026-12-01)
| Existing project | Proposed display name | Pending config changes |
| --- | --- | ---: |
| XDPLAY-Development | XDPLAY-Development | 0 |
| Soft-Tech | XDPLAY-Sandbox (proposed) | 24 |
| Soft-Tech-Game-Studio-Staging | XDPLAY-Game-Studio-Staging | 0 |
| Soft-Tech-Preproduction | XDPLAY-Preproduction | 9 |
| Soft-Tech-Production | XDPLAY-Production | 24 |

The Soft-Tech project has an environment named production and hosts the
public site. Its proposed name is not proof of isolation. No service rename
or staged change acceptance is included in this checkpoint. Preserve all
existing project, service, environment and volume IDs. Do not apply the
57 unrelated staged changes as part of naming work.

## Repository and service names
Current canonical repository path: 9dbit/Soft-Tech, ID 1438836380.
Proposed: 9dbit/XDPLAY. Retain history and permissions; no duplicate repo.
Before rename verify CI cross-repo references, Git remotes, source links
and GitHub App access. Redirects alone do not prove deployment continuity.
Individual game repository names stay unchanged.

Proposed service naming after dependency review:
- soft-tech-web -> xdplay-web
- soft-tech-v5-preview -> xdplay-v5-preview
- softtech-sandbox-wallet -> xdplay-sandbox-wallet
- softtech-engine-{uno,mahjong,skygate} -> xdplay-engine-{uno,mahjong,skygate}
- softtech-preprod-{core,wallet,uno,mahjong,skygate,qualification} -> xdplay-preprod-{core,wallet,uno,mahjong,skygate,qualification}
- softtech-prod-{core,wallet,uno,mahjong,skygate} -> xdplay-prod-{core,wallet,uno,mahjong,skygate}
- game-studio-web -> xdplay-game-studio-web

Service renames are project-wide and may affect internal hostnames,
templated references, monitoring and allowlists. Review these dependencies
before mutation. Preserve all public domains, backup prefixes, persistent
database identities, deployed source pins and credentials.

## Intentional legacy identifiers
X-SoftTech-* headers, softtech.v1/softtech.v2/softtech.wallet.v2 signing
domains, SOFTTECH_* configuration names, health app/service identifiers,
persisted database IDs and paths, historical evidence and existing domain
references are compatibility identifiers. Do not globally replace them.
A separate versioned protocol migration requires independent client tests;
do not silently change signed bytes or accepted credentials.

No change to wallet operation, production admission or protected runtime
authorization. Production remains locked. Individual game repositories,
WeTube and existing hosted preproduction/production configurations are not
modified by this source checkpoint.

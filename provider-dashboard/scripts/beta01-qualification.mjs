import {createHash, randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {closeSync, constants, fstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {evidenceDigest, evidenceKeyId, verifyEvidence} from '../sdk/evidence-signature.mjs';

const HEX40 = /^[0-9a-f]{40}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const fail = code => { throw new Error(code); };
const requireProof = (ok, code) => { if (!ok) fail(code); };
const positive = value => Number.isSafeInteger(value) && value > 0;
const empty = value => Array.isArray(value) && value.length === 0;
const files = Object.freeze({
  signed_evidence: 'xdplay-evidence/signed-evidence-rehearsal.json',
  reference_wallet: 'xdplay-reference/reference-integration-proof.json',
  local_recovery: 'xdplay-recovery/recovery-proof.json',
  tls_recovery: 'xdplay-offsite-tls/tls-object-storage-recovery-proof.json',
  browser: 'xdplay-v2/browser-proof.json'
});

export function resolveSourceProvenance({env = process.env, cwd = fileURLToPath(new URL('../..', import.meta.url))} = {}) {
  const options = {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']};
  let head, dirty = true;
  try { head = execFileSync('git', ['rev-parse', 'HEAD'], options).trim(); } catch {}
  const source = env.GITHUB_SHA || head;
  requireProof(typeof source === 'string' && HEX40.test(source), 'INVALID_SOURCE_COMMIT');
  requireProof(!head || source === head, 'SOURCE_COMMIT_HEAD_MISMATCH');
  if (head) {
    try { dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], options).trim() !== ''; } catch {}
  }
  return {source_commit: source, source_tree_dirty: dirty};
}
export function resolveSourceCommit(options) { return resolveSourceProvenance(options).source_commit; }

function loadProof(root, id, sourceCommit) {
  const relative = files[id];
  let fd, bytes;
  try {
    fd = openSync(join(root, relative), constants.O_RDONLY | constants.O_NOFOLLOW);
    const stat = fstatSync(fd);
    requireProof(stat.isFile() && stat.size > 0 && stat.size <= 2 * 1024 * 1024, 'INVALID_EVIDENCE_FILE:' + id);
    bytes = readFileSync(fd);
    requireProof(bytes.length === stat.size, 'EVIDENCE_CHANGED_DURING_READ:' + id);
  } catch (error) {
    if (error.code === 'ENOENT') fail('MISSING_EVIDENCE:' + id);
    throw error;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  let data;
  try { data = JSON.parse(bytes.toString('utf8')); } catch { fail('INVALID_EVIDENCE_JSON:' + id); }
  requireProof(data && typeof data === 'object' && !Array.isArray(data), 'INVALID_EVIDENCE_JSON:' + id);
  requireProof(data.source_commit === sourceCommit, 'EVIDENCE_SOURCE_MISMATCH:' + id);
  requireProof(data.source_tree_dirty === false, 'EVIDENCE_SOURCE_TREE_DIRTY:' + id);
  return {data, receipt: {id, path: relative, source_commit: sourceCommit, bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex')}};
}

function signedEvidence(data, {id, operator, feeMinor, reversed}) {
  const code = 'SIGNED_EVIDENCE_INVALID:' + id;
  const statement = data.statement?.payload, reportEnvelope = data.signed_report?.payload;
  requireProof(statement && reportEnvelope, code);
  requireProof(verifyEvidence('XDPLAY_SYNTHETIC_OPERATOR_V1', statement, data.statement.signature, data.operator_public_key), 'INVALID_STATEMENT_SIGNATURE:' + id);
  requireProof(verifyEvidence('XDPLAY_SYNTHETIC_REPORT_V1', reportEnvelope, data.signed_report.signature, data.report_public_key), 'INVALID_REPORT_SIGNATURE:' + id);
  requireProof(statement.key_id === evidenceKeyId(data.operator_public_key) && reportEnvelope.key_id === evidenceKeyId(data.report_public_key), code);
  const report = reportEnvelope.report;
  requireProof(statement.version === 1 && reportEnvelope.version === 1 && statement.environment === 'sandbox' && reportEnvelope.environment === 'sandbox' &&
    statement.synthetic_only === true && reportEnvelope.synthetic_only === true && statement.complete === true &&
    statement.operator_id === operator && reportEnvelope.operator_id === operator && report?.operator_id === operator &&
    statement.game_id === 'uno-luck' && report.game_id === statement.game_id &&
    typeof statement.deployment_id === 'string' && statement.deployment_id.length > 0 && reportEnvelope.deployment_id === statement.deployment_id &&
    report.statement_id === evidenceDigest(statement) && report.period_start === statement.period_start && report.period_end === statement.period_end &&
    report.synthetic_only === true && report.commercial_invoice_eligible === false && reportEnvelope.commercial_invoice_eligible === false &&
    report.status === 'matched' && report.complete === true && empty(report.issues) && report.open_disputes === 0 &&
    report.matched_count === 2 && report.simulation_candidate_count === 1, code);
  requireProof(Array.isArray(statement.rows) && statement.rows.length === (reversed ? 3 : 2) &&
    statement.rows.filter(r => r.kind === 'access' && r.state === 'completed').length === 1 &&
    statement.rows.filter(r => r.kind === 'round' && r.state === 'completed' && r.gross_minor === '1000' && r.returns_minor === '200').length === 1 &&
    (!reversed || statement.rows.filter(r => r.kind === 'round' && r.state === 'reversed' && r.gross_minor === '300' && r.returns_minor === '300').length === 1), code);
  requireProof(Array.isArray(report.simulated_fee_by_policy) && report.simulated_fee_by_policy.length === 1 &&
    report.simulated_fee_by_policy[0].fee_minor === feeMinor && report.simulated_fee_by_policy[0].currency === 'TESTFEE' &&
    report.simulated_fee_by_policy[0].count === 1, code);
  return {id, passed: true, statement_signature_verified: true, report_signature_verified: true,
    statement_report_binding_verified: true, matched_rows: report.matched_count, simulated_fee_minor: feeMinor, fee_currency: 'TESTFEE'};
}

function restoredLedgers(data, id) {
  const code = 'RECOVERY_EVIDENCE_INVALID:' + id;
  requireProof(data.provider_rounds_restored === 2 && data.provider_ledger_rows_restored === 4 && data.operator_transactions_restored === 4 &&
    data.operator_ledger_rows_restored === 5 && data.reference_balance_minor === '9200' &&
    data.settlement_and_reversal_retry_idempotent === true && data.replay_preserved === true &&
    data.provider_integrity === 'ok' && data.wallet_integrity === 'ok' && data.commercial_invoice_eligible === false, code);
}

function archives(data, walletPrefix, id) {
  const provider = data.provider_archive_sha256, operator = data[walletPrefix + '_archive_sha256'];
  requireProof(typeof provider === 'string' && HEX64.test(provider) && typeof operator === 'string' && HEX64.test(operator) && provider !== operator &&
    positive(data.provider_archive_bytes) && positive(data[walletPrefix + '_archive_bytes']), 'ARCHIVE_EVIDENCE_INVALID:' + id);
}

/** Validate exported internal QA artifacts. This is not a production release gate. */
export function qualifyBeta01({artifactRoot = resolve('qa-artifacts'), sourceCommit, sourceTreeDirty, generatedAt = new Date().toISOString()} = {}) {
  if (sourceCommit === undefined || sourceTreeDirty === undefined) {
    const provenance = resolveSourceProvenance();
    sourceCommit ??= provenance.source_commit;
    sourceTreeDirty ??= provenance.source_tree_dirty;
  }
  requireProof(typeof sourceCommit === 'string' && HEX40.test(sourceCommit), 'INVALID_SOURCE_COMMIT');
  requireProof(sourceTreeDirty === false, 'SOURCE_TREE_DIRTY');
  requireProof(typeof generatedAt === 'string' && Number.isFinite(Date.parse(generatedAt)), 'INVALID_GENERATED_AT');
  const loaded = Object.fromEntries(Object.keys(files).map(id => [id, loadProof(artifactRoot, id, sourceCommit)]));
  const get = id => loaded[id].data;
  const checks = [signedEvidence(get('signed_evidence'), {id: 'signed_evidence', operator: 'op_v2test_alpha', feeMinor: '20000', reversed: false}),
    signedEvidence(get('reference_wallet'), {id: 'reference_wallet', operator: 'op_v2test_refalpha', feeMinor: '16000', reversed: true})];
  const reference = get('reference_wallet'), reconciliation = reference.reference_reconciliation;
  requireProof(reference.separate_databases === true && reference.reference_balance_minor === '9200' && reconciliation?.status === 'matched' &&
    reconciliation.operator_id === 'op_v2test_refalpha' && reconciliation.accounts === 1 && reconciliation.transactions === 4 &&
    reconciliation.ledger_entries === 5 && empty(reconciliation.errors), 'REFERENCE_WALLET_EVIDENCE_INVALID');
  const local = get('local_recovery');
  restoredLedgers(local, 'local_recovery'); archives(local, 'wallet', 'local_recovery');
  requireProof(local.scope === 'local isolated reference QA; synthetic nonredeemable currency' && local.original_test_database_copies_removed === true &&
    Number.isSafeInteger(local.protected_tables_restored) && local.protected_tables_restored >= 16 &&
    local.scheduled_checks_before_loss === 2 && local.scheduled_checks_after_restore === 3 && local.wallet_reconciliation === 'matched' &&
    local.wrong_archive_key_rejected === true && local.production_volume_loss_tested === false && local.production_rto_measured === false &&
    Number.isSafeInteger(local.local_recovery_elapsed_ms) && local.local_recovery_elapsed_ms >= 0, 'LOCAL_RECOVERY_EVIDENCE_INVALID');
  checks.push({id: 'local_recovery', passed: true, nonempty_independent_ledgers_restored: true, replay_and_retry_idempotency_verified: true,
    hourly_schedule_dedupe_preserved: true, scope: 'local_test_databases'});
  const tls = get('tls_recovery');
  restoredLedgers(tls, 'tls_recovery'); archives(tls, 'operator', 'tls_recovery');
  requireProof(tls.scope === 'local synthetic TLS S3 fixture, not an external cloud service' && tls.tls_verified === true &&
    tls.untrusted_certificate_rejected === true && tls.cross_role_storage_credential_denied === true && tls.encrypted_archive_checksums_verified === true &&
    tls.local_archive_copies_removed_before_download === true && tls.independent_databases_restored === true && tls.provider_identity_preserved === true &&
    tls.reference_reconciliation === 'matched' && tls.actual_cloudflare_r2_tested === false && tls.railway_volume_loss_tested === false &&
    tls.storage_requests?.puts === 2 && tls.storage_requests.gets === 2 && tls.storage_requests.authenticated === 4 && tls.storage_requests.denied === 1,
    'TLS_RECOVERY_EVIDENCE_INVALID');
  checks.push({id: 'tls_recovery', passed: true, verified_tls_and_scoped_credentials: true, nonempty_independent_ledgers_restored: true,
    scope: 'local_https_object_storage_fixture'});
  const browser = get('browser'), pages = ['commercial', 'identity', 'policies', 'reconciliation', 'display_lab'];
  requireProof(browser.schema_version === 1 && browser.scope === 'local_browser_qa' && browser.passed === true && browser.five_game_display_contracts === true &&
    Array.isArray(browser.viewports) && browser.viewports.length === 2 && ['desktop', 'mobile'].every(v => browser.viewports.includes(v)) &&
    Array.isArray(browser.pages) && new Set(browser.pages).size === browser.pages.length && pages.every(p => browser.pages.includes(p)), 'BROWSER_EVIDENCE_INVALID');
  checks.push({id: 'browser', passed: true, viewports: ['desktop', 'mobile'], pages, five_game_display_contracts: true, scope: 'development_display_lab'});
  return {schema_version: 1, milestone: 'Beta 01', scope: 'internal_synthetic_contract_qualification', passed: true,
    source_commit: sourceCommit, source_tree_dirty: false, generated_at: new Date(generatedAt).toISOString(), internal_contract_qualification: true,
    production_enabled: false, commercial_invoice_eligible: false, checks, evidence: Object.values(loaded).map(item => item.receipt),
    qualification_boundaries: {
      actual_native_game_integration: {status: 'not_qualified', reason: 'Display lab contracts do not attest native repositories or hosted native game sessions; use separate source and execution evidence.'},
      protected_hosted_staging: {status: 'not_qualified', reason: 'Protected evidence gateway remains restricted to explicit loopback tests.'},
      actual_cloudflare_r2: {status: 'not_qualified', reason: 'HTTPS recovery uses a local object-storage fixture.'},
      railway_volume_loss: {status: 'not_qualified', reason: 'Only generated temporary test databases were removed and restored.'},
      production: {status: 'locked', reason: 'This internal milestone does not activate a production release or commercial invoicing.'}
    }};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let artifactRoot = resolve('qa-artifacts'), output, temporary;
  try {
    const args = process.argv.slice(2);
    for (let i = 0; i < args.length; i += 2) {
      requireProof(['--artifact-root', '--output'].includes(args[i]) && typeof args[i + 1] === 'string', 'INVALID_ARGUMENTS');
      if (args[i] === '--artifact-root') artifactRoot = resolve(args[i + 1]);
      else output = resolve(args[i + 1]);
    }
    output ??= join(artifactRoot, 'xdplay-beta01', 'qualification.json');
    const qualification = qualifyBeta01({artifactRoot});
    mkdirSync(dirname(output), {recursive: true});
    temporary = output + '.' + randomUUID() + '.tmp';
    writeFileSync(temporary, JSON.stringify(qualification, null, 2) + '\n', {flag: 'wx', mode: 0o600});
    renameSync(temporary, output);
    console.log(JSON.stringify({passed: true, milestone: qualification.milestone, source_commit: qualification.source_commit, output,
      internal_contract_qualification: true, production_enabled: false}));
  } catch (error) {
    if (temporary) rmSync(temporary, {force: true});
    if (output) rmSync(output, {force: true}); // A failed rerun must not leave an earlier passing manifest.
    console.error('BETA01_QUALIFICATION_FAILED: ' + error.message);
    process.exitCode = 1;
  }
}

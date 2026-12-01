import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, generateKeyPairSync} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {qualifyBeta01, resolveSourceCommit, resolveSourceProvenance} from '../scripts/beta01-qualification.mjs';
import {evidenceKeyId, signEvidence} from '../sdk/evidence-signature.mjs';

const directory = mkdtempSync(join(tmpdir(), 'xdplay-beta01-validator-'));
const sourceCommit = resolveSourceCommit();
const generatedAt = '2026-12-01T00:00:00.000Z';
const script = fileURLToPath(new URL('../scripts/beta01-qualification.mjs', import.meta.url));
const paths = ['xdplay-evidence/signed-evidence-rehearsal.json', 'xdplay-reference/reference-integration-proof.json',
  'xdplay-recovery/recovery-proof.json', 'xdplay-offsite-tls/tls-object-storage-recovery-proof.json', 'xdplay-v2/browser-proof.json'];
let baseline;
before(() => {
  // Use the actual existing exporters so the gate is tested against their
  // real signatures, report bindings and recovery schemas, not a second schema.
  const env = {...process.env, XDPLAY_QA_EXPORT: '1', GITHUB_SHA: sourceCommit};
  delete env.NODE_TEST_CONTEXT; // Start a separate test runner, not an inherited worker.
  const result = spawnSync(process.execPath, ['--test', fileURLToPath(new URL('./evidence-v2-test.test.mjs', import.meta.url)),
    fileURLToPath(new URL('./reference-evidence-v2.test.mjs', import.meta.url))], {
    cwd: directory, env, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  baseline = join(directory, 'qa-artifacts');
  // The browser claim is a parser fixture only. The separate Playwright suite
  // produces the real proof required by CI. It is never copied outside tmpdir.
  mkdirSync(join(baseline, 'xdplay-v2'), {recursive: true});
  writeFileSync(join(baseline, paths[4]), JSON.stringify({schema_version: 1, scope: 'local_browser_qa', passed: true,
    source_commit: sourceCommit, source_tree_dirty: false, viewports: ['desktop', 'mobile'], five_game_display_contracts: true,
    pages: ['commercial', 'identity', 'policies', 'reconciliation', 'display_lab']}));
  // Simulate clean source for parser unit tests even while developing locally.
  // Actual exporters retain dirty=true; the CLI refuses to qualify that source.
  for (const relative of paths.slice(0, 4)) edit(baseline, relative, data => { data.source_tree_dirty = false; });
});
after(() => rmSync(directory, {recursive: true, force: true}));

function fixture(t) {
  const root = mkdtempSync(join(directory, 'case-'));
  cpSync(baseline, root, {recursive: true});
  t.after(() => rmSync(root, {recursive: true, force: true}));
  return root;
}
function edit(root, relative, fn) {
  const path = join(root, relative), data = JSON.parse(readFileSync(path, 'utf8'));
  fn(data); writeFileSync(path, JSON.stringify(data));
}
const qualify = artifactRoot => qualifyBeta01({artifactRoot, sourceCommit, sourceTreeDirty: false, generatedAt});

test('complete current-commit evidence produces a digest-bound internal qualification without promoting external gates', t => {
  const root = fixture(t), report = qualify(root);
  assert.equal(report.passed, true); assert.equal(report.internal_contract_qualification, true);
  assert.equal(report.source_commit, sourceCommit); assert.equal(report.source_tree_dirty, false);
  assert.equal(report.production_enabled, false); assert.equal(report.commercial_invoice_eligible, false);
  assert.equal(report.checks.length, 5); assert.equal(report.evidence.length, 5);
  for (const item of report.evidence) {
    const bytes = readFileSync(join(root, item.path));
    assert.equal(item.bytes, bytes.length);
    assert.equal(item.sha256, createHash('sha256').update(bytes).digest('hex'));
  }
  for (const name of ['actual_native_game_integration', 'protected_hosted_staging', 'actual_cloudflare_r2', 'railway_volume_loss'])
    assert.equal(report.qualification_boundaries[name].status, 'not_qualified');
  assert.equal(report.qualification_boundaries.production.status, 'locked');
});

test('missing, stale, dirty or failed proof cannot produce a qualification', async t => {
  for (const [name, mutate, error] of [
    ['missing TLS proof', root => rmSync(join(root, paths[3])), /MISSING_EVIDENCE:tls_recovery/],
    ['stale source', root => edit(root, paths[0], data => { data.source_commit = '0'.repeat(40); }), /EVIDENCE_SOURCE_MISMATCH/],
    ['dirty source', root => edit(root, paths[1], data => { data.source_tree_dirty = true; }), /EVIDENCE_SOURCE_TREE_DIRTY/],
    ['failed browser', root => edit(root, paths[4], data => { data.passed = false; }), /BROWSER_EVIDENCE_INVALID/],
    ['missing mobile viewport', root => edit(root, paths[4], data => { data.viewports = ['desktop']; }), /BROWSER_EVIDENCE_INVALID/],
    ['empty recovery ledger', root => edit(root, paths[2], data => { data.operator_transactions_restored = 0; }), /RECOVERY_EVIDENCE_INVALID/],
    ['inflated cloud claim', root => edit(root, paths[3], data => { data.actual_cloudflare_r2_tested = true; }), /TLS_RECOVERY_EVIDENCE_INVALID/]
  ]) await t.test(name, t => { const root = fixture(t); mutate(root); assert.throws(() => qualify(root), error); });
});

test('tampered signatures and a validly signed report for a different operator fail closed', async t => {
  await t.test('modified statement', t => {
    const root = fixture(t);
    edit(root, paths[0], data => { data.statement.payload.rows[0].gross_minor = '1'; });
    assert.throws(() => qualify(root), /INVALID_STATEMENT_SIGNATURE/);
  });
  await t.test('modified report', t => {
    const root = fixture(t);
    edit(root, paths[1], data => { data.signed_report.payload.report.simulated_fee_by_policy[0].fee_minor = '1'; });
    assert.throws(() => qualify(root), /INVALID_REPORT_SIGNATURE/);
  });
  await t.test('independently signed but mismatched operator', t => {
    const root = fixture(t), keys = generateKeyPairSync('ed25519');
    edit(root, paths[0], data => {
      const payload = data.signed_report.payload;
      data.report_public_key = keys.publicKey.export({type: 'spki', format: 'pem'});
      payload.key_id = evidenceKeyId(keys.publicKey); payload.operator_id = 'op_v2test_wrong';
      data.signed_report.signature = signEvidence('XDPLAY_SYNTHETIC_REPORT_V1', payload, keys.privateKey);
    });
    assert.throws(() => qualify(root), /SIGNED_EVIDENCE_INVALID/);
  });
});

test('source provenance rejects a mismatched CI SHA and the CLI removes stale passing output on failure', t => {
  assert.throws(() => resolveSourceProvenance({env: {GITHUB_SHA: '0'.repeat(40)}}), /SOURCE_COMMIT_HEAD_MISMATCH/);
  const root = fixture(t);
  assert.throws(() => qualifyBeta01({artifactRoot: root, sourceCommit, sourceTreeDirty: true}), /SOURCE_TREE_DIRTY/);
  rmSync(join(root, paths[3]));
  const output = join(root, 'qualification.json'); writeFileSync(output, '{"passed":true}');
  const result = spawnSync(process.execPath, [script, '--artifact-root', root, '--output', output], {encoding: 'utf8'});
  assert.equal(result.status, 1); assert.match(result.stderr, /BETA01_QUALIFICATION_FAILED/); assert.equal(existsSync(output), false);
});

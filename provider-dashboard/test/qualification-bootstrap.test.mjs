import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Core} from '../lib/core.mjs';
import {catalog} from '../lib/catalog.mjs';
import {random} from '../lib/security.mjs';
import {bootstrapQualification} from '../lib/qualification-bootstrap.mjs';

function fixture(t, changes = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'xdplay-qualification-bootstrap-'));
  const env = {NODE_ENV: 'test', CORE_ENVIRONMENT: 'sandbox', CORE_DEPLOYMENT_ID: 'core-bootstrap-test',
    CORE_OPERATOR_V2_ENABLED: 'true', CORE_QUALIFICATION_ENABLED: 'true',
    CORE_QUALIFICATION_WALLET_ORIGINS: 'http://127.0.0.1:18180',
    CORE_PUBLIC_ORIGIN: 'http://127.0.0.1:18181', CORE_DB_PATH: join(dir, 'core.sqlite'),
    PANEL_SESSION_SECRET: random(40), ...changes};
  const config = {environment: 'sandbox', core_audience: env.CORE_DEPLOYMENT_ID,
    wallet_url: 'http://127.0.0.1:18180', wallet_admin_token: random(40),
    operator: {id: 'op_qualification_beta02', key_id: 'st_' + random(20), protocol_version: 2,
      secret: random(40), wallet_secret: random(40)},
    games: catalog.map(g => g.id), currency: 'VCOIN', scale: 2,
    currency_display: {transaction: {code: 'VCOIN', scale: 2},
      display: {code: 'IDR', scale: 0, symbol: 'Rp', rate: {numerator: '100', denominator: '1'}},
      locale: 'id-ID', rounding: 'HALF_UP'}};
  let core = new Core({env}), registrations = 0;
  const fetchImpl = async (url, request) => {
    if (url.endsWith('/health')) return {ok: true, json: async () => ({ok: true,
      service: 'softtech-reference-wallet', classification: 'internal-test-reference', production_enabled: false,
      identity: {environment: 'sandbox', core_audience: env.CORE_DEPLOYMENT_ID, deployment_id: 'wallet-bootstrap-test'}})};
    assert.equal(url, config.wallet_url + '/admin/operators');
    assert.equal(request.headers.authorization, 'Bearer ' + config.wallet_admin_token);
    const body = JSON.parse(request.body);
    assert.equal(body.secret, config.operator.wallet_secret);
    registrations++;
    return {ok: true, json: async () => ({operator_id: body.operator_id, currency: body.currency,
      scale: body.scale, protocol_version: body.protocol_version})};
  };
  t.after(() => { core.close(); rmSync(dir, {recursive: true, force: true}); });
  return {config, env, get core() { return core; }, get registrations() { return registrations; },
    run() { env.CORE_QUALIFICATION_CONFIG_JSON = JSON.stringify(config); return bootstrapQualification(core, {fetchImpl}); },
    restart() { core.close(); core = new Core({env}); }};
}

test('reserved qualification config provisions five real games and pinned display once across restart', async t => {
  const f = fixture(t), first = await f.run();
  assert.equal(first.enabled, true);
  assert.equal(first.production_enabled, false);
  assert.equal(first.classification, 'internal_reference_wallet');
  const op = f.core.operatorView(f.core.operator(f.config.operator.id));
  assert.deepEqual(op.games, f.config.games);
  assert.equal(op.currency_display.version, 1);
  assert.equal(op.currency_display.display.code, 'IDR');
  assert.equal(op.wallet_mode, 'seamless');
  assert.equal(op.wallet_protocol_version, 2);
  const keyCount = f.core.get('SELECT COUNT(*) n FROM api_keys').n;
  f.restart();
  assert.deepEqual(await f.run(), first);
  assert.equal(f.core.get('SELECT COUNT(*) n FROM api_keys').n, keyCount);
  assert.equal(f.core.get('SELECT COUNT(*) n FROM operator_v2_currency_versions').n, 1);
  assert.equal(f.registrations, 2);
  f.config.games = f.config.games.slice(0, 3);
  await assert.rejects(f.run(), /existing operator games mismatch/);
  f.config.games = catalog.map(g => g.id);
  f.config.currency_display.display.rate.numerator = '200';
  await assert.rejects(f.run(), /existing display configuration mismatch/);
  assert.equal(f.registrations, 2, 'mismatches must fail before contacting wallet registration');
});

test('qualification defaults preserve the three-game legacy contract without new metadata opt-in', async t => {
  const f = fixture(t, {CORE_OPERATOR_V2_ENABLED: 'false'});
  delete f.config.games; delete f.config.currency_display;
  await f.run();
  assert.deepEqual(JSON.parse(f.core.operator(f.config.operator.id).games_json), ['uno-luck', 'mahjong-wild', 'skygate-5000']);
  assert.equal(f.core.operatorV2, null);
});

test('bootstrap refuses unallowlisted wallets, nonvirtual units and unknown games before operator creation', async t => {
  const f = fixture(t), count = () => f.core.get('SELECT COUNT(*) n FROM operators').n;
  f.config.wallet_url = 'https://unapproved.example';
  await assert.rejects(f.run(), /not explicitly allowlisted/);
  f.config.wallet_url = 'http://127.0.0.1:18180';
  f.config.currency = 'USD';
  await assert.rejects(f.run(), /virtual test credits only/);
  f.config.currency = 'VCOIN'; f.config.games = ['unknown-game'];
  await assert.rejects(f.run(), /invalid game catalog/);
  f.config.games = catalog.map(g => g.id); f.config.currency_display.transaction.scale = 0;
  await assert.rejects(f.run(), /display transaction currency mismatch/);
  f.config.currency_display.transaction.scale = 2; f.config.operator.id = 'op_external';
  await assert.rejects(f.run(), /reserved operator ID/);
  assert.equal(count(), 0);
  assert.equal(f.registrations, 0);
});

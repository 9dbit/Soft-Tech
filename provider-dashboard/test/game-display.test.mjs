import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameDisplay, createOperatorGameDisplay, decimalToMinor, NATIVE_GAME_IDS} from '../sdk/game-display.mjs';

const NOW = 1806537600000;
const session = (game, patch = {}) => ({
  session_id: 'ss_synthetic_alpha', operator_id: 'op_v2test_alpha', game,
  xdplay_player_id: 'xp_synthetic_alpha', player_fingerprint: 'xf_synthetic_alpha',
  currency: 'VCOIN', coin_scale: 2, environment: 'sandbox', v2_synthetic_only: true,
  expires_at: new Date(NOW + 60000).toISOString(),
  currency_display: {version: 1, transaction: {code: 'VCOIN', scale: 2},
    display: {code: 'IDR', scale: 0, symbol: 'Rp', rate: {numerator: '3', denominator: '2'}},
    rounding: 'HALF_EVEN', locale: 'id-ID'}, ...patch
});

test('protected operator source stays distinct from the synthetic renderer and pins the Core audience', () => {
  let now = NOW;
  for (const gameId of NATIVE_GAME_IDS) {
    const source = session(gameId, {v2_session_kind: 'operator-sandbox', v2_synthetic_only: false,
      commercial_invoice_eligible: false, provider: 'soft-tech', deployment_id: 'core-sandbox-alpha',
      core_deployment_id: 'core-sandbox-alpha'});
    const options = {gameId, operatorId: source.operator_id, sessionId: source.session_id,
      coreDeploymentId: 'core-sandbox-alpha', clock: () => now};
    const display = createOperatorGameDisplay(source, options);
    assert.equal(display.format('9007199254740993'), 'Rp 13.510.798.882.111.490');
    assert.equal(display.snapshot.v2_synthetic_only, false);
    assert.equal(display.snapshot.v2_session_kind, 'operator-sandbox');
    assert.equal(display.snapshot.core_deployment_id, 'core-sandbox-alpha');
    assert.throws(() => createGameDisplay(source, options), /SYNTHETIC_SANDBOX_REQUIRED/);
    assert.throws(() => createOperatorGameDisplay(session(gameId), options), /OPERATOR_SANDBOX_REQUIRED/);
    for (const patch of [{v2_session_kind: undefined}, {v2_synthetic_only: true},
      {commercial_invoice_eligible: true}, {commercial_invoice_eligible: undefined},
      {environment: 'preproduction'}, {environment: 'production'}]) {
      assert.throws(() => createOperatorGameDisplay({...source, ...patch}, options), /OPERATOR_SANDBOX_REQUIRED/);
    }
    for (const patch of [{provider: 'unknown'}, {core_deployment_id: 'core-other'},
      {deployment_id: 'core-other'}, {core_deployment_id: undefined, deployment_id: undefined}]) {
      assert.throws(() => createOperatorGameDisplay({...source, ...patch}, options), /CORE_BINDING_MISMATCH/);
    }
    assert.throws(() => createOperatorGameDisplay(source, {...options, coreDeploymentId: 'core-other'}), /CORE_BINDING_MISMATCH/);
    assert.throws(() => createOperatorGameDisplay({...source, tenant_id: 'op_other'}, options), /OPERATOR_BINDING_MISMATCH/);
    source.currency_display.display.rate.numerator = '999';
    assert.equal(display.format('1000'), 'Rp 1.500');
    assert.throws(() => { display.snapshot.currency_display.version = 2; }, TypeError);
    now = NOW + 60000;
    assert.throws(() => display.format('1000'), /SESSION_EXPIRED/);
    now = NOW;
  }
});

test('all five canonical native contracts render exact units and preserve input', () => {
  assert.equal(NATIVE_GAME_IDS.length, 5);
  for (const gameId of NATIVE_GAME_IDS) {
    const source = session(gameId), before = structuredClone(source);
    const sdk = createGameDisplay(source, {gameId, operatorId: source.operator_id, sessionId: source.session_id, clock: () => NOW});
    assert.deepEqual(sdk.render('1001'), {transaction_minor: '1001', transaction_code: 'VCOIN',
      display_minor: '1502', display_code: 'IDR', display_text: 'Rp 1.502', currency_version: 1});
    assert.equal(sdk.format('9007199254740993'), 'Rp 13.510.798.882.111.490');
    assert.deepEqual(source, before);
  }
});

test('session snapshot stays pinned when operator configuration is replaced or mutated', () => {
  const source = session('uno-luck'), sdk = createGameDisplay(source, {gameId: 'uno-luck', clock: () => NOW});
  source.currency_display.display.rate.numerator = '100';
  source.currency_display.version = 2;
  source.player_fingerprint = 'xf_replaced';
  assert.equal(sdk.format('1000'), 'Rp 1.500');
  assert.equal(sdk.snapshot.currency_display.version, 1);
  assert.equal(sdk.snapshot.player_fingerprint, 'xf_synthetic_alpha');
  assert.throws(() => { sdk.snapshot.currency_display.display.symbol = '$'; }, TypeError);
  assert.equal(createGameDisplay(source, {gameId: 'uno-luck', clock: () => NOW}).format('1000'), 'Rp 50.000');
});

test('cross-game, operator, session, alias and identity substitutions fail closed', () => {
  const source = session('mahjong-wild'), options = {gameId: 'mahjong-wild', clock: () => NOW};
  for (const [patch, error] of [
    [{game: 'uno-luck'}, 'GAME_BINDING_MISMATCH'],
    [{game_id: 'uno-luck'}, 'GAME_BINDING_MISMATCH'],
    [{tenant_id: 'op_other'}, 'OPERATOR_BINDING_MISMATCH'],
    [{id: 'ss_other'}, 'SESSION_BINDING_MISMATCH'],
    [{scale: 0}, 'SESSION_CURRENCY_MISMATCH'],
    [{xdplay_player_id: ''}, 'PLAYER_BINDING_REQUIRED'],
    [{xdplay_player_id: 'xp_'}, 'PLAYER_BINDING_REQUIRED'],
    [{player_fingerprint: 'xf_'}, 'PLAYER_BINDING_REQUIRED'],
    [{player_fingerprint: 'user@example.com'}, 'PLAYER_BINDING_REQUIRED'],
    [{currency: 'USD'}, 'SESSION_CURRENCY_MISMATCH'],
    [{coin_scale: 0}, 'SESSION_CURRENCY_MISMATCH'],
    [{currency_display: null}, 'SESSION_CURRENCY_REQUIRED'],
    [{environment: 'production'}, 'SYNTHETIC_SANDBOX_REQUIRED'],
    [{v2_synthetic_only: false}, 'SYNTHETIC_SANDBOX_REQUIRED'],
    [{session_expired: true}, 'SESSION_INACTIVE'],
    [{status: 'revoked'}, 'SESSION_INACTIVE'],
    [{expires_at: 'tomorrow'}, 'INVALID_SESSION_EXPIRY']
  ]) assert.throws(() => createGameDisplay({...source, ...patch}, options), new RegExp(error));
  assert.throws(() => createGameDisplay(source, {...options, operatorId: 'op_other'}), /OPERATOR_BINDING_MISMATCH/);
  assert.throws(() => createGameDisplay(source, {...options, sessionId: 'ss_other'}), /SESSION_BINDING_MISMATCH/);
  assert.throws(() => createGameDisplay(session('skygate'), {gameId: 'skygate'}), /UNKNOWN_NATIVE_GAME/);
});

test('expired sessions and noncanonical amounts cannot acquire another display fallback', () => {
  let now = NOW;
  const sdk = createGameDisplay(session('gachamon'), {gameId: 'gachamon', clock: () => now});
  for (const amount of [1, -1, '01', '-1', '1.5', '1e3', '1000000000000000000000000', null])
    assert.throws(() => sdk.format(amount), /INVALID_AMOUNT/);
  now += 60000;
  assert.throws(() => sdk.format('1000'), /SESSION_EXPIRED/);
  assert.throws(() => createGameDisplay(session('gachamon'), {gameId: 'gachamon', clock: () => now}), /SESSION_EXPIRED/);
});

test('native decimal display conversion rejects loss instead of silently rounding', () => {
  for (const [major, scale, minor] of [['10.25',2,'1025'],['0.01',2,'1'],['1.2300',2,'123'],['9007199254740993.01',2,'900719925474099301'],['1.000',0,'1'],['0',8,'0']])
    assert.equal(decimalToMinor(major, scale), minor);
  for (const [major, scale] of [['0.001',2],['01.2',2],['-1',0],['1e3',0],[1,2],['1.2',0],['1',9]])
    assert.throws(() => decimalToMinor(major, scale));
});

test('expiry accepts exact ISO and numeric instants but rejects normalized calendar dates', () => {
  const options = {gameId: 'uno-luck', clock: () => NOW};
  const expiry = NOW + 60000;
  for (const expires_at of [expiry, new Date(expiry).toISOString(), new Date(expiry).toISOString().replace('.000Z', 'Z')]) {
    const sdk = createGameDisplay(session('uno-luck', {expires_at}), options);
    assert.equal(sdk.snapshot.expires_at, expiry);
  }
  assert.equal(createGameDisplay(session('uno-luck', {expires_at: '2028-02-29T00:00:00Z'}), options).snapshot.expires_at,
    Date.UTC(2028, 1, 29));
  for (const expires_at of ['2027-02-29T00:00:00Z', '2027-02-30T00:00:00Z', '2026-12-01T24:00:00Z',
    '2027-01-01T00:00:00+00:00', 8640000000000001, NaN, Infinity])
    assert.throws(() => createGameDisplay(session('uno-luck', {expires_at}), options), /INVALID_SESSION_EXPIRY/);
  let now = NOW;
  const sdk = createGameDisplay(session('uno-luck'), {gameId: 'uno-luck', clock: () => now});
  now = NaN;
  assert.throws(() => sdk.format('1'), /INVALID_CLOCK/);
});

test('maximum exact amount and rate preserve a half-even tie with eight display decimals', () => {
  const source = session('gachamon');
  source.currency_display.display = {code: 'USD', scale: 8, symbol: '$',
    rate: {numerator: '999999999999999999999999', denominator: '2'}};
  source.currency_display.locale = 'en-US';
  const sdk = createGameDisplay(source, {gameId: 'gachamon', clock: () => NOW});
  const result = sdk.render('999999999999999999999999');
  // (10^24 - 1)^2 / 2 is this even integer plus exactly one half.
  assert.equal(result.display_minor, '499999999999999999999999000000000000000000000000');
  assert.equal(result.display_text, '$ 4,999,999,999,999,999,999,999,990,000,000,000,000,000.00000000');
  source.currency_display.rounding = 'HALF_UP';
  assert.equal(createGameDisplay(source, {gameId: 'gachamon', clock: () => NOW}).render('999999999999999999999999').display_minor,
    '499999999999999999999999000000000000000000000001');
});

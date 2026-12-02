import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createCloudRunner,fixedPlan,operatorIntegrationPass} from '../cloud-runner.mjs';
import {OPERATOR_GAMES} from '../operator-integration.mjs';

// All HTTP, report and restart evidence below is a unit fixture, not live evidence.
const targets=['core','wallet',...OPERATOR_GAMES];
const sources=Object.fromEntries(targets.map((name,i)=>[name,String(i+1).repeat(40)]));
const deployments=Object.fromEntries(targets.map(name=>[name,name+'-fixture-deployment']));
const engines=Object.fromEntries(OPERATOR_GAMES.map(name=>[name,'https://'+name+'.invalid']));
const base={environment:'sandbox',core_audience:deployments.core,core_url:'https://core.invalid',wallet_url:'https://wallet.invalid',currency:'VCOIN',scale:2,games:[...OPERATOR_GAMES],engine_origins:engines,wallet_admin_token:'wallet-admin-fixture-'.repeat(4),operator:{id:'op_qualification_cloud_fixture',key_id:'st_cloud_fixture_key_123456',protocol_version:2,secret:'operator-secret-fixture-'.repeat(4),wallet_secret:'wallet-secret-fixture-'.repeat(4)}};
function environment(dir,runId='unit-operator-run'){
 return {QUALIFICATION_CONFIG_JSON:JSON.stringify(base),QUALIFICATION_PLAN:'operator_integration',QUALIFICATION_EXPECTED_SOURCES_JSON:JSON.stringify(sources),QUALIFICATION_EXPECTED_DEPLOYMENTS_JSON:JSON.stringify(deployments),QUALIFICATION_RUN_ID:runId,QUALIFICATION_RUNNER_ID:'cloud-runner-fixture',RUNNER_READ_TOKEN:'runner-report-reader-fixture-'.repeat(4),RUNNER_DATA_DIR:dir,SOURCE_COMMIT:'a'.repeat(40)};
}
function directory(t){const dir=mkdtempSync(path.join(os.tmpdir(),'cloud-operator-fixture-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return dir;}
function config(){return structuredClone({...base,allow_local:false,expected_source_commits:sources,expected_deployment_ids:deployments});}
function identity(name){return {environment:'sandbox',deployment_id:deployments[name],...(name==='core'?{identity_bound:true}:name==='wallet'?{core_audience:base.core_audience}:{identity_bound:true,core_deployment_id:base.core_audience,game_id:name})};}
function health(name,boot='before'){return {ok:true,status:200,data:{ok:true,identity:identity(name),process_boot_id:name+'-'+boot,source_commit:sources[name],qualification:{ready:true},service:name==='wallet'?'softtech-reference-wallet':'fixture-service',production_enabled:false}};}
function snapshot(){return Object.fromEntries(targets.map(name=>[name,{source_commit:sources[name],deployment_id:deployments[name],environment:'sandbox',process_boot_id:name+'-before'}]));}
function report(runId='unit-operator-run-operator-integration'){
 const began='2026-12-02T10:00:00.000Z',ended='2026-12-02T10:01:00.000Z';
 const healths=when=>Object.fromEntries(targets.map(name=>[name,{identity:identity(name),source_commit:sources[name],process_boot_id:name+'-'+when}]));
 const games=OPERATOR_GAMES.map(game_id=>({game_id,settled_rounds:6,coin_played_minor:'90071992547409931',payout_minor:'90071992547409933',draft_fee_minor:'18014398509481986'}));
 return {schema_version:1,test_fixture:true,run_id:runId,status:'PASS',phase:'finished',classification:'real_hosted_seven_service_operator_integration',environment:'sandbox',started_at:began,finished_at:ended,production_enabled:false,external_operator_certified:false,commercial_invoice_eligible:false,capacity_qualified:false,established_sessions:10,completed_rounds:30,completed_by_game:Object.fromEntries(OPERATOR_GAMES.map(game=>[game,6])),
  gates:Object.fromEntries(['five_games','protected_session_bindings','stable_player_identity','distinct_player_identities','exactly_once_ledger','immutable_duplicate_outcomes','ambiguous_debit_credit_recovery','seven_service_restarts','source_identity_stable','usage_matches_ledger','launch_outcomes_resolved','cleanup_complete'].map(name=>[name,true])),
  cases:[{name:'signed_operator_authentication',status:'PASS',unsigned_status:401,replay_status:409,wrong_audience_status:401},{name:'stable_and_distinct_player_identities_across_five_games',status:'PASS',players:2,games:5,session_snapshots:10,distinct_player_ids:2,distinct_player_fingerprints:2},{name:'native_session_binding',status:'PASS',games:OPERATOR_GAMES.map(game_id=>({game_id,missing_pin:401,wrong_pin:409,replaced_cookie:409}))},{name:'baseline_rounds_and_identical_retries',status:'PASS',completed_rounds:20}],
  faults:OPERATOR_GAMES.flatMap(game_id=>['debit','credit'].map(action=>({game_id,action,fault_id:game_id+'-'+action,status:'PASS',kind:'after_disconnect',remaining:0,observed_native_failures:1,duplicate_result_verified:true}))),
  restarts:targets.map(target=>({target,status:'PASS',source_commit:sources[target],before_boot_id:target+'-before',after_boot_id:target+'-after',session_count:OPERATOR_GAMES.includes(target)?2:10})),
  runner:{observed_restarts:targets.map(target=>({target,stage:'restart',status:'PASS',source_commit:sources[target],deployment_id:deployments[target],identity:identity(target),process_boot_id_before:target+'-before',process_boot_id_after:target+'-after'}))},
  health_before:healths('before'),health_after:healths('after'),
  reconciliation:{status:'PASS',run_id:runId,issues:[],completed_native_rounds:30,provider_rounds:30,provider_ledger_entries:60,provider_check:'matched',wallet:{status:'matched',run_accounts:2,run_transactions:60}},
  usage:{status:'PASS',ledger_entries:60,usage:{status:'matched',environment:'sandbox',operator_id:base.operator.id,core_deployment_id:base.core_audience,evidence_source:'protected_core_settled_rounds_and_ledger',source_kind:'operator-sandbox',currency:'VCOIN',scale:2,production_enabled:false,commercial_invoice_eligible:false,fee_bps:2000,fee_basis:'gross_settled_stake',rounding:'DOWN_PER_GAME',as_of:'2026-12-02T10:00:51.000Z',period:{from:began,to:'2026-12-02T10:00:50.000Z',bounds:'[from,to)',time_basis:'round.finished_at'},games,totals:{settled_rounds:30,coin_played_minor:'450359962737049655',payout_minor:'450359962737049665',draft_fee_minor:'90071992547409930'}}},
  cleanup:{sessions:10,revoked:10,faults_cleared:true},launch_recovery:{requested:10,accepted:10,rejected:0,recovered:0,unresolved:[]}};
}
function dependencies({mutate,inspect}={}){
 const counts={};
 return {snapshot:async()=>snapshot(),healthRequest:async url=>{const name=targets.find(name=>new URL(url).origin===(name==='core'?base.core_url:name==='wallet'?base.wallet_url:engines[name]));assert.ok(name);counts[name]=(counts[name]||0)+1;return health(name,counts[name]%2?'before':'after');},operatorRun:async(c,o)=>{if(inspect)await inspect(c,o);assert.equal(o.sessionsPerGame,2);assert.equal(o.roundsPerSession,2);for(const name of targets)await o.restart(name,name==='core'?c.core_url:name==='wallet'?c.wallet_url:c.engine_origins[name]);const value=report(o.runId);delete value.phase;delete value.capacity_qualified;delete value.gates.cleanup_complete;if(mutate)mutate(value);return value;}};
}
async function startHttp(t,runner){await new Promise(resolve=>runner.server.listen(0,'127.0.0.1',resolve));t.after(async()=>{runner.server.closeAllConnections();await new Promise(resolve=>runner.server.close(resolve));});return 'http://127.0.0.1:'+runner.server.address().port;}

test('operator plan has a fixed five-game, two-player, two-baseline-round scope',()=>{
 assert.deepEqual(fixedPlan({QUALIFICATION_PLAN:'operator_integration',QUALIFICATION_SESSIONS:'1000',QUALIFICATION_ROUNDS:'999'}),[{id:'operator-integration',kind:'operator_integration',sessions_per_game:2,rounds_per_session:2}]);
 assert.deepEqual(fixedPlan({QUALIFICATION_PLAN:'capacity'}).map(s=>s.sessions),[500,1000]);
});

test('protected bootstrap config can use only explicit nonsecret overlays, preserving credentials and normalized origins',async t=>{
 const dir=directory(t),e=environment(dir),minimal=structuredClone(base);delete minimal.core_url;delete minimal.engine_origins;delete minimal.currency;delete minimal.scale;delete minimal.games;minimal.return_url='https://stale-core.invalid';
 e.QUALIFICATION_CONFIG_JSON=JSON.stringify(minimal);e.QUALIFICATION_CORE_URL='https://core.invalid:443/';e.QUALIFICATION_ENGINE_ORIGINS_JSON=JSON.stringify(Object.fromEntries(Object.entries(engines).map(([game,origin])=>[game,origin+':443/'])));
 const original=e.QUALIFICATION_CONFIG_JSON;let captured;
 const runner=createCloudRunner({env:e,...dependencies({inspect:async c=>{captured=c;}})});
 assert.equal((await runner.start()).status,'PASS');assert.equal(e.QUALIFICATION_CONFIG_JSON,original);
 assert.deepEqual(captured.operator,base.operator);assert.equal(captured.wallet_admin_token,base.wallet_admin_token);assert.equal(captured.wallet_url,base.wallet_url);assert.equal(captured.core_audience,base.core_audience);
 assert.equal(captured.core_url,base.core_url);assert.equal(captured.return_url,base.core_url);assert.deepEqual(captured.engine_origins,engines);assert.deepEqual(captured.games,OPERATOR_GAMES);assert.equal(captured.currency,'VCOIN');assert.equal(captured.scale,2);assert.equal(captured.allow_local,false);assert.equal(captured.allow_small_test,false);
 const saved=JSON.parse(readFileSync(path.join(dir,'reports',e.QUALIFICATION_RUN_ID+'-operator-integration.json'),'utf8'));
 assert.equal(saved.phase,'finished');assert.equal(saved.gates.cleanup_complete,true);assert.equal(saved.runner.location,'dedicated_sandbox_service');assert.equal(saved.runner.observed_restarts.length,7);assert.equal(operatorIntegrationPass(saved,captured),true);
});

test('sandbox operator configuration rejects scope changes, malformed or incomplete pins, overrides and duplicate origins',t=>{
 const dir=directory(t),e=environment(dir);let n=0;
 const reject=(mutate,pattern)=>{const next={...e,RUNNER_DATA_DIR:path.join(dir,String(n++))},c=structuredClone(base),s={...sources},d={...deployments};mutate(next,c,s,d);next.QUALIFICATION_CONFIG_JSON=JSON.stringify(c);next.QUALIFICATION_EXPECTED_SOURCES_JSON=JSON.stringify(s);next.QUALIFICATION_EXPECTED_DEPLOYMENTS_JSON=JSON.stringify(d);assert.throws(()=>createCloudRunner({env:next}),pattern);};
 for(const wrong of ['production','preproduction'])reject((_e,c)=>{c.environment=wrong;},/SANDBOX_V2/);
 reject((_e,c)=>{c.operator.protocol_version=1;},/SANDBOX_V2/);reject((_e,c)=>{c.operator.id='ordinary_operator';},/SANDBOX_V2/);
 reject((_e,c)=>{c.operator.key_id='st_short';},/RESERVED/);reject((_e,c)=>{c.allow_local=true;},/RESERVED/);
 reject((_e,c)=>{c.wallet_admin_token=c.operator.secret;},/DISTINCT_SANDBOX_CREDENTIALS/);reject((_e,c)=>{c.operator.wallet_secret='x'.repeat(257);},/DISTINCT_SANDBOX_CREDENTIALS/);
 reject((_e,c)=>{c.currency='USD';},/VCOIN/);reject((_e,c)=>{c.scale=8;},/VCOIN/);reject((_e,c)=>{c.games=OPERATOR_GAMES.slice(0,3);},/FIVE_GAME/);
 for(const extra of ['core','wallet','extra'])reject((_e,c)=>{c.engine_origins[extra]='https://override.invalid';},/FIVE_ENGINE/);
 reject((_e,c)=>{delete c.engine_origins.gachamon;},/FIVE_ENGINE/);reject((_e,c)=>{c.engine_origins.gachamon='https://core.invalid:443/';},/DISTINCT_QUALIFICATION_ORIGINS/);
 for(const bad of ['http://core.invalid','https://user:pass@core.invalid','https://core.invalid/private','https://core.invalid?secret=1','https://core.invalid#hash','https://127.0.0.1'])reject((next)=>{next.QUALIFICATION_CORE_URL=bad;},/HTTPS_ORIGIN/);
 reject((_e,_c,s)=>{delete s.gachamon;},/SEVEN_SOURCE/);reject((_e,_c,s)=>{s.uno=s['uno-luck'];},/SEVEN_SOURCE/);reject((_e,_c,s)=>{s.gachamon='abcdef1';},/SEVEN_SOURCE/);
 reject((_e,_c,_s,d)=>{delete d.gachamon;},/SEVEN_DEPLOYMENT/);reject((_e,_c,_s,d)=>{d.legacy='additional-fixture';},/SEVEN_DEPLOYMENT/);reject((_e,_c,_s,d)=>{d.gachamon='';},/SEVEN_DEPLOYMENT/);
 reject((_e,_c,_s,d)=>{d.core='unbound-core-fixture';},/BOUND_DEPLOYMENT/);reject((_e,_c,_s,d)=>{d.gachamon=d['uno-luck'];},/BOUND_DEPLOYMENT/);
 reject((_e,c)=>{c.expected_source_commits={...sources,gachamon:'f'.repeat(40)};},/PROTECTED_CONFIG_PIN_CONFLICT/);
 assert.throws(()=>createCloudRunner({env:{...e,QUALIFICATION_PLAN:'baseline500'}}),/PREPRODUCTION_V2/);
 assert.throws(()=>createCloudRunner({env:{...e,QUALIFICATION_EXPECTED_SOURCES_JSON:undefined}}),/INVALID_EXPECTED_SOURCES/);
 assert.throws(()=>createCloudRunner({env:{...e,QUALIFICATION_EXPECTED_DEPLOYMENTS_JSON:undefined}}),/INVALID_EXPECTED_DEPLOYMENTS/);
 for(const secret of [base.operator.secret,base.operator.wallet_secret,base.wallet_admin_token,'x'.repeat(257)])assert.throws(()=>createCloudRunner({env:{...e,RUNNER_READ_TOKEN:secret}}),/SEPARATE_REPORT_READER_CREDENTIAL/);
});

test('origins and source/deployment pin overlays bind the immutable plan and require a new run ID',async t=>{
 const dir=directory(t),e=environment(dir),runner=createCloudRunner({env:e,...dependencies()});assert.equal((await runner.start()).status,'PASS');
 const variants=[{QUALIFICATION_CORE_URL:'https://other-core.invalid'},{QUALIFICATION_ENGINE_ORIGINS_JSON:JSON.stringify({...engines,gachamon:'https://other-gachamon.invalid'})},{QUALIFICATION_EXPECTED_SOURCES_JSON:JSON.stringify({...sources,gachamon:'f'.repeat(40)})},{QUALIFICATION_EXPECTED_DEPLOYMENTS_JSON:JSON.stringify({...deployments,gachamon:'other-gachamon-fixture'})}];
 for(const variant of variants){assert.throws(()=>createCloudRunner({env:{...e,...variant}}),/MISMATCH_USE_NEW_RUN_ID/);const next=createCloudRunner({env:{...e,...variant,QUALIFICATION_RUN_ID:undefined}});assert.notEqual(next.getState().config_fingerprint,runner.getState().config_fingerprint);assert.notEqual(next.getState().plan_hash,runner.getState().plan_hash);}
 const preprod={...base,environment:'preproduction'};
 assert.throws(()=>createCloudRunner({env:{...e,QUALIFICATION_CONFIG_JSON:JSON.stringify(preprod),QUALIFICATION_PLAN:'baseline500',QUALIFICATION_EXPECTED_SOURCES_JSON:undefined}}),/VOLUME_IDENTITY_MISMATCH/);
});

test('public health stays idle/read-only and all private reports require authentication without exposing config secrets',async t=>{
 const dir=directory(t),e=environment(dir,undefined);delete e.QUALIFICATION_RUN_ID;let calls=0;
 const runner=createCloudRunner({env:e,operatorRun:async()=>{calls++;throw Error('idle must not run');}}),url=await startHttp(t,runner);
 await runner.start();assert.equal(calls,0);
 const h=await(await fetch(url+'/health')).json();assert.equal(h.status,'IDLE');assert.equal(h.identity.environment,'sandbox');assert.equal(h.production_enabled,false);
 for(const requestPath of ['/reports','/reports/example.json'])assert.equal((await fetch(url+requestPath)).status,401);
 for(const requestPath of ['/run','/restart','/ack','/reports'])assert.equal((await fetch(url+requestPath,{method:'POST',headers:{authorization:'Bearer '+e.RUNNER_READ_TOKEN},body:'{}'})).status,405);
 const authorized=await fetch(url+'/reports',{headers:{authorization:'Bearer '+e.RUNNER_READ_TOKEN}});assert.equal(authorized.status,200);const text=JSON.stringify(h)+await authorized.text();
 for(const secret of [base.operator.secret,base.operator.wallet_secret,base.wallet_admin_token,e.RUNNER_READ_TOKEN,e.QUALIFICATION_CONFIG_JSON])assert.equal(text.includes(secret),false);
 assert.equal((await fetch(url+'/reports?path=anything',{headers:{authorization:'Bearer '+e.RUNNER_READ_TOKEN}})).status,400);
});

test('seven canonical restart callbacks expose sandbox waiting state and require new boots with unchanged identities',async t=>{
 const dir=directory(t),e=environment(dir);let runner;const observed=[],deps=dependencies(),read=deps.healthRequest;
 deps.healthRequest=async url=>{const waiting=runner.getState().waiting_restart;if(waiting){observed.push(waiting.target);assert.equal(waiting.environment,'sandbox');assert.equal(waiting.stage,'restart');assert.equal(Date.parse(waiting.deadline)-Date.parse(waiting.requested_at),300000);}return read(url);};
 runner=createCloudRunner({env:e,...deps});assert.equal((await runner.start()).status,'PASS');assert.deepEqual(observed,targets);assert.equal(runner.getState().waiting_restart,undefined);assert.equal(runner.getState().capacity_qualified,false);
 const raw=readdirSync(path.join(dir,'reports')).map(file=>readFileSync(path.join(dir,'reports',file),'utf8')).join('\n');for(const secret of [base.operator.secret,base.operator.wallet_secret,base.wallet_admin_token,e.RUNNER_READ_TOKEN])assert.equal(raw.includes(secret),false);
});

test('report validator requires exact completion, real counts, cleanup, restart pins and integer usage even when status says PASS',()=>{
 const good=report();assert.equal(operatorIntegrationPass(good,config()),true);
 const mutations={partial:r=>{r.status='PARTIAL';},unfinished:r=>{delete r.finished_at;},phase:r=>{r.phase='cleanup';},scope:r=>{r.classification='real_local_seven_service_operator_integration';},capacity:r=>{r.capacity_qualified=true;},sessions:r=>{r.established_sessions=6;},rounds:r=>{r.completed_rounds=29;},game:r=>{r.completed_by_game.gachamon=5;},missingGate:r=>{delete r.gates.source_identity_stable;},nullGate:r=>{r.gates.seven_service_restarts=null;},extraFalseGate:r=>{r.gates.unknown=false;},missingCase:r=>{r.cases.pop();},sharedFingerprint:r=>{r.cases[1].distinct_player_fingerprints=1;},sessionSwap:r=>{r.cases[2].games[0].replaced_cookie=200;},fault:r=>{r.faults[0].remaining=1;},noFailure:r=>{r.faults[0].observed_native_failures=0;},duplicateFault:r=>{r.faults[0]=r.faults[1];},noRestart:r=>{r.restarts.pop();},noObservedRestart:r=>{r.runner.observed_restarts.pop();},unchangedBoot:r=>{r.restarts[0].after_boot_id=r.restarts[0].before_boot_id;},wrongRestartTarget:r=>{r.restarts[0].target='uno';},source:r=>{r.health_after.core.source_commit='f'.repeat(40);},identity:r=>{r.health_after.gachamon.identity.game_id='uno-luck';},ledger:r=>{r.reconciliation.provider_ledger_entries=59;},wallet:r=>{r.reconciliation.wallet.run_transactions=59;},reconciliation:r=>{r.reconciliation.issues.push({code:'unresolved'});},usage:r=>{r.usage.usage.totals.coin_played_minor='450359962737049654';},float:r=>{r.usage.usage.games[0].coin_played_minor=90071992547409931;},rounding:r=>{r.usage.usage.games[0].draft_fee_minor='18014398509481987';},wrongOperator:r=>{r.usage.usage.operator_id='op_qualification_other';},usagePeriod:r=>{r.usage.usage.period.from='2026-12-01T00:00:00.000Z';},cleanup:r=>{r.cleanup.revoked=9;},faultClear:r=>{r.cleanup.faults_cleared=false;},unknownLaunch:r=>{r.launch_recovery.unresolved=[{outcome:'unknown'}];},rejectedLaunch:r=>{r.launch_recovery.rejected=1;},falseCleanup:r=>{r.gates.cleanup_complete=false;}};
 for(const [name,mutate] of Object.entries(mutations)){const bad=structuredClone(good);mutate(bad);assert.equal(operatorIntegrationPass(bad,config()),false,name);}
});

test('wrapper waits for returned final report and cannot promote incomplete cleanup or unknown launches',async t=>{
 for(const [name,mutate] of Object.entries({missingFinish:r=>{delete r.finished_at;},partial:r=>{r.status='PARTIAL';},revocation:r=>{r.cleanup.revoked=9;},unknown:r=>{r.launch_recovery.unresolved=[{outcome:'unknown',idempotency_key:'fixture-key'}];}})){
  const dir=path.join(directory(t),name),e=environment(dir),runner=createCloudRunner({env:e,...dependencies({mutate})});const result=await runner.start();assert.equal(result.status,'FAIL',name);assert.equal(result.steps[0].status,'FAIL');
  const saved=JSON.parse(readFileSync(path.join(dir,'reports',e.QUALIFICATION_RUN_ID+'-operator-integration.json'),'utf8'));assert.equal(saved.status,'FAIL');if(name==='revocation'||name==='unknown')assert.equal(saved.gates.cleanup_complete,false);
 }
});

test('only a complete matching report resumes, with no new sessions, rounds or restarts',async t=>{
 const dir=directory(t),e=environment(dir),first=createCloudRunner({env:e,...dependencies()});assert.equal((await first.start()).status,'PASS');let calls=0;
 const noRun=()=>createCloudRunner({env:e,snapshot:async()=>snapshot(),operatorRun:async()=>{calls++;throw Error('must not replay');}});
 assert.equal((await noRun().start()).status,'PASS');assert.equal(calls,0);
 const file=path.join(dir,'reports',e.QUALIFICATION_RUN_ID+'-operator-integration.json'),original=readFileSync(file,'utf8');
 for(const mutate of [r=>{r.phase='cleanup';},r=>{delete r.gates.cleanup_complete;},r=>{r.launch_recovery.unresolved=[{outcome:'unknown'}];},r=>{r.restarts.pop();}]){const bad=JSON.parse(original);mutate(bad);writeFileSync(file,JSON.stringify(bad));const next=noRun(),result=await next.start();assert.equal(result.status,'FAIL');assert.match(result.error,/PREVIOUS_STEP_DID_NOT_PASS/);assert.equal(calls,0);}
 rmSync(file);const missing=noRun();assert.equal((await missing.start()).status,'FAIL');assert.match(missing.getState().error,/INCOMPLETE_STEP_WITHOUT_REPORT/);assert.equal(calls,0);
});

test('default seven-service snapshot rejects wrong health bindings and source pins before gameplay',async t=>{
 const mutations={source:r=>{r.data.source_commit='f'.repeat(40);},environment:r=>{r.data.identity.environment='preproduction';},deployment:r=>{r.data.identity.deployment_id='other-fixture-id';},audience:r=>{r.data.identity.core_deployment_id='other-core-fixture';},game:r=>{r.data.identity.game_id='uno-luck';},boot:r=>{delete r.data.process_boot_id;},production:r=>{r.data.production_enabled=true;}};
 for(const [name,mutate] of Object.entries(mutations)){const e=environment(path.join(directory(t),name));let called=false;const runner=createCloudRunner({env:e,healthRequest:async url=>{const target=targets.find(target=>new URL(url).hostname===(target==='core'?'core.invalid':target==='wallet'?'wallet.invalid':target+'.invalid')),r=health(target);if(target==='gachamon')mutate(r);return r;},operatorRun:async()=>{called=true;throw Error('must not play');}});assert.equal((await runner.start()).status,'FAIL',name);assert.equal(called,false,name);}
});

test('source and deployment changes during observed restarts fail immediately',async t=>{
 for(const field of ['source','identity']){const e=environment(path.join(directory(t),field));let requests=0;const runner=createCloudRunner({env:e,snapshot:async()=>snapshot(),healthRequest:async()=>{const r=health('wallet',++requests===1?'before':'after');if(requests>1){if(field==='source')r.data.source_commit='f'.repeat(40);else r.data.identity.deployment_id='other-wallet-fixture';}return r;},operatorRun:async(c,o)=>{await o.restart('wallet',c.wallet_url);throw Error('must reject changed source/identity');}});assert.equal((await runner.start()).status,'FAIL');assert.match(runner.getState().error,field==='source'?/SOURCE_CHANGED_DURING_RESTART/:/IDENTITY_CHANGED_DURING_RESTART/);assert.equal(requests,2);assert.equal(runner.getState().waiting_restart,undefined);}
});

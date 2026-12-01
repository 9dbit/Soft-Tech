import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Core} from '../../provider-dashboard/lib/core.mjs';
import {random} from '../../provider-dashboard/lib/security.mjs';
import {establishSession,nativeCall,runNativeLoad} from '../native-load.mjs';
import {OPERATOR_GAMES,runOperatorIntegration,verifyPlayerIdentities} from '../operator-integration.mjs';

const send=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data));};
async function listen(t,handler){
 const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
 return 'http://127.0.0.1:'+server.address().port;
}
async function coreFixture(t,{loseEveryLaunch=false}={}){
 const dir=mkdtempSync(join(tmpdir(),'operator-launch-recovery-')),seen=[],nativeRequests=[];
 let core;
 const nativeOrigin=await listen(t,(req,res)=>{if(req.url==='/health')return send(res,200,{ok:true,source_commit:'a'.repeat(40),identity:{environment:'sandbox',deployment_id:'launch-recovery-native'}});nativeRequests.push(req.url);send(res,400,{error:'FIXTURE_NATIVE_REJECTED'});});
 const origin=await listen(t,async(req,res)=>{
  try{
   if(req.url==='/health')return send(res,200,{ok:true,source_commit:'a'.repeat(40),identity:{environment:'sandbox',deployment_id:'launch-recovery-core'}});
   let body='';for await(const bytes of req)body+=bytes;
   const principal=await core.authenticateDurable({method:req.method,path:req.url,body,headers:req.headers});
   if(req.url==='/v1/game-launches'){
    core.requireScope(principal,'sessions:write');
    seen.push({body,key:req.headers['idempotency-key'],nonce:req.headers['x-softtech-nonce']});
    const result=core.createLaunch(principal.operator,JSON.parse(body),req.headers['idempotency-key']);
    if(loseEveryLaunch||seen.length===1){req.socket.destroy();return;}
    return send(res,200,result);
   }
   const match=req.url.match(/^\/v1\/sessions\/(ss_[\w-]+)\/revoke$/);
   if(match)return send(res,200,core.revoke(principal.operator.id,match[1],'test'));
   send(res,404,{error:'NOT_FOUND'});
  }catch(error){send(res,error.status||500,{error:error.code||'FIXTURE_FAILED'});}
 });
 core=new Core({env:{NODE_ENV:'test',CORE_ENVIRONMENT:'sandbox',CORE_DEPLOYMENT_ID:'launch-recovery-core',CORE_DB_PATH:join(dir,'core.sqlite'),PANEL_SESSION_SECRET:random(40),UNO_PROVIDER_ORIGIN:nativeOrigin}});
 t.after(()=>{core.close();rmSync(dir,{recursive:true,force:true});});
 const {operator,credential}=core.createOperator({name:'Launch recovery fixture',protocol_version:2,games:['uno-luck'],currency:'VCOIN',scale:2,return_origins:[origin]});
 const config={allow_local:true,allow_small_test:true,environment:'sandbox',core_audience:'launch-recovery-core',core_url:origin,wallet_url:origin,return_url:origin,engine_origins:{'uno-luck':nativeOrigin},operator:{id:operator.id,key_id:credential.key_id,secret:credential.secret,protocol_version:2}};
 return {core,seen,nativeRequests,config};
}

test('committed launch response loss retries the same body/key with fresh authenticated nonces and revokes on setup failure',async t=>{
 const fixture=await coreFixture(t),created=[],attempts=[];
 await assert.rejects(establishSession(fixture.config,0,'recovered-launch',{onCreated:ctx=>created.push(ctx),onLaunchAttempt:attempt=>attempts.push(attempt)}),/NATIVE_HTTP_400/);
 assert.equal(fixture.seen.length,2);assert.equal(new Set(fixture.seen.map(item=>item.body)).size,1);assert.equal(new Set(fixture.seen.map(item=>item.key)).size,1);assert.equal(new Set(fixture.seen.map(item=>item.nonce)).size,2);
 assert.equal(created.length,1);assert.equal(created[0].setup_revoked,true);
 assert.equal(fixture.core.get('SELECT count(*) n FROM sessions').n,1);assert.equal(fixture.core.get('SELECT count(*) n FROM idempotency').n,1);
 assert.equal(fixture.core.get('SELECT status FROM sessions').status,'revoked');assert.equal(attempts[0].outcome,'accepted');assert.equal(attempts[0].attempts,2);assert.equal(fixture.nativeRequests.length,1);
});

test('unresolved real Core launch stays one accepted session and cannot look like successful cleanup',async t=>{
 const fixture=await coreFixture(t,{loseEveryLaunch:true});
 const report=await runNativeLoad(fixture.config,{concurrency:1,runId:'unknown-launch'});
 assert.equal(report.status,'FAIL');assert.equal(report.error,'LAUNCH_OUTCOME_UNKNOWN');assert.equal(report.gates.launch_outcomes_resolved,false);
 assert.equal(report.cleanup.sessions,0);assert.equal(report.cleanup.revoked,0);assert.equal(report.cleanup.unresolved_launches,1);assert.equal(report.cleanup.error,'LAUNCH_OUTCOME_UNKNOWN');
 assert.equal(report.launch_recovery.unresolved.length,1);const unknown=report.launch_recovery.unresolved[0];assert.equal(unknown.outcome,'unknown');assert.equal(unknown.attempts,3);assert.equal(unknown.session_id,null);
 assert.equal(fixture.seen.length,3);assert.equal(new Set(fixture.seen.map(item=>item.key)).size,1);assert.equal(unknown.idempotency_key,fixture.seen[0].key);assert.equal(new Set(fixture.seen.map(item=>item.body)).size,1);assert.equal(new Set(fixture.seen.map(item=>item.nonce)).size,3);
 assert.equal(fixture.core.get('SELECT count(*) n FROM sessions').n,1);assert.equal(fixture.core.get('SELECT status FROM sessions').status,'created');assert.equal(fixture.nativeRequests.length,0);
 assert(!JSON.stringify(report).includes(fixture.config.operator.secret));
});

const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
const fixtureConfig=()=>({environment:'sandbox',core_url:'https://core.fixture',wallet_url:'https://wallet.fixture',core_audience:'fixture-core',wallet_admin_token:'fixture-private-admin',operator:{id:'op_qualification_fixture',key_id:'fixture-key',secret:'fixture-secret',protocol_version:2},engine_origins:Object.fromEntries(OPERATOR_GAMES.map(game=>[game,'https://'+game+'.fixture']))});

test('five-game integration records unresolved launches, clears faults and fails even when no known sessions exist',async t=>{
 const saved=globalThis.fetch,config=fixtureConfig(),launches=[],nonces=new Set();let clearCount=0;
 t.after(()=>{globalThis.fetch=saved;});
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(input),headers=new Headers(options.headers);
  if(url.pathname==='/health'){
   const game=OPERATOR_GAMES.find(id=>url.origin===config.engine_origins[id]);
   return json(200,{ok:true,source_commit:'a'.repeat(40),process_boot_id:'fixture-boot',production_enabled:false,identity:{environment:'sandbox',deployment_id:url.origin===config.core_url?config.core_audience:url.hostname,core_deployment_id:config.core_audience,...(game?{game_id:game}:{})}});
  }
  if(url.pathname==='/v1/games'){
   if(!headers.has('x-softtech-signature')||headers.get('x-softtech-audience')!==config.core_audience)return json(401,{error:'AUTHENTICATION_FAILED'});
   const nonce=headers.get('x-softtech-nonce');if(nonces.has(nonce))return json(409,{error:'REPLAY_DETECTED'});nonces.add(nonce);return json(200,{games:OPERATOR_GAMES.map(id=>({id}))});
  }
  if(url.pathname==='/v1/game-launches'){launches.push({body:options.body,key:headers.get('idempotency-key'),nonce:headers.get('x-softtech-nonce')});throw new TypeError('fixture disconnected');}
  if(url.pathname==='/admin/faults/clear'){clearCount++;return json(200,{cleared:true});}
  throw Error('UNEXPECTED_FIXTURE_REQUEST');
 };
 const report=await runOperatorIntegration(config,{runId:'operator-unknown-fixture'});
 assert.equal(report.status,'FAIL');assert.equal(report.error,'LAUNCH_OUTCOME_UNKNOWN');assert.equal(report.cases[0].status,'PASS');assert.equal(report.cases[0].replay_status,409);
 assert.equal(report.cleanup.unresolved_launches,1);assert.equal(report.cleanup.faults_cleared,true);assert.equal(report.cleanup.sessions,0);assert.equal(report.gates.launch_outcomes_resolved,false);assert.equal(clearCount,1);
 assert.equal(launches.length,3);assert.equal(new Set(launches.map(item=>item.key)).size,1);assert.equal(new Set(launches.map(item=>item.body)).size,1);assert.equal(new Set(launches.map(item=>item.nonce)).size,3);
 assert(!JSON.stringify(report).includes(config.operator.secret));assert(!JSON.stringify(report).includes(config.wallet_admin_token));
});

test('later authentication rejection cannot erase an earlier unknown launch outcome',async t=>{
 const saved=globalThis.fetch;let calls=0;t.after(()=>{globalThis.fetch=saved;});
 globalThis.fetch=async()=>{if(++calls===1)throw new TypeError('fixture response lost');return json(401,{error:'AUTHENTICATION_FAILED'});};
 await assert.rejects(establishSession(fixtureConfig(),0,'unknown-then-rejected'),error=>error.message==='LAUNCH_OUTCOME_UNKNOWN'&&error.launch_attempt.outcome==='unknown'&&error.launch_attempt.attempts===2);
 assert.equal(calls,2);
 calls=0;globalThis.fetch=async()=>{calls++;return json(403,{error:'GAME_NOT_ALLOWED'});};
 await assert.rejects(establishSession(fixtureConfig(),0,'rejected-first'),error=>error.message==='LAUNCH_HTTP_403'&&error.launch_attempt.outcome==='rejected');assert.equal(calls,1);
});

test('native terminal 4xx stop immediately including non-JSON responses, while transient errors have a fixed retry budget',async t=>{
 const seen=new Map(),origin=await listen(t,(req,res)=>{
  const status=Number(req.url.slice(1));seen.set(status,(seen.get(status)||0)+1);res.writeHead(status,{'content-type':'text/plain'});res.end('fixture error');
 }),ctx={game_id:'gachamon',origin,session_id:'ss_fixture',cookie:'fixture=1'};
 let failures=0;
 for(const status of [400,401,403,404,422])await assert.rejects(nativeCall(ctx,'/'+status,{idempotencyKey:'same-request'},{recoveryRetries:3,onFailure:()=>{failures++;}}),new RegExp('NATIVE_HTTP_'+status));
 assert.equal(failures,0);for(const status of [400,401,403,404,422])assert.equal(seen.get(status),1);
 for(const status of [408,409,429,503])await assert.rejects(nativeCall(ctx,'/'+status,{idempotencyKey:'same-request'},{recoveryRetries:1,onFailure:()=>{failures++;}}),new RegExp('NATIVE_HTTP_'+status));
 assert.equal(failures,4);for(const status of [408,409,429,503])assert.equal(seen.get(status),2);
 await assert.rejects(nativeCall(ctx,'/503',{}, {recoveryRetries:Infinity}),/INVALID_NATIVE_RETRY_BUDGET/);assert.equal(seen.get(503),2);
});

test('identity gate requires stable cross-game identity and independently distinct player IDs and fingerprints',()=>{
 const refs=['player-a','player-b'],contexts=refs.flatMap((player_ref,index)=>OPERATOR_GAMES.map(game_id=>({player_ref,game_id,display:{xdplay_player_id:'xp_'+index,player_fingerprint:'xf_'+index}})));
 assert.deepEqual(verifyPlayerIdentities(contexts,refs),{players:2,games:5,session_snapshots:10,distinct_player_ids:2,distinct_player_fingerprints:2});
 for(const field of ['xdplay_player_id','player_fingerprint']){
  const collision=structuredClone(contexts);for(const ctx of collision)ctx.display[field]='shared';assert.throws(()=>verifyPlayerIdentities(collision,refs),/DISTINCT_PLAYER_IDENTITIES_COLLIDE/);
  const changed=structuredClone(contexts);changed[0].display[field]='changed';assert.throws(()=>verifyPlayerIdentities(changed,refs),/CROSS_GAME_PLAYER_IDENTITY_CHANGED/);
 }
 const missingGame=structuredClone(contexts);missingGame[0].game_id=missingGame[1].game_id;assert.throws(()=>verifyPlayerIdentities(missingGame,refs),/PLAYER_GAME_COVERAGE_INCOMPLETE/);
});

// Real HTTP qualification for the five native operator adapters. Run only on a
// dedicated sandbox/reference-wallet operator. Reports contain private IDs.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {args,readConfig,persist,request,operatorCall,adminCall,signedHeaders,must} from './client.mjs';
import {Metrics,establishSession,playRound,nativeCall,nativeOutcomeProof,reconcileRun,closeNativeSession,launchRecoverySummary} from './native-load.mjs';
import {requestPlatformRestart} from './native-chaos.mjs';
import {createOperatorGameDisplay} from '../provider-dashboard/sdk/game-display.mjs';

export const OPERATOR_GAMES=Object.freeze(['uno-luck','mahjong-wild','skygate-5000','legend-ball-x1000','gachamon']);
export function verifyPlayerIdentities(contexts,playerRefs){
 const ids=new Set(),fingerprints=new Set();
 for(const playerRef of playerRefs){
  const same=contexts.filter(ctx=>ctx.player_ref===playerRef),games=new Set(same.map(ctx=>ctx.game_id));
  must(same.length===OPERATOR_GAMES.length&&OPERATOR_GAMES.every(game=>games.has(game)),'PLAYER_GAME_COVERAGE_INCOMPLETE');
  const playerIds=new Set(same.map(ctx=>ctx.display?.xdplay_player_id)),playerFingerprints=new Set(same.map(ctx=>ctx.display?.player_fingerprint));
  must(playerIds.size===1&&playerFingerprints.size===1&&typeof same[0].display?.xdplay_player_id==='string'&&typeof same[0].display?.player_fingerprint==='string','CROSS_GAME_PLAYER_IDENTITY_CHANGED');
  ids.add(same[0].display.xdplay_player_id);fingerprints.add(same[0].display.player_fingerprint);
 }
 must(ids.size===playerRefs.length&&fingerprints.size===playerRefs.length,'DISTINCT_PLAYER_IDENTITIES_COLLIDE');
 return {players:playerRefs.length,games:OPERATOR_GAMES.length,session_snapshots:contexts.length,distinct_player_ids:ids.size,distinct_player_fingerprints:fingerprints.size};
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function endpoints(config){return {core:config.core_url,wallet:config.wallet_url,...config.engine_origins};}
async function health(config){
 const result={};
 await Promise.all(Object.entries(endpoints(config)).map(async([name,origin])=>{
  const response=await request(origin+'/health',{timeout:20000});
  must(response.ok&&response.data.ok===true,'UNHEALTHY_'+name);
  const data=response.data,identity=data.deployment_identity||data.identity;
  must(identity?.environment==='sandbox'&&typeof identity.deployment_id==='string','HEALTH_IDENTITY_'+name);
  must(name==='core'?identity.deployment_id===config.core_audience:(identity.core_deployment_id||identity.core_audience)===config.core_audience,'HEALTH_CORE_BINDING_'+name);
  if(OPERATOR_GAMES.includes(name))must(identity.game_id===name,'HEALTH_GAME_BINDING_'+name);
  must(/^[a-f0-9]{40}$/.test(data.source_commit||''),'HEALTH_SOURCE_COMMIT_'+name);
  if(config.expected_source_commits?.[name])must(data.source_commit===config.expected_source_commits[name],'UNEXPECTED_SOURCE_'+name);
  if(config.expected_deployment_ids?.[name])must(identity.deployment_id===config.expected_deployment_ids[name],'UNEXPECTED_DEPLOYMENT_'+name);
  must(typeof data.process_boot_id==='string'&&data.process_boot_id.length>0,'HEALTH_PROCESS_BOOT_'+name);
  must(data.production_enabled!==true,'PRODUCTION_FORBIDDEN');
  result[name]={source_commit:data.source_commit,identity,process_boot_id:data.process_boot_id};
 }));
 return result;
}
function statePath(ctx){return ctx.game_id==='gachamon'?'/api/agency/state':'/api/agency/context';}
async function displaySnapshot(config,ctx){
 const envelope=await nativeCall(ctx,statePath(ctx));
 const source=envelope.xdplay_display_session||envelope.session;
 const snapshot=createOperatorGameDisplay(source,{gameId:ctx.game_id,operatorId:config.operator.id,sessionId:ctx.session_id,coreDeploymentId:config.core_audience}).snapshot;
 return JSON.parse(JSON.stringify(snapshot));
}
async function rawSessionProbe(ctx,{pin=ctx.session_id,cookie=ctx.cookie}={}){
 const headers={cookie,...(pin?{'X-XDPLAY-Session':pin}:{})};
 return request(ctx.origin+statePath(ctx),{headers,timeout:20000});
}
async function allTransactions(config){
 const rows=[];
 for(let page=0;page<10000;page++){
  const response=await operatorCall(config,'/v1/transactions?limit=200&offset='+page*200);
  must(response.ok&&Array.isArray(response.data.data),'TRANSACTIONS_UNAVAILABLE');
  rows.push(...response.data.data);if(response.data.data.length<200)return rows;
 }
 throw Error('TRANSACTION_PAGINATION_EXHAUSTED');
}
async function usageProof(config,contexts,from,to){
 const response=await operatorCall(config,'/v1/usage?'+new URLSearchParams({from,to}));
 must(response.ok,'USAGE_HTTP_'+response.status);const usage=response.data;
 must(usage.commercial_invoice_eligible===false&&usage.production_enabled===false&&usage.fee_bps===2000&&usage.rounding==='DOWN_PER_GAME','USAGE_SCOPE_INVALID');
 const sessionIds=new Set(contexts.map(ctx=>ctx.session_id));
 const ledger=(await allTransactions(config)).filter(row=>sessionIds.has(row.session_id));
 const groups=new Map(OPERATOR_GAMES.map(game=>[game,{count:0,stake:0n,payout:0n}]));
 for(const row of ledger){const group=groups.get(row.game_id);must(group,'UNKNOWN_LEDGER_GAME');
  if(row.kind==='debit'){group.count++;group.stake-=BigInt(row.amount_minor);}
  else if(row.kind==='credit')group.payout+=BigInt(row.amount_minor);
  else throw Error('UNEXPECTED_LEDGER_KIND');
 }
 let totalStake=0n,totalPayout=0n,totalFee=0n,totalRounds=0;
 for(const [game,group] of groups){
  const actual=usage.games.find(item=>item.game_id===game),fee=group.stake*2000n/10000n;
  must(actual&&actual.settled_rounds===group.count&&actual.coin_played_minor===String(group.stake)&&actual.payout_minor===String(group.payout)&&actual.draft_fee_minor===String(fee),'USAGE_LEDGER_MISMATCH_'+game);
  totalStake+=group.stake;totalPayout+=group.payout;totalFee+=fee;totalRounds+=group.count;
 }
 must(equal(usage.totals,{settled_rounds:totalRounds,coin_played_minor:String(totalStake),payout_minor:String(totalPayout),draft_fee_minor:String(totalFee)}),'USAGE_TOTAL_MISMATCH');
 return {status:'PASS',ledger_entries:ledger.length,usage};
}

export async function runOperatorIntegration(config,{sessionsPerGame=2,roundsPerSession=2,runId='operator-beta02-'+Date.now(),reportFile,restart}={}){
 must(config.environment==='sandbox','DEDICATED_SANDBOX_REQUIRED');
 must(config.operator?.id?.startsWith('op_qualification_')&&config.wallet_admin_token,'QUALIFICATION_OPERATOR_REQUIRED');
 must(Number.isInteger(sessionsPerGame)&&sessionsPerGame>=2&&sessionsPerGame<=10,'INVALID_SESSION_COUNT');
 must(Number.isInteger(roundsPerSession)&&roundsPerSession>=1&&roundsPerSession<=10,'INVALID_ROUND_COUNT');
 must(OPERATOR_GAMES.every(game=>config.engine_origins?.[game]),'FIVE_GAME_ORIGINS_REQUIRED');
 const report={schema_version:1,run_id:runId,classification:config.allow_local?'real_local_seven_service_operator_integration':'real_hosted_seven_service_operator_integration',environment:'sandbox',started_at:new Date().toISOString(),status:'RUNNING',external_operator_certified:false,production_enabled:false,commercial_invoice_eligible:false,cases:[],gates:{},faults:[],restarts:[]};
 const contexts=[],created=[],launchAttempts=[],metrics=new Metrics(OPERATOR_GAMES),save=()=>{if(reportFile)persist(reportFile,report);};
 const check=async(name,fn)=>{const began=performance.now();const details=await fn();report.cases.push({name,status:'PASS',duration_ms:Math.round(performance.now()-began),...details});save();};
 save();
 try{
  report.health_before=await health(config);save();
  await check('signed_operator_authentication',async()=>{
   const unsigned=await request(config.core_url+'/v1/games');must(unsigned.status===401,'UNSIGNED_REQUEST_ACCEPTED');
   const headers=signedHeaders(config,{method:'GET',pathname:'/v1/games'});
   const first=await request(config.core_url+'/v1/games',{headers}),replay=await request(config.core_url+'/v1/games',{headers});
   must(first.ok&&OPERATOR_GAMES.every(game=>first.data.games.some(item=>item.id===game)),'SIGNED_CATALOG_INCOMPLETE');
   must(replay.status===409&&replay.data?.error==='REPLAY_DETECTED','NONCE_REPLAY_ACCEPTED');
   const wrong=await operatorCall(config,'/v1/games',undefined,{audience:'wrong_core_audience'});must(wrong.status===401,'WRONG_AUDIENCE_ACCEPTED');
   return {unsigned_status:unsigned.status,replay_status:replay.status,wrong_audience_status:wrong.status};
  });
  for(const game_id of OPERATOR_GAMES)for(let index=0;index<sessionsPerGame;index++){
   const ctx=await establishSession(config,index,runId,{metrics,game_id,player_ref:runId+'-p'+index,onCreated:ctx=>created.push(ctx),onLaunchAttempt:attempt=>launchAttempts.push(attempt)});
   ctx.display=await displaySnapshot(config,ctx);contexts.push(ctx);report.established_sessions=contexts.length;save();
  }
  await check('stable_and_distinct_player_identities_across_five_games',async()=>verifyPlayerIdentities(contexts,Array.from({length:sessionsPerGame},(_,index)=>runId+'-p'+index)));
  await check('native_session_binding',async()=>{
   const evidence=[];
   for(const game of OPERATOR_GAMES){const [a,b]=contexts.filter(ctx=>ctx.game_id===game);
    const missing=await rawSessionProbe(a,{pin:null}),wrong=await rawSessionProbe(a,{pin:'ss_wrong_session'}),swapped=await rawSessionProbe(a,{cookie:b.cookie});
    must([401,409].includes(missing.status)&&[401,409].includes(wrong.status)&&[401,409].includes(swapped.status),'NATIVE_SESSION_SUBSTITUTION_'+game);
    evidence.push({game_id:game,missing_pin:missing.status,wrong_pin:wrong.status,replaced_cookie:swapped.status});
   }
   return {games:evidence};
  });
  for(const ctx of contexts)for(let round=0;round<roundsPerSession;round++)await playRound(ctx,{metrics,verifyDuplicate:true});
  await check('baseline_rounds_and_identical_retries',async()=>({completed_rounds:contexts.reduce((n,ctx)=>n+(ctx.round_count||0),0)}));
  for(const game of OPERATOR_GAMES)for(const action of ['debit','credit']){
   const ctx=contexts.find(ctx=>ctx.game_id===game);let failures=0;
   const armed=await adminCall(config,'/admin/faults',{operator_id:config.operator.id,action,kind:'after_disconnect',count:1});must(armed.ok&&armed.data.id,'FAULT_NOT_ARMED');
   const round=await playRound(ctx,{metrics,recoveryRetries:12,verifyDuplicate:true,onFailure:()=>{failures++;}});
   const observation=await adminCall(config,'/admin/report',{operator_id:config.operator.id,limit:1,include_reconciliation:false});
   const fault=observation.data?.faults?.find(item=>item.id===armed.data.id);
   must(observation.ok&&fault?.remaining===0&&fault.kind==='after_disconnect'&&fault.action===action,'EXACT_FAULT_NOT_CONSUMED');
   must(failures>0,'EXPECTED_NATIVE_FAILURE_NOT_OBSERVED');
   report.faults.push({game_id:game,action,fault_id:fault.id,kind:fault.kind,remaining:fault.remaining,observed_native_failures:failures,duplicate_result_verified:round.duplicate_verified,status:'PASS'});save();
  }
  if(restart){
   for(const [target,origin] of Object.entries(endpoints(config))){
    const before=await health(config),operation=await restart(target,origin),after=await health(config);
    must(before[target].process_boot_id!==after[target].process_boot_id,'RESTART_NOT_OBSERVED_'+target);
    must(before[target].source_commit===after[target].source_commit&&equal(before[target].identity,after[target].identity),'RESTART_SOURCE_IDENTITY_CHANGED_'+target);
    const selected=OPERATOR_GAMES.includes(target)?contexts.filter(ctx=>ctx.game_id===target):contexts;
    for(const ctx of selected){
     must(equal(ctx.display,await displaySnapshot(config,ctx)),'DISPLAY_CHANGED_AFTER_RESTART_'+target);
     const retry=ctx.last_completed_request;must(retry,'COMPLETED_REQUEST_REQUIRED');
     const result=await nativeCall(ctx,retry.pathname,retry.payload,{metrics,recoveryRetries:5});
     must(nativeOutcomeProof(ctx.game_id,result).outcome_sha256===retry.outcome_sha256,'ROUND_CHANGED_AFTER_RESTART_'+target);
    }
    report.restarts.push({target,status:'PASS',before_boot_id:before[target].process_boot_id,after_boot_id:after[target].process_boot_id,source_commit:after[target].source_commit,session_count:selected.length,platform_operation_id:operation?.platform_operation_id||null});save();
   }
  }
  report.reconciliation=await reconcileRun(config,contexts,runId,{metrics});
  must(report.reconciliation.status==='PASS','CROSS_LEDGER_RECONCILIATION_FAILED');
  await wait(2);const periodEnd=new Date().toISOString();
  report.usage=await usageProof(config,contexts,report.started_at,periodEnd);
  report.health_after=await health(config);
  const stable=Object.keys(report.health_before).every(name=>report.health_before[name].source_commit===report.health_after[name].source_commit&&equal(report.health_before[name].identity,report.health_after[name].identity));
  report.gates={five_games:contexts.length===sessionsPerGame*5,protected_session_bindings:true,stable_player_identity:true,distinct_player_identities:true,exactly_once_ledger:report.reconciliation.status==='PASS',immutable_duplicate_outcomes:contexts.every(ctx=>ctx.round_count>0&&ctx.round_count===ctx.duplicate_verified_count),ambiguous_debit_credit_recovery:report.faults.length===10&&report.faults.every(f=>f.status==='PASS'),seven_service_restarts:restart?report.restarts.length===7:null,source_identity_stable:stable,usage_matches_ledger:report.usage.status==='PASS'};
  report.status=Object.values(report.gates).some(v=>v===false)?'FAIL':Object.values(report.gates).some(v=>v===null)?'PARTIAL':'PASS';
 }catch(error){report.status='FAIL';report.error=String(error.message).slice(0,250);}
 finally{
  let faultsCleared=false;try{faultsCleared=(await adminCall(config,'/admin/faults/clear',{operator_id:config.operator.id})).ok;}catch{}
  const results=[];for(const ctx of created){try{const response=await operatorCall(config,'/v1/sessions/'+encodeURIComponent(ctx.session_id)+'/revoke',{});results.push(response.ok);}catch{results.push(false);}closeNativeSession(ctx);}
  report.completed_rounds=contexts.reduce((n,ctx)=>n+(ctx.round_count||0),0);
  report.completed_by_game=Object.fromEntries(OPERATOR_GAMES.map(game=>[game,contexts.filter(ctx=>ctx.game_id===game).reduce((n,ctx)=>n+(ctx.round_count||0),0)]));
  report.cleanup={sessions:created.length,revoked:results.filter(Boolean).length,faults_cleared:faultsCleared};
  if(report.cleanup.sessions!==report.cleanup.revoked||!faultsCleared){report.status='FAIL';report.cleanup.error='CLEANUP_INCOMPLETE';}
  report.launch_recovery=launchRecoverySummary(launchAttempts);const unresolved=report.launch_recovery.unresolved.length;
  report.gates.launch_outcomes_resolved=unresolved===0;
  if(unresolved){report.status='FAIL';report.error='LAUNCH_OUTCOME_UNKNOWN';report.cleanup.unresolved_launches=unresolved;report.cleanup.error='LAUNCH_OUTCOME_UNKNOWN';}
  report.metrics=metrics.summary();report.round_latency=metrics.roundSummary();report.finished_at=new Date().toISOString();save();
 }
 return report;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const a=args();let stack,report;
 try{
  let config;if(a['local-repositories']){
   const {startLocalOperatorStack}=await import('./local-operator-stack.mjs');
   stack=await startLocalOperatorStack({repositories:JSON.parse(readFileSync(a['local-repositories'],'utf8')),python:a.python,workDirectory:a['work-directory']});config=stack.config;
  }else config=readConfig(a.config);
  const restart=stack?(target=>stack.restart(target)):a['control-file']?((target,origin)=>requestPlatformRestart(config,target,origin,{runId:a['run-id'],controlFile:a['control-file']})):undefined;
  report=await runOperatorIntegration(config,{sessionsPerGame:Number(a.sessions||2),roundsPerSession:Number(a.rounds||2),runId:a['run-id'],reportFile:a.report,restart});
  if(stack)report.local_sources=stack.sources;
 }catch(error){report={status:'FAIL',error:String(error.message).slice(0,300)};}
 finally{if(stack){try{await stack.close();report.local_process_cleanup=Object.values(stack.processes).every(item=>item.running===false);}catch{report.status='FAIL';report.local_process_cleanup=false;}}}
 if(a.report)persist(a.report,report);
 console.log(JSON.stringify({status:report.status,run_id:report.run_id,sessions:report.established_sessions,rounds:report.completed_rounds,faults:report.faults?.length,restarts:report.restarts?.length,error:report.error||null}));
 if(report.status!=='PASS')process.exitCode=1;
}

/* Dedicated, fixed-plan qualification runner. No job execution API.
   A run starts only from protected deployment configuration; reports are read-only. */
import http from 'node:http';
import {createHash,timingSafeEqual,randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {persist,request} from './client.mjs';
import {runNativeLoad} from './native-load.mjs';
import {completionAggregate} from './gameplay-diagnostics.mjs';
import {runWalletConformance} from './wallet-conformance.mjs';
import {runNativeChaos} from './native-chaos.mjs';
import {runVolumeRecovery} from './volume-recovery.mjs';
import {runOperatorIntegration,OPERATOR_GAMES} from './operator-integration.mjs';
const hash=s=>createHash('sha256').update(String(s)).digest('hex');
const equal=(a,b)=>timingSafeEqual(Buffer.from(hash(a)),Buffer.from(hash(b)));
const need=(ok,code)=>{if(!ok)throw Error(code);};
const parse=(s,code)=>{try{return JSON.parse(s);}catch{throw Error(code);}};
const safeId=id=>typeof id==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{3,80}$/.test(id);
const OPERATOR_TARGETS=Object.freeze(['core','wallet',...OPERATOR_GAMES]);
const LEGACY_TARGETS=Object.freeze(['core','wallet','uno','mahjong','skygate']);
const exactKeys=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const exactGames=value=>Array.isArray(value)&&value.length===OPERATOR_GAMES.length&&new Set(value).size===value.length&&OPERATOR_GAMES.every(game=>value.includes(game));
function httpsOrigin(value){let url;try{url=new URL(value);}catch{throw Error('INVALID_QUALIFICATION_ORIGIN');}need(url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname==='/'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname),'HTTPS_ORIGIN_REQUIRED');return url.origin;}
function configFromEnvironment(env){
 const c=parse(env.QUALIFICATION_CONFIG_JSON||'','INVALID_QUALIFICATION_CONFIG'),operatorPlan=env.QUALIFICATION_PLAN==='operator_integration';
 need(c&&typeof c==='object'&&!Array.isArray(c),'INVALID_QUALIFICATION_CONFIG');
 need(c.environment===(operatorPlan?'sandbox':'preproduction')&&c.operator?.protocol_version===2&&c.operator?.id?.startsWith('op_qualification_'),operatorPlan?'SANDBOX_V2_QUALIFICATION_ONLY':'PREPRODUCTION_V2_QUALIFICATION_ONLY');
 need(typeof c.core_audience==='string'&&c.core_audience.length>=8,'CORE_AUDIENCE_REQUIRED');
 for(const secret of [c.operator.secret,c.operator.wallet_secret,c.wallet_admin_token])need(typeof secret==='string'&&secret.length>=40,'PROTECTED_CREDENTIALS_REQUIRED');
 if(operatorPlan){
  need([c.operator.secret,c.operator.wallet_secret,c.wallet_admin_token].every(secret=>secret.length<=256)&&new Set([c.operator.secret,c.operator.wallet_secret,c.wallet_admin_token]).size===3,'DISTINCT_SANDBOX_CREDENTIALS_REQUIRED');
  need(c.allow_local!==true&&/^op_qualification_[-\w]{4,60}$/.test(c.operator.id)&&/^st_[-\w]{16,80}$/.test(c.operator.key_id||''),'RESERVED_SANDBOX_OPERATOR_REQUIRED');
  need((c.currency??'VCOIN')==='VCOIN'&&(c.scale??2)===2,'NONREDEEMABLE_VCOIN_REQUIRED');
  need(c.games===undefined||exactGames(c.games),'EXACT_FIVE_GAME_SCOPE_REQUIRED');
  const engines=env.QUALIFICATION_ENGINE_ORIGINS_JSON===undefined?c.engine_origins:parse(env.QUALIFICATION_ENGINE_ORIGINS_JSON,'INVALID_ENGINE_ORIGINS');
  need(exactKeys(engines,OPERATOR_GAMES),'EXACT_FIVE_ENGINE_ORIGINS_REQUIRED');
  c.core_url=httpsOrigin(env.QUALIFICATION_CORE_URL??c.core_url);c.return_url=c.core_url;c.wallet_url=httpsOrigin(c.wallet_url);
  c.engine_origins=Object.fromEntries(OPERATOR_GAMES.map(game=>[game,httpsOrigin(engines[game])]));
  need(new Set([c.core_url,c.wallet_url,...Object.values(c.engine_origins)]).size===7,'DISTINCT_QUALIFICATION_ORIGINS_REQUIRED');
  const sources=parse(env.QUALIFICATION_EXPECTED_SOURCES_JSON||'','INVALID_EXPECTED_SOURCES'),deployments=parse(env.QUALIFICATION_EXPECTED_DEPLOYMENTS_JSON||'','INVALID_EXPECTED_DEPLOYMENTS');
  need(exactKeys(sources,OPERATOR_TARGETS)&&OPERATOR_TARGETS.every(name=>/^[a-f0-9]{40}$/.test(sources[name]||'')),'EXACT_SEVEN_SOURCE_PINS_REQUIRED');
  need(exactKeys(deployments,OPERATOR_TARGETS)&&OPERATOR_TARGETS.every(name=>typeof deployments[name]==='string'&&/^[-\w]{8,100}$/.test(deployments[name])),'EXACT_SEVEN_DEPLOYMENT_PINS_REQUIRED');
  need(new Set(Object.values(deployments)).size===7&&deployments.core===c.core_audience,'DISTINCT_BOUND_DEPLOYMENT_PINS_REQUIRED');
  for(const [field,pins] of [['expected_source_commits',sources],['expected_deployment_ids',deployments]]){
   if(c[field]!==undefined)need(exactKeys(c[field],OPERATOR_TARGETS)&&OPERATOR_TARGETS.every(name=>c[field][name]===pins[name]),'PROTECTED_CONFIG_PIN_CONFLICT');
   c[field]=Object.fromEntries(OPERATOR_TARGETS.map(name=>[name,pins[name]]));
  }
  c.games=[...OPERATOR_GAMES];c.currency='VCOIN';c.scale=2;
 }else{
  for(const key of ['uno-luck','mahjong-wild','skygate-5000'])need(typeof c.engine_origins?.[key]==='string','ALL_THREE_ENGINE_ORIGINS_REQUIRED');
  for(const origin of [c.core_url,c.wallet_url,...Object.values(c.engine_origins)]){let u;try{u=new URL(origin);}catch{throw Error('INVALID_QUALIFICATION_ORIGIN');}need(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==='/','HTTPS_ORIGIN_REQUIRED');}
 }
 const nativeTransport=env.QUALIFICATION_NATIVE_TRANSPORT??c.native_transport??'shared_fetch';
 need(['shared_fetch','per_user_https'].includes(nativeTransport),'INVALID_NATIVE_TRANSPORT');
 if(c.native_transport!==undefined)need(['shared_fetch','per_user_https'].includes(c.native_transport),'INVALID_CONFIG_NATIVE_TRANSPORT');
 return {...c,native_transport:nativeTransport,allow_local:false,allow_small_test:false};
}
export function fixedPlan(env){
 const mode=env.QUALIFICATION_PLAN||'standard';need(['standard','capacity','soak_only','baseline500','wallet_conformance','network_restart','volume_recovery','operator_integration'].includes(mode),'UNKNOWN_FIXED_PLAN');
 if(mode==='operator_integration')return [{id:'operator-integration',kind:'operator_integration',sessions_per_game:2,rounds_per_session:2}];
 if(mode==='wallet_conformance')return [{id:'wallet-conformance',kind:'wallet_conformance'}];
 if(mode==='network_restart')return [{id:'network-restart',kind:'network_restart'}];
 if(mode==='volume_recovery')return [{id:'volume-recovery',kind:'volume_recovery'}];
 const soakSessions=Number(env.QUALIFICATION_SOAK_SESSIONS||500);need([500,1000].includes(soakSessions),'INVALID_SOAK_CONCURRENCY');
 const first={id:'load500',sessions:500,duration_seconds:0,rounds:1};
 const capacity=[first,{id:'load1000',sessions:1000,duration_seconds:0,rounds:1}],soak={id:'soak60m',sessions:soakSessions,duration_seconds:3600,min_soak_seconds:3600,rounds:1};return mode==='baseline500'?[first]:mode==='capacity'?capacity:mode==='soak_only'?[soak]:[...capacity,soak];
}
export function functionalPass(report){return ['PASS','PARTIAL'].includes(report?.status)&&report?.gates&&Object.values(report.gates).every(x=>x!==false)&&report.gates.concurrent_sessions===true&&report.gates.all_sessions_played===true&&report.gates.no_round_failures===true&&report.gates.exactly_once_reconciliation===true&&report.gates.duplicate_native_results===true&&report.gates.request_error_rate===true&&report.gates.round_latency===true;}
const OPERATOR_GATES=Object.freeze(['five_games','protected_session_bindings','stable_player_identity','distinct_player_identities','exactly_once_ledger','immutable_duplicate_outcomes','ambiguous_debit_credit_recovery','seven_service_restarts','source_identity_stable','usage_matches_ledger','launch_outcomes_resolved','cleanup_complete']);
const OPERATOR_CASES=Object.freeze(['signed_operator_authentication','stable_and_distinct_player_identities_across_five_games','native_session_binding','baseline_rounds_and_identical_retries']);
function cleanupComplete(report){return report?.cleanup?.sessions===10&&report.cleanup.revoked===10&&report.cleanup.faults_cleared===true&&!report.cleanup.error&&!(report.cleanup.unresolved_launches>0)&&report.launch_recovery?.requested===10&&report.launch_recovery.accepted===10&&report.launch_recovery.rejected===0&&Array.isArray(report.launch_recovery.unresolved)&&report.launch_recovery.unresolved.length===0;}
function boundIdentity(name,identity,config){return identity?.environment==='sandbox'&&identity.deployment_id===config.expected_deployment_ids[name]&&(name==='core'?identity.deployment_id===config.core_audience&&identity.identity_bound===true:name==='wallet'?identity.core_audience===config.core_audience:identity.core_deployment_id===config.core_audience&&identity.identity_bound===true&&identity.game_id===name);}
// The sandbox operator plan must be complete. Legacy load PARTIAL semantics do
// not apply, including when a process resumes a report already on its volume.
export function operatorIntegrationPass(report,config){
 try{
  if(report?.status!=='PASS'||report.phase!=='finished'||!Number.isFinite(Date.parse(report.started_at))||!Number.isFinite(Date.parse(report.finished_at))||Date.parse(report.finished_at)<Date.parse(report.started_at)||report.error)return false;
  if(report.classification!=='real_hosted_seven_service_operator_integration'||report.environment!=='sandbox'||report.production_enabled!==false||report.external_operator_certified!==false||report.commercial_invoice_eligible!==false||report.capacity_qualified!==false)return false;
  if(report.established_sessions!==10||report.completed_rounds!==30||!exactKeys(report.completed_by_game,OPERATOR_GAMES)||!OPERATOR_GAMES.every(game=>report.completed_by_game[game]===6))return false;
  if(!report.gates||!OPERATOR_GATES.every(name=>report.gates[name]===true)||!Object.values(report.gates).every(value=>value===true)||!cleanupComplete(report))return false;
  if(!Array.isArray(report.cases)||report.cases.length!==4||!OPERATOR_CASES.every(name=>report.cases.filter(c=>c.name===name&&c.status==='PASS').length===1))return false;
  const auth=report.cases.find(c=>c.name===OPERATOR_CASES[0]),players=report.cases.find(c=>c.name===OPERATOR_CASES[1]),binding=report.cases.find(c=>c.name===OPERATOR_CASES[2]),baseline=report.cases.find(c=>c.name===OPERATOR_CASES[3]);
  if(auth.unsigned_status!==401||auth.replay_status!==409||auth.wrong_audience_status!==401||players.players!==2||players.games!==5||players.session_snapshots!==10||players.distinct_player_ids!==2||players.distinct_player_fingerprints!==2||baseline.completed_rounds!==20)return false;
  if(!Array.isArray(binding.games)||binding.games.length!==5||!OPERATOR_GAMES.every(game=>binding.games.filter(p=>p.game_id===game&&[401,409].includes(p.missing_pin)&&[401,409].includes(p.wrong_pin)&&[401,409].includes(p.replaced_cookie)).length===1))return false;
  if(!Array.isArray(report.faults)||report.faults.length!==10||new Set(report.faults.map(f=>f.fault_id)).size!==10||!OPERATOR_GAMES.every(game=>['debit','credit'].every(action=>report.faults.filter(f=>f.game_id===game&&f.action===action&&f.status==='PASS'&&typeof f.fault_id==='string'&&f.fault_id.length>0&&f.kind==='after_disconnect'&&f.remaining===0&&f.observed_native_failures>0&&f.duplicate_result_verified===true).length===1)))return false;
  if(!Array.isArray(report.restarts)||report.restarts.length!==7||!Array.isArray(report.runner?.observed_restarts)||report.runner.observed_restarts.length!==7)return false;
  for(const name of OPERATOR_TARGETS){
   if(!exactKeys(report.health_before,OPERATOR_TARGETS)||!exactKeys(report.health_after,OPERATOR_TARGETS))return false;
   const before=report.health_before[name],after=report.health_after[name],restarts=report.restarts.filter(r=>r.target===name),observed=report.runner.observed_restarts.filter(r=>r.target===name);
   if(restarts.length!==1||observed.length!==1)return false;
   const r=restarts[0],o=observed[0];
   if(!boundIdentity(name,before?.identity,config)||!boundIdentity(name,after?.identity,config)||JSON.stringify(before.identity)!==JSON.stringify(after.identity)||before.source_commit!==config.expected_source_commits[name]||after.source_commit!==config.expected_source_commits[name]||typeof before.process_boot_id!=='string'||!before.process_boot_id||typeof after.process_boot_id!=='string'||!after.process_boot_id)return false;
   if(r.status!=='PASS'||r.source_commit!==config.expected_source_commits[name]||r.session_count!==(OPERATOR_GAMES.includes(name)?2:10)||typeof r.before_boot_id!=='string'||!r.before_boot_id||typeof r.after_boot_id!=='string'||!r.after_boot_id||r.before_boot_id===r.after_boot_id||r.before_boot_id!==before.process_boot_id||r.after_boot_id!==after.process_boot_id)return false;
   if(o.status!=='PASS'||o.stage!=='restart'||o.source_commit!==r.source_commit||o.deployment_id!==config.expected_deployment_ids[name]||!boundIdentity(name,o.identity,config)||o.process_boot_id_before!==r.before_boot_id||o.process_boot_id_after!==r.after_boot_id)return false;
  }
  const reconciliation=report.reconciliation;
  if(reconciliation?.status!=='PASS'||reconciliation.run_id!==report.run_id||!Array.isArray(reconciliation.issues)||reconciliation.issues.length||reconciliation.completed_native_rounds!==30||reconciliation.provider_rounds!==30||reconciliation.provider_ledger_entries!==60||reconciliation.provider_check!=='matched'||reconciliation.wallet?.status!=='matched'||reconciliation.wallet.run_accounts!==2||reconciliation.wallet.run_transactions!==60)return false;
  const usage=report.usage?.usage;
  if(report.usage?.status!=='PASS'||report.usage.ledger_entries!==60||usage?.status!=='matched'||usage.environment!=='sandbox'||usage.operator_id!==config.operator.id||usage.core_deployment_id!==config.core_audience||usage.evidence_source!=='protected_core_settled_rounds_and_ledger'||usage.source_kind!=='operator-sandbox'||usage.currency!=='VCOIN'||usage.scale!==2||usage.commercial_invoice_eligible!==false||usage.production_enabled!==false||usage.fee_bps!==2000||usage.fee_basis!=='gross_settled_stake'||usage.rounding!=='DOWN_PER_GAME')return false;
  if(usage.period?.from!==report.started_at||usage.period.bounds!=='[from,to)'||usage.period.time_basis!=='round.finished_at'||!Number.isFinite(Date.parse(usage.period.to))||Date.parse(usage.period.to)<=Date.parse(usage.period.from)||Date.parse(usage.period.to)>Date.parse(report.finished_at)||!Number.isFinite(Date.parse(usage.as_of))||Date.parse(usage.as_of)<Date.parse(usage.period.to))return false;
  if(!Array.isArray(usage.games)||usage.games.length!==5||!OPERATOR_GAMES.every(game=>usage.games.filter(g=>g.game_id===game&&g.settled_rounds===6).length===1))return false;
  let stake=0n,payout=0n,fee=0n;
  for(const game of usage.games){if(!['coin_played_minor','payout_minor','draft_fee_minor'].every(key=>typeof game[key]==='string'&&/^(0|[1-9][0-9]*)$/.test(game[key])))return false;const played=BigInt(game.coin_played_minor),draft=BigInt(game.draft_fee_minor);if(played<=0n||draft!==played*2000n/10000n)return false;stake+=played;payout+=BigInt(game.payout_minor);fee+=draft;}
  return usage.totals?.settled_rounds===30&&usage.totals.coin_played_minor===String(stake)&&usage.totals.payout_minor===String(payout)&&usage.totals.draft_fee_minor===String(fee);
 }catch{return false;}
}
async function sourceSnapshot(config,readHealth=request){
 const operatorPlan=config.environment==='sandbox',targets=operatorPlan?{core:config.core_url,wallet:config.wallet_url,...config.engine_origins}:{core:config.core_url,wallet:config.wallet_url,uno:config.engine_origins['uno-luck'],mahjong:config.engine_origins['mahjong-wild'],skygate:config.engine_origins['skygate-5000']},out={};
 await Promise.all(Object.entries(targets).map(async([name,origin])=>{const r=await readHealth(origin+'/health',{timeout:15000});need(r.ok&&r.data.ok===true&&/^[a-f0-9]{40}$/.test(r.data.source_commit||''),'SERVICE_NOT_READY_'+name);const identity=r.data.deployment_identity||r.data.identity;need(identity?.environment===config.environment,'WRONG_SERVICE_ENVIRONMENT_'+name);if(name==='core')need(identity.deployment_id===config.core_audience&&identity.identity_bound===true&&r.data.qualification?.ready===true,'CORE_NOT_BOUND_OR_QUALIFIED');else if(name==='wallet')need(identity.core_audience===config.core_audience&&r.data.service==='softtech-reference-wallet'&&r.data.production_enabled===false,'WALLET_AUDIENCE_MISMATCH');else need(identity.core_deployment_id===config.core_audience&&identity.identity_bound===true,'ENGINE_AUDIENCE_MISMATCH_'+name);
  if(operatorPlan){need(typeof r.data.process_boot_id==='string'&&r.data.process_boot_id.length>0&&r.data.production_enabled!==true,'SANDBOX_PROCESS_ID_REQUIRED_'+name);if(OPERATOR_GAMES.includes(name))need(identity.game_id===name,'ENGINE_GAME_MISMATCH_'+name);need(r.data.source_commit===config.expected_source_commits[name]&&identity.deployment_id===config.expected_deployment_ids[name],'PINNED_SERVICE_MISMATCH_'+name);}
  out[name]={source_commit:r.data.source_commit,deployment_id:identity.deployment_id,environment:identity.environment,process_boot_id:r.data.process_boot_id||null};}));return out;
}
export function createCloudRunner({env=process.env,run=runNativeLoad,snapshot=sourceSnapshot,walletRun=runWalletConformance,chaosRun=runNativeChaos,volumeRun=runVolumeRecovery,operatorRun=runOperatorIntegration,healthRequest=request}={}){
 need(typeof env.RUNNER_READ_TOKEN==='string'&&env.RUNNER_READ_TOKEN.length>=40,'RUNNER_READ_TOKEN_REQUIRED');
 const config=configFromEnvironment(env),operatorPlan=env.QUALIFICATION_PLAN==='operator_integration',sourceNames=operatorPlan?OPERATOR_TARGETS:LEGACY_TARGETS,source=env.RAILWAY_GIT_COMMIT_SHA||env.SOURCE_COMMIT;need(/^[a-f0-9]{40}$/.test(source||''),'FULL_RUNNER_SOURCE_SHA_REQUIRED');
 if(operatorPlan)need(env.RUNNER_READ_TOKEN.length<=256&&![config.operator.secret,config.operator.wallet_secret,config.wallet_admin_token].includes(env.RUNNER_READ_TOKEN),'SEPARATE_REPORT_READER_CREDENTIAL_REQUIRED');
 const deployment=env.QUALIFICATION_RUNNER_ID||env.RAILWAY_SERVICE_ID;need(typeof deployment==='string'&&/^[-\w]{8,100}$/.test(deployment),'RUNNER_DEPLOYMENT_ID_REQUIRED');
 const dataDirectory=path.resolve(env.RUNNER_DATA_DIR||'/data');if(env.RAILWAY_SERVICE_ID)need(env.RAILWAY_VOLUME_MOUNT_PATH,'DEDICATED_RUNNER_VOLUME_REQUIRED');
 if(env.RAILWAY_VOLUME_MOUNT_PATH){const mount=realpathSync(env.RAILWAY_VOLUME_MOUNT_PATH),parent=existsSync(dataDirectory)?realpathSync(dataDirectory):dataDirectory;need(parent===mount||parent.startsWith(mount+path.sep),'RUNNER_DATA_OUTSIDE_VOLUME');}
 mkdirSync(dataDirectory,{recursive:true,mode:0o700});const reportsDirectory=path.join(dataDirectory,'reports');mkdirSync(reportsDirectory,{recursive:true,mode:0o700});
 const identity={environment:config.environment,deployment_id:deployment,core_audience:config.core_audience},identityFile=path.join(dataDirectory,'runner-identity.json');if(existsSync(identityFile))need(JSON.stringify(parse(readFileSync(identityFile,'utf8'),'INVALID_RUNNER_IDENTITY'))===JSON.stringify(identity),'RUNNER_VOLUME_IDENTITY_MISMATCH');else persist(identityFile,identity);
 const runId=env.QUALIFICATION_RUN_ID||null;need(runId===null||safeId(runId),'INVALID_RUN_ID');
 const expectedSources=operatorPlan?config.expected_source_commits:env.QUALIFICATION_EXPECTED_SOURCES_JSON?parse(env.QUALIFICATION_EXPECTED_SOURCES_JSON,'INVALID_EXPECTED_SOURCES'):null,expectedDeployments=operatorPlan?config.expected_deployment_ids:null;
 if(expectedSources)for(const name of sourceNames)need(/^[a-f0-9]{40}$/.test(expectedSources[name]||''),'FULL_EXPECTED_SOURCE_SHA_REQUIRED');
 const configFingerprint=hash(JSON.stringify({protected_config_sha256:hash(env.QUALIFICATION_CONFIG_JSON),native_transport:config.native_transport,...(operatorPlan?{core_url:config.core_url,return_url:config.return_url,wallet_url:config.wallet_url,engine_origins:config.engine_origins,expected_source_commits:expectedSources,expected_deployment_ids:expectedDeployments}:{} )})),steps=fixedPlan(env),planHash=hash(JSON.stringify({source,config_fingerprint:configFingerprint,run_id:runId,expected_sources:expectedSources,...(operatorPlan?{expected_deployments:expectedDeployments}:{}),steps})),bootId=randomUUID();
 const stateFile=runId?path.join(reportsDirectory,runId+'-plan.json'):null;
 let state={schema_version:1,classification:operatorPlan?'colocated_sandbox_operator_integration_plan':'colocated_preproduction_native_load_plan',run_id:runId,status:runId?'READY':'IDLE',environment:config.environment,core_audience:config.core_audience,runner_source_commit:source,runner_deployment_id:deployment,runner_process_boot_id:bootId,plan_hash:planHash,config_fingerprint:configFingerprint,native_transport:config.native_transport,steps:steps.map(s=>({...s,status:'NOT_STARTED',report_file:runId?runId+'-'+s.id+'.json':null})),production_enabled:false,...(operatorPlan?{external_operator_certified:false,commercial_invoice_eligible:false,capacity_qualified:false}:{})};
 if(stateFile&&existsSync(stateFile)){const old=parse(readFileSync(stateFile,'utf8'),'INVALID_SAVED_RUN_STATE');need(old.plan_hash===planHash&&old.runner_source_commit===source&&old.run_id===runId,'RUN_SOURCE_OR_CONFIGURATION_MISMATCH_USE_NEW_RUN_ID');state={...old,runner_process_boot_id:bootId};}
 const save=()=>{if(stateFile)persist(stateFile,state);};let running=null,currentReport=null;
 const progress=()=>{if(currentReport&&existsSync(currentReport)){try{const r=JSON.parse(readFileSync(currentReport,'utf8'));return {phase:state.waiting_restart?'waiting_restart':r.phase||r.progress?.phase||r.status,established_sessions:r.progress?.established??r.established_sessions??0,completed_rounds:r.progress?.completed_rounds??r.completed_rounds??0,completed_by_game:r.progress?.completed_by_game??r.completed_by_game??{},round_latency_by_game:r.progress?.round_latency_by_game??r.round_latency_by_game??{},elapsed_seconds:r.progress?.elapsed_seconds??r.actual_execution_seconds??0,completed_cases:r.cases?.length||0};}catch{}}return null;};
 const server=http.createServer((req,res)=>{
  const send=(code,value,extra={})=>{res.writeHead(code,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...extra});res.end(JSON.stringify(value));};
  try{const u=new URL(req.url,'http://runner');if(req.method!=='GET'){send(405,{error:'READ_ONLY_RUNNER'});return;}
   if(u.pathname==='/health'){send(200,{ok:true,service:'softtech-qualification-runner',identity,source_commit:source,native_transport:config.native_transport,config_fingerprint:configFingerprint,process_boot_id:bootId,uptime_seconds:Math.floor(process.uptime()),memory_rss_bytes:process.memoryUsage().rss,production_enabled:false,run_id:state.run_id,status:state.status,active_step:state.active_step||null,waiting_restart:state.waiting_restart||null,progress:progress(),completed_steps:state.steps.filter(s=>['PASS','PARTIAL'].includes(s.status)).length});return;}
   if(!equal(String(req.headers.authorization||''),'Bearer '+env.RUNNER_READ_TOKEN)){send(401,{error:'REPORT_AUTH_REQUIRED'});return;}
   if(u.search){send(400,{error:'QUERY_NOT_ALLOWED'});return;}
   if(u.pathname==='/reports'){send(200,{state,files:readdirSync(reportsDirectory).filter(f=>/^[A-Za-z0-9][A-Za-z0-9_.-]+\.json$/.test(f))});return;}
   const match=u.pathname.match(/^\/reports\/([A-Za-z0-9][A-Za-z0-9_.-]{2,140}\.json)$/);if(match){const file=path.join(reportsDirectory,match[1]);if(!existsSync(file)){send(404,{error:'REPORT_NOT_FOUND'});return;}send(200,parse(readFileSync(file,'utf8'),'INVALID_REPORT'),{'content-disposition':'attachment; filename="'+match[1]+'"'});return;}
   send(404,{error:'NOT_FOUND'});
  }catch{send(500,{error:'RUNNER_REPORT_ERROR'});}
 });server.headersTimeout=10000;server.requestTimeout=15000;
 async function waitForActualRestart(target,origin,{stage='restart'}={}){
  need((operatorPlan?['restart']:['restart','snapshot_restart','volume_restore']).includes(stage),'INVALID_RESTART_STAGE');
  const allowed={core:config.core_url,wallet:config.wallet_url,...config.engine_origins};need(allowed[target]===origin,'INVALID_RESTART_TARGET');
  const before=await healthRequest(origin+'/health',{timeout:15000});need(before.ok&&before.data.ok===true&&before.data.process_boot_id,'PRE_RESTART_PROCESS_ID_REQUIRED');
  const identityBefore=before.data.deployment_identity||before.data.identity;need(identityBefore?.environment===config.environment,'RESTART_ENVIRONMENT_MISMATCH');
  const sourceName=operatorPlan?target:({'uno-luck':'uno','mahjong-wild':'mahjong','skygate-5000':'skygate'})[target]||target,expected=state.pinned_sources?.[sourceName];need(expected&&identityBefore.deployment_id===expected.deployment_id,'RESTART_TARGET_IDENTITY_MISMATCH');need(before.data.source_commit===expected.source_commit,'SOURCE_CHANGED_BEFORE_RESTART');
  if(operatorPlan)need(boundIdentity(target,identityBefore,config)&&before.data.production_enabled!==true,'RESTART_SANDBOX_BINDING_MISMATCH');
  const requestedAt=Date.now(),deadline=requestedAt+(stage==='volume_restore'?600000:300000);let firstUnavailable=null,lastHealthy=requestedAt;
  state.waiting_restart={target,stage,deployment_id:identityBefore.deployment_id,environment:config.environment,process_boot_id_before:before.data.process_boot_id,source_commit:before.data.source_commit,requested_at:new Date(requestedAt).toISOString(),deadline:new Date(deadline).toISOString(),action:stage==='volume_restore'?'After verifying the fresh encrypted snapshot, preserve the old volume disconnected; attach a distinct empty volume, restore that exact snapshot, rotate the active backup key, and restart this same-source service. Retain platform volume IDs and backup hash as separate evidence.':stage==='snapshot_restart'?'Restart this same-source isolated native service to create a fresh startup snapshot. Verify encrypted backup upload/readback logs before the next volume_restore stage. The wallet credit barrier stays active.':'Restart this exact isolated service through the platform; no acknowledgement API exists.'};save();
  try{while(Date.now()<deadline){const began=Date.now();try{const r=await healthRequest(origin+'/health',{timeout:10000}),ready=r.ok&&r.data.ok===true&&(target!=='core'||r.data.qualification?.ready===true);if(ready&&r.data.process_boot_id&&r.data.process_boot_id!==before.data.process_boot_id){const identityAfter=r.data.deployment_identity||r.data.identity;need(JSON.stringify(identityBefore)===JSON.stringify(identityAfter),'IDENTITY_CHANGED_DURING_RESTART');need(r.data.source_commit===before.data.source_commit,'SOURCE_CHANGED_DURING_RESTART');const observed=Date.now();return {status:'PASS',target,stage,deployment_id:identityAfter.deployment_id,requested_at:new Date(requestedAt).toISOString(),observed_at:new Date(observed).toISOString(),elapsed_seconds:(observed-requestedAt)/1000,observed_recovery_seconds:firstUnavailable===null?null:(observed-firstUnavailable)/1000,maximum_observed_gap_seconds:(observed-lastHealthy)/1000,probe_interval_ms:1000,process_boot_id_before:before.data.process_boot_id,process_boot_id_after:r.data.process_boot_id,source_commit:r.data.source_commit,identity:identityAfter,verification:'Observed a new process with the same identity and source; the surrounding conformance scenario verifies durable receipt/session replay.'};}if(ready)lastHealthy=Date.now();else firstUnavailable??=began;}catch(e){if(/IDENTITY_CHANGED|SOURCE_CHANGED/.test(e.message))throw e;firstUnavailable??=began;}await new Promise(resolve=>setTimeout(resolve,1000));}throw Error('ACTUAL_PLATFORM_RESTART_NOT_OBSERVED');}finally{delete state.waiting_restart;save();}
 }
 const stepPass=(step,report)=>step.kind==='operator_integration'?operatorIntegrationPass(report,config):step.kind==='volume_recovery'?report?.status==='PARTIAL'&&report.application_checks_passed===true&&report.full_volume_recovery_certified===false&&report.cases?.length===3&&report.cases.every(c=>c.status==='PASS')&&report.reconciliation?.status==='PASS':step.kind==='wallet_conformance'?report?.status==='PASS'&&report.cases?.length===17&&report.cases.every(c=>c.status==='PASS'):step.kind==='network_restart'?report?.status==='PASS'&&report.cases?.length===12&&report.cases.every(c=>c.status==='PASS'):functionalPass(report);
 function validateSources(sources){if(operatorPlan)need(exactKeys(sources,sourceNames),'EXACT_SEVEN_SERVICE_SNAPSHOT_REQUIRED');for(const name of sourceNames){if(expectedSources)need(expectedSources[name]===sources[name]?.source_commit,'EXPECTED_SOURCE_MISMATCH_'+name);if(expectedDeployments)need(expectedDeployments[name]===sources[name]?.deployment_id&&sources[name]?.environment==='sandbox'&&typeof sources[name]?.process_boot_id==='string'&&sources[name].process_boot_id.length>0,'EXPECTED_DEPLOYMENT_MISMATCH_'+name);}}
 async function start(){
  if(!runId||running)return running;running=(async()=>{
   try{state.status='RUNNING';state.started_at??=new Date().toISOString();save();const initialSources=await snapshot(config,healthRequest);if(state.pinned_sources)for(const [name,v]of Object.entries(initialSources))need(state.pinned_sources[name]?.source_commit===v.source_commit&&state.pinned_sources[name]?.deployment_id===v.deployment_id,'SOURCE_CHANGED_BEFORE_RESUME_'+name);else state.pinned_sources=initialSources;validateSources(initialSources);save();
    for(const step of state.steps){const reportFile=path.join(reportsDirectory,step.report_file);currentReport=reportFile;
     if(existsSync(reportFile)){const prior=parse(readFileSync(reportFile,'utf8'),'INVALID_COMPLETED_REPORT');need(prior.runner?.source_commit===source&&prior.runner?.plan_hash===planHash&&prior.runner?.step_id===step.id&&prior.run_id===runId+'-'+step.id,'INCOMPLETE_OR_DIFFERENT_SOURCE_REPORT_USE_NEW_RUN_ID');const passed=stepPass(step,prior);if(operatorPlan&&!passed)step.status='FAIL';need(passed,'PREVIOUS_STEP_DID_NOT_PASS_USE_NEW_RUN_ID');step.status=prior.status;step.resumed_completed_report=true;save();continue;}
     if(operatorPlan)need(step.status==='NOT_STARTED','INCOMPLETE_STEP_WITHOUT_REPORT_USE_NEW_RUN_ID');
     const sources=await snapshot(config,healthRequest);if(state.pinned_sources){for(const [name,s]of Object.entries(sources))need(state.pinned_sources[name]?.source_commit===s.source_commit&&state.pinned_sources[name]?.deployment_id===s.deployment_id,'SOURCE_CHANGED_WITHIN_PLAN_'+name);}else state.pinned_sources=sources;
     validateSources(sources);
     state.active_step=step.id;step.status='RUNNING';step.started_at=new Date().toISOString();save();
     const options={runId:runId+'-'+step.id,reportFile},observedRestarts=[];
     const report=step.kind==='operator_integration'?await operatorRun(config,{...options,sessionsPerGame:2,roundsPerSession:2,restart:async(target,origin)=>{const proof=await waitForActualRestart(target,origin);observedRestarts.push(proof);return proof;}}):step.kind==='volume_recovery'?await volumeRun(config,{...options,restart:(_config,target,origin,restartOptions)=>waitForActualRestart(target,origin,restartOptions)}):step.kind==='wallet_conformance'?await walletRun(config,{...options,restart:()=>waitForActualRestart('wallet',config.wallet_url)}):step.kind==='network_restart'?await chaosRun(config,{...options,restart:(_config,target,origin)=>waitForActualRestart(target,origin)}):await run(config,{...options,concurrency:step.sessions,roundsPerSession:step.rounds,setupConcurrency:40,durationSeconds:step.duration_seconds,minSoakSeconds:step.min_soak_seconds||3600,thinkTimeMs:1000,recoveryRetries:0});
     report.runner={source_commit:source,plan_hash:planHash,config_fingerprint:configFingerprint,native_transport:config.native_transport,step_id:step.id,deployment_id:deployment,process_boot_id:bootId,location:operatorPlan?'dedicated_sandbox_service':'dedicated_preproduction_service',source_snapshot:sources,...(operatorPlan?{observed_restarts:observedRestarts}:{})};
     if(operatorPlan){report.phase??='finished';report.capacity_qualified??=false;report.gates={...report.gates,cleanup_complete:report.gates?.cleanup_complete===false?false:cleanupComplete(report)};if(!stepPass(step,report)){report.status='FAIL';report.error??='OPERATOR_INTEGRATION_EVIDENCE_INCOMPLETE';}}
     persist(reportFile,report);step.status=report.status;step.finished_at=new Date().toISOString();step.completed_rounds=report.completed_rounds??0;save();if(!step.kind)console.log('qualification.step_summary',JSON.stringify(completionAggregate(report,step.id)));need(stepPass(step,report),'QUALIFICATION_STEP_FAILED_'+step.id);
    }
    state.active_step=null;state.status=state.steps.every(s=>s.status==='PASS')?'PASS':'PARTIAL';state.note=operatorPlan?'Completed the fixed five-game sandbox operator integration plan. This is internal reference-wallet evidence; external operator conformance, capacity and production remain unqualified.':state.steps.some(s=>!s.kind)?'Completed native-session and latency checks; resource gates remain separate until authoritative platform metrics are attached.':'Completed the fixed conformance/restart plan; this remains internal engineering evidence and does not certify an independent external operator.';
   }catch(e){state.status='FAIL';state.error=String(e.message).slice(0,180);}
   finally{state.finished_at=new Date().toISOString();currentReport=null;save();console.log('qualification.plan_finished',JSON.stringify({run_id:state.run_id,status:state.status,error:state.error||null,completed_steps:state.steps.filter(s=>['PASS','PARTIAL'].includes(s.status)).length}));}
   return state;
  })();return running;
 }
 function interrupted(){if(state.status==='RUNNING'){state.status='INTERRUPTED';state.error='RUNNER_STOPPED_DURING_ACTIVE_PLAN';state.interrupted_at=new Date().toISOString();save();}}
 return {server,start,interrupted,getState:()=>state};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const runner=createCloudRunner();runner.server.listen(Number(process.env.PORT||8080),'0.0.0.0',()=>{console.log('qualification.runner_ready',JSON.stringify({environment:runner.getState().environment,run_configured:!!process.env.QUALIFICATION_RUN_ID}));void runner.start();});for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{runner.interrupted();runner.server.close(()=>process.exit(0));});}

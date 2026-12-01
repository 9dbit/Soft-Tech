// Reconstructed local qualification launcher. Real Core/reference wallet and
// five native servers; no callback fixture, outcome override or remote secret.
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:net';
import {openSync,closeSync} from 'node:fs';
import {mkdir,mkdtemp,realpath,access,chmod,writeFile,readFile,lstat,readlink} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
const execute=promisify(execFile),HOST='127.0.0.1';
const GAMES=[
 {name:'uno',game:'uno-luck',originEnv:'UNO_PROVIDER_ORIGIN',dbEnv:'UNO_AGENCY_DB_PATH',app:'app.provider_main:app'},
 {name:'mahjong',game:'mahjong-wild',originEnv:'MAHJONG_PROVIDER_ORIGIN',dbEnv:'MAHJONG_AGENCY_DB_PATH',app:'agency_runtime:app'},
 {name:'skygate',game:'skygate-5000',originEnv:'SKYGATE_PROVIDER_ORIGIN',dbEnv:'SKYGATE_AGENCY_DB_PATH'},
 {name:'legendball',game:'legend-ball-x1000',originEnv:'LEGEND_PROVIDER_ORIGIN',dbEnv:'LEGEND_AGENCY_DB_PATH'},
 {name:'gachamon',game:'gachamon',originEnv:'GACHAMON_PROVIDER_ORIGIN',dbEnv:'GACHAMON_AGENCY_DB_PATH'}
];
const NAMES=['wallet','core',...GAMES.map(g=>g.name)];
const opaque=()=>randomBytes(32).toString('hex'),pause=ms=>new Promise(ok=>setTimeout(ok,ms));
async function privateJSON(file,value){await writeFile(file,JSON.stringify(value,null,2)+'\n',{mode:0o600,flag:'wx'});await chmod(file,0o600);}
async function reservePort(){
 // Reject probes while a port is reserved; paused accepted sockets otherwise
 // prevent close() when Core warms its native-health cache during startup.
 const server=createServer(socket=>socket.destroy());
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,HOST,ok);});
 let released=false;return {port:server.address().port,async release(){if(released)return;released=true;await new Promise((ok,no)=>server.close(e=>e?no(e):ok()));}};
}
async function sourceIdentity(repository){
 const [{stdout:commit},{stdout:status},{stdout:diff},{stdout:untracked}]=await Promise.all([
  execute('git',['rev-parse','HEAD'],{cwd:repository}),execute('git',['status','--porcelain','--untracked-files=normal'],{cwd:repository}),
  execute('git',['diff','--no-ext-diff','--binary','HEAD','--'],{cwd:repository,maxBuffer:64*1024*1024}),
  execute('git',['ls-files','--others','--exclude-standard','-z'],{cwd:repository,maxBuffer:16*1024*1024})
 ]);
 if(!/^[a-f0-9]{40}$/.test(commit.trim()))throw Error('LOCAL_SOURCE_COMMIT_REQUIRED');
 const hash=createHash('sha256').update(commit.trim()).update('\0').update(diff);
 for(const file of untracked.split('\0').filter(Boolean).sort()){
  const full=join(repository,file),info=await lstat(full),data=info.isSymbolicLink()?Buffer.from(await readlink(full)):await readFile(full);
  hash.update('\0'+file+'\0'+(info.mode&0o777)+'\0'+data.length+'\0').update(data);
 }
 return {repository,commit:commit.trim(),source_tree_dirty:!!status.trim(),working_tree_digest:hash.digest('hex')};
}

// repositories.core is the XDPLAY root. config and configFile contain freshly
// generated local credentials and must remain private. health contains no secrets.
export async function startLocalOperatorStack({repositories,python,workDirectory}={}){
 if(Number(process.versions.node.split('.')[0])<24)throw Error('LOCAL_STACK_REQUIRES_NODE_24');
 if(!repositories||!isAbsolute(workDirectory||'')||!isAbsolute(python||''))throw Error('ABSOLUTE_LOCAL_STACK_PATHS_REQUIRED');
 const roots={};for(const name of ['core',...GAMES.map(g=>g.name)]){if(!isAbsolute(repositories[name]||''))throw Error('ABSOLUTE_REPOSITORY_REQUIRED:'+name);roots[name]=await realpath(repositories[name]);}
 await access(python);await Promise.all([
  access(join(roots.core,'provider-dashboard/server.mjs')),access(join(roots.core,'reference-wallet/server.mjs')),
  ...GAMES.map(g=>access(join(roots[g.name],g.app?(g.name==='uno'?'app/provider_main.py':'agency_runtime.py'):'server.mjs')))
 ]);
 const sources=Object.fromEntries(await Promise.all(Object.entries(roots).map(async([name,repository])=>[name,await sourceIdentity(repository)])));sources.wallet=sources.core;
 await mkdir(workDirectory,{recursive:true,mode:0o700});const directory=await mkdtemp(join(await realpath(workDirectory),'operator-stack-'));await chmod(directory,0o700);
 const suffix=randomBytes(8).toString('hex'),deploymentIds=Object.fromEntries(NAMES.map(name=>[name,'local-'+name+'-'+suffix]));
 const reservations=new Map(),records=new Map(),processes={},restartQueues=new Map();let closing=false,closePromise;
 const engineKeys=GAMES.map(g=>({id:'engine_'+g.name+'_'+randomBytes(12).toString('hex'),game:g.game,secret:opaque(),protocol_version:2,deployment_id:deploymentIds[g.name]}));
 const walletAdmin=opaque(),walletMaster=opaque(),panelMaster=opaque();
 const operator={id:'op_qualification_local_'+suffix,key_id:'st_'+randomBytes(20).toString('hex'),secret:opaque(),wallet_secret:opaque(),protocol_version:2};
 const configFile=join(directory,'config.json');
 const baseEnv={PATH:process.env.PATH||'/usr/local/bin:/usr/bin:/bin',LANG:'C.UTF-8',TZ:'UTC',NODE_ENV:'test',PYTHONUNBUFFERED:'1',PYTHONDONTWRITEBYTECODE:'1'};
 const preload=join(directory,'loopback-listeners.cjs');
 await writeFile(preload,`'use strict';
process.umask(0o077);
const net=require('node:net'),listen=net.Server.prototype.listen;
net.Server.prototype.listen=function(...args){
 if(args[0]&&typeof args[0]==='object'){
  if('path' in args[0]||'fd' in args[0])throw Error('LOCAL_STACK_TCP_LISTENER_REQUIRED');
  args[0]={...args[0],host:'127.0.0.1',exclusive:true};
 }else if(typeof args[0]==='number'||typeof args[0]==='string'&&/^\\d+$/.test(args[0])){
  if(typeof args[1]==='string')args[1]='127.0.0.1';else args.splice(1,0,'127.0.0.1');
 }else throw Error('LOCAL_STACK_TCP_LISTENER_REQUIRED');
 return Reflect.apply(listen,this,args);
};
`,{mode:0o600,flag:'wx'});
 function signal(record,value){const child=record?.child;if(!child?.pid||child.exitCode!==null||child.signalCode!==null)return;try{child.kill(value);}catch(e){if(e.code!=='ESRCH')throw e;}}
 async function stop(record){
  const child=record?.child;if(!child?.pid||child.exitCode!==null||child.signalCode!==null)return;
  const completed=new Promise(ok=>{child.once('exit',ok);child.once('error',ok);});signal(record,'SIGTERM');let timer;
  await Promise.race([completed,new Promise(ok=>{timer=setTimeout(ok,5000);})]);clearTimeout(timer);
  if(child.exitCode===null&&child.signalCode===null){record.forcedShutdowns++;signal(record,'SIGKILL');await Promise.race([completed,pause(2000)]);}
  if(child.exitCode===null&&child.signalCode===null)throw Error('LOCAL_STACK_STOP_FAILED:'+record.name);
  processes[record.name].running=false;processes[record.name].forced_shutdowns=record.forcedShutdowns;
 }
 function emergencyStop(){for(const record of records.values()){try{signal(record,'SIGTERM');}catch{}}}
 async function close(){
  if(closePromise)return closePromise;closing=true;
  closePromise=(async()=>{
   await Promise.allSettled([...restartQueues.values()]);const stopped=await Promise.allSettled(GAMES.map(g=>stop(records.get(g.name))));
   for(const name of ['core','wallet']){try{await stop(records.get(name));}catch(error){stopped.push({status:'rejected',reason:error});}}
   await Promise.allSettled([...reservations.values()].map(r=>r.release()));process.removeListener('exit',emergencyStop);
   const failed=stopped.filter(r=>r.status==='rejected');if(failed.length)throw new AggregateError(failed.map(r=>r.reason),'LOCAL_STACK_CLEANUP_FAILED');
  })();return closePromise;
 }
 function spawnService(record){
  const fd=openSync(record.logFile,'a',0o600);let child;
  try{child=spawn(record.command,record.arguments,{cwd:record.cwd,env:record.environment,stdio:['ignore',fd,fd]});}finally{closeSync(fd);}
  record.child=child;record.startError=null;record.generation++;child.once('error',()=>{record.startError='PROCESS_SPAWN_FAILED';});
  processes[record.name]={name:record.name,pid:child.pid??null,origin:record.origin,log_file:record.logFile,source_commit:sources[record.name].commit,source_tree_dirty:sources[record.name].source_tree_dirty,deployment_id:deploymentIds[record.name],generation:record.generation,running:true,forced_shutdowns:record.forcedShutdowns};
  child.once('exit',()=>{if(record.child===child)processes[record.name].running=false;});
 }
 async function probe(record){
  const response=await fetch(record.origin+'/health',{redirect:'error',signal:AbortSignal.timeout(2000)});if(!response.ok)throw Error('HEALTH_HTTP_'+response.status);
  const data=await response.json();if(!data||!(data.ok===true||record.name==='gachamon'&&data.ready===true))throw Error('HEALTH_NOT_READY');
  const bound=data.deployment_identity||data.identity||data;
  if(bound.environment!=='sandbox'||bound.deployment_id!==deploymentIds[record.name]||data.production_enabled===true)throw Error('HEALTH_DEPLOYMENT_IDENTITY_MISMATCH');
  if(record.name!=='core'&&(bound.core_deployment_id||bound.core_audience)!==deploymentIds.core)throw Error('HEALTH_CORE_AUDIENCE_MISMATCH');
  if(record.name==='core'&&data.qualification?.ready!==true)throw Error('QUALIFICATION_BOOTSTRAP_PENDING');
  if(data.source_commit!==sources[record.name].commit)throw Error('HEALTH_SOURCE_COMMIT_MISMATCH');
  return {...data,http_status:response.status,local_origin:record.origin,local_source_tree_dirty:sources[record.name].source_tree_dirty,local_source_tree_digest:sources[record.name].working_tree_digest};
 }
 async function waitReady(record,previousBootId){
  const deadline=Date.now()+45000;let last='NOT_STARTED';
  while(Date.now()<deadline){
   if(record.startError||record.child.exitCode!==null||record.child.signalCode!==null)throw Error('LOCAL_STACK_START_FAILED:'+record.name+'; inspect private log '+record.logFile);
   try{const status=await probe(record);if(previousBootId&&status.process_boot_id===previousBootId)throw Error('PROCESS_BOOT_ID_DID_NOT_CHANGE');if(previousBootId&&!status.process_boot_id)throw Error('PROCESS_BOOT_ID_DISAPPEARED');record.lastHealth=status;return status;}
   catch(error){last=/^[A-Z0-9_]+$/.test(error.message)?error.message:'HEALTH_UNREACHABLE';processes[record.name].last_health_error=last;}await pause(150);
  }
  throw Error('LOCAL_STACK_HEALTH_TIMEOUT:'+record.name+':'+last+'; inspect private log '+record.logFile);
 }
 const aliases=new Map(NAMES.map(n=>[n,n]));for(const g of GAMES)aliases.set(g.game,g.name);aliases.set('legend','legendball');aliases.set('reference-wallet','wallet');
 async function health(){if(closing)throw Error('LOCAL_STACK_CLOSED');return Object.fromEntries(await Promise.all([...records].map(async([name,r])=>[name,await probe(r)])));}
 async function restart(name){
  const canonical=aliases.get(name);if(!canonical||!records.has(canonical))throw Error('UNKNOWN_LOCAL_STACK_SERVICE');if(closing)throw Error('LOCAL_STACK_CLOSED');
  const task=(restartQueues.get(canonical)||Promise.resolve()).catch(()=>{}).then(async()=>{
   if(closing)throw Error('LOCAL_STACK_CLOSED');const source=sources[canonical],currentSource=await sourceIdentity(source.repository);
   if(source.commit!==currentSource.commit||source.working_tree_digest!==currentSource.working_tree_digest)throw Error('LOCAL_STACK_SOURCE_CHANGED_START_NEW_RUN:'+canonical);
   const record=records.get(canonical),previous=await probe(record),previousPid=record.child.pid;await stop(record);spawnService(record);
   try{const current=await waitReady(record,previous.process_boot_id);if(record.child.pid===previousPid)throw Error('LOCAL_STACK_PROCESS_DID_NOT_RESTART');return {...current,local_restart:{name:canonical,previous_pid:previousPid,pid:record.child.pid,previous_boot_id:previous.process_boot_id||null,boot_id:current.process_boot_id||null,generation:record.generation,forced_shutdowns:record.forcedShutdowns}};}
   catch(error){await stop(record);throw error;}
  });restartQueues.set(canonical,task);try{return await task;}finally{if(restartQueues.get(canonical)===task)restartQueues.delete(canonical);}
 }
 try{
  await Promise.all(NAMES.map(async name=>reservations.set(name,await reservePort())));
  const origins=Object.fromEntries(NAMES.map(n=>[n,'http://'+HOST+':'+reservations.get(n).port]));
  const config={environment:'sandbox',allow_local:true,allow_small_test:true,classification:'local_real_native_reference_wallet',production_enabled:false,external_operator_certified:false,
   core_audience:deploymentIds.core,core_url:origins.core,wallet_url:origins.wallet,wallet_admin_token:walletAdmin,currency:'VCOIN',scale:2,return_url:origins.core,operator,games:GAMES.map(g=>g.game),
   currency_display:{transaction:{code:'VCOIN',scale:2},display:{code:'IDR',scale:0,symbol:'Rp',rate:{numerator:'1',denominator:'1'}},locale:'id-ID',rounding:'HALF_UP'},
   engine_origins:Object.fromEntries(GAMES.map(g=>[g.game,origins[g.name]])),thresholds:{request_error_rate:0.01,round_p95_ms:10000},test_balance_minor:'100000000000',local_stack_directory:directory};
  await privateJSON(configFile,config);await privateJSON(join(directory,'source-provenance.json'),{scope:'local_processes_real_engines_reference_wallet',sources,deployment_ids:deploymentIds,remote_deployment:false,production_enabled:false});
  for(const name of NAMES){
   const dir=join(directory,name);await mkdir(dir,{mode:0o700});const game=GAMES.find(g=>g.name===name);
   // Existing health readers use RAILWAY_GIT_COMMIT_SHA as a source label. No
   // Railway service/project/credential/volume variables are inherited.
   const common={...baseEnv,PORT:String(reservations.get(name).port),SOURCE_COMMIT:sources[name].commit,RAILWAY_GIT_COMMIT_SHA:sources[name].commit};
   let environment,cwd,command=process.execPath,args;
   if(name==='wallet'){
    cwd=join(roots.core,'reference-wallet');environment={...common,WALLET_ENVIRONMENT:'sandbox',WALLET_DEPLOYMENT_ID:deploymentIds.wallet,WALLET_CORE_AUDIENCE:deploymentIds.core,WALLET_DB_PATH:join(dir,'wallet.sqlite'),WALLET_MASTER_KEY:walletMaster,WALLET_ADMIN_TOKEN:walletAdmin,WALLET_TEST_CONTROL_ENABLED:'true'};
   }else if(name==='core'){
    cwd=join(roots.core,'provider-dashboard');environment={...common,CORE_ENVIRONMENT:'sandbox',CORE_DEPLOYMENT_ID:deploymentIds.core,CORE_DB_PATH:join(dir,'core.sqlite'),CORE_PUBLIC_ORIGIN:origins.core,
     PANEL_SESSION_SECRET:panelMaster,PANEL_ADMIN_PASSWORD:opaque(),PANEL_AUDITOR_PASSWORD:opaque(),CORE_ENGINE_KEYS_JSON:JSON.stringify(engineKeys),CORE_OPERATOR_V2_ENABLED:'true',CORE_ALLOWED_WALLET_ORIGINS:origins.wallet,
     CORE_QUALIFICATION_ENABLED:'true',CORE_QUALIFICATION_CONFIG_JSON:JSON.stringify(config),CORE_QUALIFICATION_WALLET_ORIGINS:origins.wallet,OFFSITE_BACKUP_ENABLED:'false',...Object.fromEntries(GAMES.map(g=>[g.originEnv,origins[g.name]]))};
   }else{
    cwd=roots[name];const key=engineKeys.find(k=>k.game===game.game);
    environment={...common,AGENCY_WALLET_MODE:'sandbox',AGENCY_ENVIRONMENT:'sandbox',AGENCY_DEPLOYMENT_ID:deploymentIds[name],AGENCY_CORE_DEPLOYMENT_ID:deploymentIds.core,AGENCY_WALLET_ORIGIN:origins.core,AGENCY_WALLET_KEY_ID:key.id,AGENCY_WALLET_SECRET:key.secret,AGENCY_WALLET_LOCAL_QA:'1',[game.dbEnv]:join(dir,'native.sqlite'),ENGINE_BACKUP_ENABLED:'false'};
    if(['legendball','skygate'].includes(name))environment.SKYGATE_RELEASE_DIR=join(dir,'releases');
    if(game.app){command=python;args=['-c',"import os,runpy;os.umask(0o077);runpy.run_module('uvicorn',run_name='__main__')",game.app,'--host',HOST,'--port',common.PORT,'--workers','1','--no-access-log','--log-level','warning'];}
   }
   args??=['--require',preload,'server.mjs'];const logFile=join(dir,'service.log');await writeFile(logFile,'',{mode:0o600,flag:'wx'});await privateJSON(join(dir,'environment.json'),environment);
   records.set(name,{name,cwd,command,arguments:args,environment,origin:origins[name],logFile,generation:0,forcedShutdowns:0,child:null});
  }
  process.once('exit',emergencyStop);
  await reservations.get('wallet').release();spawnService(records.get('wallet'));await waitReady(records.get('wallet'));
  await Promise.all(GAMES.map(async g=>{await reservations.get(g.name).release();spawnService(records.get(g.name));await waitReady(records.get(g.name));}));
  // Natives start first so Core's initial health sweep reaches real listeners.
  await reservations.get('core').release();spawnService(records.get('core'));await waitReady(records.get('core'));
  const initialHealth=await health();return {config,configFile,directory,processes,sources,initialHealth,health,restart,close};
 }catch(error){await close();throw error;}
}

import {randomUUID,createHash} from 'node:crypto';
import {getSampleCurrency,convertMinor,formatMinor} from './commercial-v2.mjs';

// Browser-scoped synthetic workspace only. Never import actual player data or
// accept wallet credentials. No game launch, debit, credit or session admission.
const fail=code=>{throw Error(code);};
function exact(input,keys){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!keys.includes(k))||keys.some(k=>!Object.hasOwn(input,k)))fail('INVALID_FIELDS');
}
function operator(workspace,id,enabled=false){
 const op=workspace.operators.find(x=>x.id===id&&x.environment==='development');
 if(!op)fail('OPERATOR_NOT_FOUND');
 if(enabled&&op.status!=='enabled')fail('OPERATOR_SUSPENDED');
 return op;
}
function bounded(n,min,max,code){if(!Number.isSafeInteger(n)||n<min||n>max)fail(code);return n;}
function dateOnly(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))fail('INVALID_DATE');
 const d=new Date(value+'T00:00:00Z');
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value||value<'2020-01-01'||value>'2100-12-31')fail('INVALID_DATE');
 return value;
}
export const profileVersions=w=>Array.isArray(w.commercial_v2_profiles)?w.commercial_v2_profiles:[];
export const samplePlayers=w=>Array.isArray(w.commercial_v2_players)?w.commercial_v2_players:[];
export function saveSampleProfile(workspace,input,now){
 exact(input,['operator_id','expected_version','company_label','website_domain','return_origin','billing_timezone','session_limit','usage_limit_minor','contract_start']);
 const op=operator(workspace,input.operator_id);
 const versions=profileVersions(workspace),mine=versions.filter(x=>x.operator_id===op.id),old=mine.at(-1);
 bounded(input.expected_version,0,30,'INVALID_VERSION');
 if(input.expected_version!==(old?.version??0))fail('STALE_VERSION');
 if(versions.length>=300||mine.length>=30)fail('DEVELOPMENT_LIMIT');
 if(typeof input.company_label!=='string'||!/^TEST [A-Z0-9][A-Z0-9 -]{1,59}$/.test(input.company_label))fail('SYNTHETIC_COMPANY_REQUIRED');
 if(typeof input.website_domain!=='string'||!/^test-[a-z0-9-]{1,48}\.invalid$/.test(input.website_domain))fail('SYNTHETIC_DOMAIN_REQUIRED');
 if(input.return_origin!=='https://'+input.website_domain)fail('SYNTHETIC_RETURN_ORIGIN_REQUIRED');
 if(typeof input.billing_timezone!=='string'||input.billing_timezone.length>64)fail('INVALID_TIMEZONE');
 let timezone;
 try{timezone=new Intl.DateTimeFormat('en',{timeZone:input.billing_timezone}).resolvedOptions().timeZone;}catch{fail('INVALID_TIMEZONE');}
 if(typeof input.usage_limit_minor!=='string'||!/^(0|[1-9][0-9]{0,17})$/.test(input.usage_limit_minor))fail('INVALID_USAGE_LIMIT');
 const result={operator_id:op.id,version:(old?.version??0)+1,company_label:input.company_label,website_domain:input.website_domain,return_origin:input.return_origin,billing_timezone:timezone,session_limit:bounded(input.session_limit,1,100000,'INVALID_SESSION_LIMIT'),usage_limit_minor:input.usage_limit_minor,contract_start:dateOnly(input.contract_start),effective_at:now,environment:'development',integration_health:'not_connected',commercial_agreement_status:'unapproved',allowed_games_snapshot:[...op.games],synthetic_only:true};
 if(!Number.isSafeInteger(now)||now<0||old&&now<old.effective_at)fail('INVALID_EFFECTIVE_DATE');
 workspace.commercial_v2_profiles=[...versions,result];
 return result;
}
export function resolveSamplePlayer(workspace,input,now){
 exact(input,['operator_id','sample_ref','currency_version']);
 const op=operator(workspace,input.operator_id,true);
 if(typeof input.sample_ref!=='string'||!/^TEST-P[0-9]{6}$/.test(input.sample_ref))fail('SYNTHETIC_PLAYER_REF_REQUIRED');
 bounded(input.currency_version,1,30,'INVALID_VERSION');
 if(!Number.isSafeInteger(now)||now<0)fail('INVALID_EFFECTIVE_DATE');
 const config=getSampleCurrency(workspace,op.id,input.currency_version);
 const records=samplePlayers(workspace),old=records.find(x=>x.operator_id===op.id&&x.sample_ref===input.sample_ref);
 if(old&&now<old.last_resolution_at)fail('INVALID_EFFECTIVE_DATE');
 if(!old&&records.length>=300)fail('DEVELOPMENT_LIMIT');
 // Rehearse legacy currency-key mapping without altering old player keys.
 // The derived legacy ID is not used as the permanent ID or fingerprint.
 const legacy='pl_'+createHash('sha256').update(op.id+'\n'+input.sample_ref+'\n'+config.transaction.code).digest('hex').slice(0,40);
 const aliases=old?.legacy_aliases??[];
 const version=old?.currency_versions??[];
 const result={operator_id:op.id,sample_ref:input.sample_ref,player_id:old?.player_id??'xp_'+randomUUID(),fingerprint:old?.fingerprint??'xf_'+randomUUID(),first_resolution_at:old?.first_resolution_at??now,last_resolution_at:now,legacy_aliases:[...new Set([...aliases,legacy])],currency_versions:[...new Set([...version,config.version])],environment:'development',synthetic_only:true};
 workspace.commercial_v2_players=old?records.map(x=>x===old?result:x):[...records,result];
 return result;
}
export function displaySampleAmount(workspace,input){
 exact(input,['operator_id','currency_version','amount_minor']);
 operator(workspace,input.operator_id);
 bounded(input.currency_version,1,30,'INVALID_VERSION');
 const config=getSampleCurrency(workspace,input.operator_id,input.currency_version);
 const amount=convertMinor(input.amount_minor,config.display,config.rounding);
 return {operator_id:config.operator_id,currency_version:config.version,transaction_minor:input.amount_minor,transaction_code:config.transaction.code,display_minor:amount,display_code:config.display.code,display_text:formatMinor(amount,config.display,config.locale,config.display.symbol),synthetic_only:true,production_enabled:false};
}
export function workspaceV2View(workspace){
 return {profiles:profileVersions(workspace),players:samplePlayers(workspace)};
}

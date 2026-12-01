// Read-only analytics over persisted synthetic reconciliation runs.
// Historical rows without a player or tariff snapshot remain unattributed.
import {sampleUsageRuns} from './usage-v2.mjs';
import {convertMinor,roundRational} from './commercial-v2.mjs';
const fail=code=>{throw Error(code);};
const statuses=['matched','attention','pending','excluded'];
const ident=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(x);
const stamp=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const number=(x,low,high)=>{if(typeof x!=='string'||!/^(0|[1-9]\d{0,5})$/.test(x)||Number(x)<low||Number(x)>high)fail('INVALID_PAGE');return Number(x);};
const fields=['operator_id','game_id','player_id','status','q','from','to','page','limit'];
export function analyticsFilters(entries){
 const result={};
 for(const [k,v] of entries){if(!fields.includes(k)||Object.hasOwn(result,k))fail('INVALID_FILTERS');result[k]=v;}
 for(const k of ['operator_id','game_id','player_id'])if(Object.hasOwn(result,k)&&!ident(result[k]))fail('INVALID_FILTERS');
 if(result.status!==undefined&&!statuses.includes(result.status))fail('INVALID_FILTERS');
 if(result.q!==undefined&&(typeof result.q!=='string'||result.q.length>120||/[\x00-\x1f\x7f]/.test(result.q)))fail('INVALID_FILTERS');
 for(const k of ['from','to'])if(result[k]!==undefined&&!stamp(result[k]))fail('INVALID_DATE');
 if(result.from&&result.to&&result.from>result.to)fail('INVALID_DATE_RANGE');
 return {...result,page:result.page===undefined?1:number(result.page,1,10000),limit:result.limit===undefined?25:number(result.limit,1,100)};
}
export function transactionRows(w){
 const rows=[];
 for(const run of sampleUsageRuns(w)){
  if(run.synthetic_only!==true||run.commercial_invoice_eligible!==false)fail('INVALID_SAMPLE_SOURCE');
  for(const result of run.result.results){
   const usage=run.provider.filter(x=>x.reference===result.reference);
   const receipts=run.operator_fixture_receipts.filter(x=>x.reference===result.reference);
   const u=usage[0],r=receipts[0],source=u||r;
   if(!source||source.operator_id!==run.operator_id||source.game_id!==run.game_id)fail('INVALID_SAMPLE_SOURCE');
   const matched=result.status==='matched'&&usage.length===1&&receipts.length===1&&u.state==='completed'&&u.currency===run.currency_snapshot.transaction.code&&u.scale===run.currency_snapshot.transaction.scale;
   if(result.status==='matched'&&!matched)fail('INVALID_SAMPLE_SOURCE');
   const net=matched?String(BigInt(u.gross_minor)-BigInt(u.returns_minor)):null;
   const valuation=matched?convertMinor(net,run.currency_snapshot.reference,run.currency_snapshot.rounding):null;
   rows.push({
    reference:result.reference,run_id:run.run_id,usage_id:result.usage_id,receipt_id:result.receipt_id,
    operator_id:run.operator_id,game_id:run.game_id,session_id:source.session_id,
    player_id:run.player_snapshot?.player_id??null,fingerprint:run.player_snapshot?.fingerprint??null,
    timestamp:run.created_at,currency:source.currency,scale:source.scale,currency_version:run.currency_version,
    gross_minor:u?.gross_minor??null,returns_minor:u?.returns_minor??null,net_eligible_minor:net,
    reference_currency:matched?run.currency_snapshot.reference.code:null,reference_scale:matched?run.currency_snapshot.reference.scale:null,reference_net_minor:valuation,
    state:source.state,reconciliation_status:result.status,issues:[...result.codes],
    policy_id:run.policy_snapshot?.policy_id??null,synthetic_only:true,commercial_invoice_eligible:false
   });
  }
 }
 return rows.sort((a,b)=>b.timestamp-a.timestamp||a.reference.localeCompare(b.reference));
}
function filtered(w,f){
 const low=f.from?Date.parse(f.from+'T00:00:00Z'):-Infinity,high=f.to?Date.parse(f.to+'T00:00:00Z')+86400000:Infinity;
 const q=f.q?.toLowerCase();
 return transactionRows(w).filter(r=>
  (!f.operator_id||r.operator_id===f.operator_id)&&(!f.game_id||r.game_id===f.game_id)&&(!f.player_id||r.player_id===f.player_id)&&(!f.status||r.reconciliation_status===f.status)&&r.timestamp>=low&&r.timestamp<high&&
  (!q||[r.reference,r.run_id,r.usage_id,r.receipt_id,r.operator_id,r.game_id,r.session_id,r.player_id,r.fingerprint].some(v=>typeof v==='string'&&v.toLowerCase().includes(q))));
}
function aggregate(rows,dimension){
 const map=new Map();
 for(const r of rows){
  if(r.reconciliation_status!=='matched')continue;
  const group=dimension?r[dimension]:null,key=JSON.stringify([group,r.currency,r.scale]);
  let a=map.get(key);
  if(!a){a={group,currency:r.currency,scale:r.scale,matched_count:0,gross:0n,returned:0n,net:0n};map.set(key,a);}
  a.matched_count++;a.gross+=BigInt(r.gross_minor);a.returned+=BigInt(r.returns_minor);a.net+=BigInt(r.net_eligible_minor);
 }
 return [...map.values()].map(({gross,returned,net,...a})=>({...a,gross_minor:String(gross),returns_minor:String(returned),net_minor:String(net)}));
}
export function sampleAnalytics(w,f){
 const all=filtered(w,f),offset=(f.page-1)*f.limit,reference=new Map();
 for(const r of all.filter(x=>x.reconciliation_status==='matched')){
  const key=JSON.stringify([r.reference_currency,r.reference_scale]);
  const item=reference.get(key)||{currency:r.reference_currency,scale:r.reference_scale,net:0n};
  item.net+=BigInt(r.reference_net_minor);reference.set(key,item);
 }
 return {scope:'development_reconciliation_fixtures',synthetic_only:true,commercial_invoice_eligible:false,production_enabled:false,
  total_rows:all.length,page:f.page,limit:f.limit,rows:all.slice(offset,offset+f.limit),
  status_counts:Object.fromEntries(statuses.map(s=>[s,all.filter(r=>r.reconciliation_status===s).length])),
  attributed_players:new Set(all.filter(r=>r.player_id!==null).map(r=>JSON.stringify([r.operator_id,r.player_id]))).size,
  raw_totals:aggregate(all,null),by_operator:aggregate(all,'operator_id'),by_game:aggregate(all,'game_id'),by_player:aggregate(all,'player_id'),
  reference_totals:[...reference.values()].map(({net,...x})=>({...x,net_minor:String(net)})),valuation_method:'sum_of_per_event_rounded_snapshot_net',
  live_session_metrics:null,recognized_revenue:null
 };
}
export function transactionDetail(w,reference){
 if(!ident(reference))fail('TRANSACTION_NOT_FOUND');
 const row=transactionRows(w).find(x=>x.reference===reference);
 if(!row)fail('TRANSACTION_NOT_FOUND');
 const run=sampleUsageRuns(w).find(x=>x.run_id===row.run_id);
 return {row,provider_evidence:run.provider.filter(x=>x.reference===reference),operator_fixture_receipts:run.operator_fixture_receipts.filter(x=>x.reference===reference),currency_snapshot:structuredClone(run.currency_snapshot),policy_snapshot:structuredClone(run.policy_snapshot??null),synthetic_only:true,commercial_invoice_eligible:false};
}
const columns=['reference','run_id','usage_id','receipt_id','operator_id','game_id','session_id','player_id','fingerprint','timestamp','currency','scale','currency_version','gross_minor','returns_minor','net_eligible_minor','reference_currency','reference_scale','reference_net_minor','state','reconciliation_status','issues','policy_id','synthetic_only','commercial_invoice_eligible'];
export function csvCell(value){
 let s=Array.isArray(value)?value.join('; '):String(value??'');
 if(/^[\s]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
}
export function sampleAnalyticsCSV(w,f){
 return [columns.join(','),...filtered(w,f).map(r=>columns.map(k=>csvCell(r[k])).join(','))].join('\r\n')+'\r\n';
}
// Calculate a NONPAYABLE draft preview from one completely reconciled run.
// No invoice record, issuance, payment, actual access or purchase revenue.
export function sampleInvoicePreview(w,runId){
 const run=sampleUsageRuns(w).find(x=>x.run_id===runId);
 if(!run)fail('RUN_NOT_FOUND');
 if(run.result.status!=='matched'||run.result.matched_count<1)fail('COMPLETE_MATCH_REQUIRED');
 const p=run.policy_snapshot;
 if(!p)fail('HISTORICAL_POLICY_REQUIRED');
 if(!['gross_usage','net_consumption'].includes(p.model))fail('SOURCE_EVIDENCE_UNAVAILABLE');
 const rows=transactionRows(w).filter(x=>x.run_id===runId&&x.reconciliation_status==='matched');
 if(rows.length!==run.result.matched_count)fail('INVALID_SAMPLE_SOURCE');
 const c=run.currency_snapshot,rate=c.invoice.rate;
 const gross=rows.reduce((s,r)=>s+BigInt(r.gross_minor),0n),returned=rows.reduce((s,r)=>s+BigInt(r.returns_minor),0n);
 const basis=p.model==='gross_usage'?gross:gross-returned;
 const fee=roundRational(basis*BigInt(rate.numerator)*BigInt(p.fee_bps),BigInt(rate.denominator)*10000n,c.rounding);
 return {notice:'SAMPLE CALCULATION - NOT AN INVOICE - NOT PAYABLE',run_id:runId,operator_id:run.operator_id,game_id:run.game_id,currency_version:run.currency_version,policy_id:p.policy_id,policy_version:p.version,model:p.model,fee_bps:p.fee_bps,gross_minor:String(gross),returns_minor:String(returned),net_minor:String(gross-returned),basis_minor:String(basis),transaction_currency:c.transaction.code,invoice_currency:c.invoice.code,invoice_scale:c.invoice.scale,fee_minor:String(fee),reference_ids:rows.map(x=>x.reference),currency_snapshot:structuredClone(c),policy_snapshot:structuredClone(p),synthetic_only:true,commercial_invoice_eligible:false,production_enabled:false};
}

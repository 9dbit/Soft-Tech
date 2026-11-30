// Pure synthetic evidence reconciliation. A match is NOT wallet authorization,
// proof of real funds, commercial qualification or an invoice.
const STATES=new Set(['completed','pending','rejected','reversed']);
const amount=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,23})$/.test(x);
const identifier=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(x);
function valid(row){
 return !!row&&identifier(row.id)&&identifier(row.reference)&&identifier(row.operator_id)&&identifier(row.game_id)&&identifier(row.session_id)&&typeof row.currency==='string'&&/^[A-Z][A-Z0-9]{1,11}$/.test(row.currency)&&Number.isInteger(row.scale)&&row.scale>=0&&row.scale<=8&&amount(row.gross_minor)&&amount(row.returns_minor)&&BigInt(row.returns_minor)<=BigInt(row.gross_minor)&&STATES.has(row.state)&&row.synthetic_only===true;
}
export function reconcileSyntheticBatch({operator_id,game_id,usage,receipts}){
 if(!identifier(operator_id)||!identifier(game_id)||!Array.isArray(usage)||!Array.isArray(receipts)||usage.length>500||receipts.length>500)throw Error('INVALID_SYNTHETIC_BATCH');
 const issues=[],results=[],totals=new Map(),left=new Map(),right=new Map();
 const add=(reference,code,side)=>issues.push({reference,code,...(side?{side}:{})});
 const ingest=(rows,map,side)=>{
  const ids=new Set();
  for(const r of rows){
   if(!valid(r)){add(null,'INVALID_EVIDENCE',side);continue;}
   if(r.operator_id!==operator_id||r.game_id!==game_id){add(r.reference,'SCOPE_MISMATCH',side);continue;}
   if(ids.has(r.id))add(r.reference,'DUPLICATE_ID',side);
   ids.add(r.id);
   const group=map.get(r.reference)||[];group.push(r);map.set(r.reference,group);
  }
 };
 ingest(usage,left,'provider');ingest(receipts,right,'operator_fixture');
 const duplicateIds=(map)=>{const ids=new Map();for(const rows of map.values())for(const r of rows)ids.set(r.id,(ids.get(r.id)||0)+1);return ids;};
 const leftIds=duplicateIds(left),rightIds=duplicateIds(right);
 for(const reference of new Set([...left.keys(),...right.keys()])){
  const a=left.get(reference)||[],b=right.get(reference)||[];
  let codes=[];
  if(a.length>1)codes.push('DUPLICATE_USAGE');
  if(b.length>1)codes.push('DUPLICATE_RECEIPT');
  if(!a.length)codes.push('UNEXPECTED_RECEIPT');
  if(!b.length)codes.push('MISSING_RECEIPT');
  if(a.some(r=>leftIds.get(r.id)>1)||b.some(r=>rightIds.get(r.id)>1))codes.push('DUPLICATE_ID');
  if(a.length===1&&b.length===1){
   const u=a[0],r=b[0];
   if(u.session_id!==r.session_id)codes.push('SESSION_MISMATCH');
   if(u.currency!==r.currency||u.scale!==r.scale)codes.push('CURRENCY_MISMATCH');
   if(u.gross_minor!==r.gross_minor||u.returns_minor!==r.returns_minor)codes.push('AMOUNT_MISMATCH');
   if(u.state!==r.state)codes.push('STATE_MISMATCH');
   if(u.state==='pending'||r.state==='pending')codes.push('PENDING_EVIDENCE');
  }
  codes=[...new Set(codes)];
  for(const code of codes)if(code!=='DUPLICATE_ID'||!issues.some(i=>i.reference===reference&&i.code===code))add(reference,code);
  const u=a[0],r=b[0];
  const invalidScope=issues.some(i=>i.reference===reference&&['SCOPE_MISMATCH','INVALID_EVIDENCE'].includes(i.code));
  const status=codes.length||invalidScope?codes.length===1&&codes[0]==='PENDING_EVIDENCE'&&!invalidScope?'pending':'attention':u.state==='completed'?'matched':'excluded';
  results.push({reference,usage_id:u?.id??null,receipt_id:r?.id??null,status,codes,synthetic_only:true,commercial_invoice_eligible:false});
  if(status==='matched'){
   const key=JSON.stringify([u.currency,u.scale]);
   const t=totals.get(key)||{currency:u.currency,scale:u.scale,count:0,gross:0n,returned:0n};
   t.count++;t.gross+=BigInt(u.gross_minor);t.returned+=BigInt(u.returns_minor);totals.set(key,t);
  }
 }
 const grouped=[...totals.values()].map(t=>({currency:t.currency,scale:t.scale,count:t.count,gross_minor:String(t.gross),returns_minor:String(t.returned),net_minor:String(t.gross-t.returned)}));
 return {status:issues.some(i=>i.code!=='PENDING_EVIDENCE')?'attention':issues.length?'pending':!results.length?'no_activity':'matched',provider_count:usage.length,receipt_count:receipts.length,matched_count:results.filter(x=>x.status==='matched').length,excluded_count:results.filter(x=>x.status==='excluded').length,issues,results,matched_totals_by_currency:grouped,synthetic_only:true,commercial_invoice_eligible:false};
}

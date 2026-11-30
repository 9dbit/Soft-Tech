// XDPLAY V2 sandbox calculation foundation. Never authorizes a payment, wallet
// movement, commercial contract, game access, or invoice. Synthetic inputs only.
const invalid = code => { throw new Error(code); };
const own = (x,k) => Object.prototype.hasOwnProperty.call(x,k);
function exactObject(x,fields){
  if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).some(k=>!fields.includes(k)))invalid('INVALID_FIELDS');
}
function integer(x,code='INVALID_AMOUNT'){
  if(typeof x!=='string'||!/^(0|[1-9][0-9]{0,23})$/.test(x))invalid(code);
  return BigInt(x);
}
function positive(x){const n=integer(x,'INVALID_RATE');if(n===0n)invalid('INVALID_RATE');return n;}
function currency(x){if(typeof x!=='string'||!/^[A-Z][A-Z0-9]{1,11}$/.test(x))invalid('INVALID_CURRENCY');return x;}
function scale(x){if(!Number.isInteger(x)||x<0||x>8)invalid('INVALID_SCALE');return x;}
function label(x,max){if(typeof x!=='string'||!x.trim()||x.length>max||/[\x00-\x1f\x7f]/.test(x))invalid('INVALID_LABEL');return x;}
function rounding(x){if(!['HALF_UP','HALF_EVEN','DOWN'].includes(x))invalid('INVALID_ROUNDING');return x;}
function gcd(a,b){while(b){[a,b]=[b,a%b];}return a;}
function rate(n,d){const a=positive(n),b=positive(d),g=gcd(a,b);return {numerator:String(a/g),denominator:String(b/g)};}
export function roundRational(n,d,policy){
  rounding(policy);
  if(typeof n!=='bigint'||typeof d!=='bigint'||n<0n||d<=0n)invalid('INVALID_RATIONAL');
  const q=n/d,r=n%d;
  if(policy==='DOWN')return q;
  if(r*2n>d)return q+1n;
  if(r*2n<d)return q;
  return policy==='HALF_UP'||q%2n===1n?q+1n:q;
}
const CONFIG_FIELDS=['operator_id','expected_version','transaction_code','transaction_scale','display_code','display_scale','display_name','display_symbol','display_rate_n','display_rate_d','reference_code','reference_scale','reference_rate_n','reference_rate_d','invoice_code','invoice_scale','invoice_rate_n','invoice_rate_d','rounding','locale'];
export function validateCurrencyConfig(input){
  exactObject(input,CONFIG_FIELDS);
  if(typeof input.operator_id!=='string'||!/^op_dev_[\w-]{1,80}$/.test(input.operator_id))invalid('INVALID_OPERATOR');
  if(!Number.isSafeInteger(input.expected_version)||input.expected_version<0)invalid('INVALID_VERSION');
  const transaction={code:currency(input.transaction_code),scale:scale(input.transaction_scale)};
  const display={code:currency(input.display_code),scale:scale(input.display_scale),name:label(input.display_name,40),symbol:label(input.display_symbol,12),rate:rate(input.display_rate_n,input.display_rate_d)};
  const reference={code:currency(input.reference_code),scale:scale(input.reference_scale),rate:rate(input.reference_rate_n,input.reference_rate_d)};
  const invoice={code:currency(input.invoice_code),scale:scale(input.invoice_scale),rate:rate(input.invoice_rate_n,input.invoice_rate_d)};
  const all=[{...transaction,rate:{numerator:'1',denominator:'1'}},display,reference,invoice];
  for(const a of all)for(const b of all)if(a.code===b.code&&(a.scale!==b.scale||a.rate.numerator!==b.rate.numerator||a.rate.denominator!==b.rate.denominator))invalid('INCONSISTENT_CURRENCY');
  if(typeof input.locale!=='string'||input.locale.length>32)invalid('INVALID_LOCALE');
  let locale;try{locale=Intl.getCanonicalLocales(input.locale)[0];}catch{invalid('INVALID_LOCALE');}
  if(!locale||!Intl.NumberFormat.supportedLocalesOf([locale]).length)invalid('INVALID_LOCALE');
  return {operator_id:input.operator_id,transaction,display,reference,invoice,rounding:rounding(input.rounding),locale};
}
export function currencyVersions(workspace){
  return Array.isArray(workspace.commercial_v2_currencies)?workspace.commercial_v2_currencies:[];
}
export function saveSampleCurrency(workspace,input,now){
  const config=validateCurrencyConfig(input);
  const operator=workspace.operators.find(x=>x.id===config.operator_id&&x.environment==='development');
  if(!operator)invalid('OPERATOR_NOT_FOUND');
  const versions=currencyVersions(workspace),existing=versions.filter(x=>x.operator_id===operator.id);
  const latest=existing.at(-1);
  if(input.expected_version!==(latest?.version??0))invalid('STALE_VERSION');
  if(existing.length>=30||versions.length>=300)invalid('DEVELOPMENT_LIMIT');
  if(!Number.isSafeInteger(now)||now<0||latest&&now<latest.effective_at)invalid('INVALID_EFFECTIVE_DATE');
  const result={...config,version:(latest?.version??0)+1,effective_at:now,environment:'development',synthetic_only:true};
  workspace.commercial_v2_currencies=[...versions,result];
  return result;
}
export function getSampleCurrency(workspace,operatorId,version){
  if(!workspace.operators.some(x=>x.id===operatorId&&x.environment==='development'))invalid('OPERATOR_NOT_FOUND');
  const records=currencyVersions(workspace).filter(x=>x.operator_id===operatorId);
  if(version!==undefined&&(!Number.isSafeInteger(version)||version<1))invalid('INVALID_VERSION');
  const selected=version===undefined?records.at(-1):records.find(x=>x.version===version);
  if(!selected)invalid('CURRENCY_CONFIG_REQUIRED');
  return selected;
}
// Rates are exact ratios of target minor units to transaction minor units.
// Apply the rate and percentage as one rational operation; round only once.
export function convertMinor(amount,target,policy){
  const n=integer(amount),r=target.rate;
  return String(roundRational(n*positive(r.numerator),positive(r.denominator),policy));
}
export function formatMinor(amount,currency,locale,symbol){
  if(typeof amount!=='string'||!/^(0|[1-9][0-9]{0,47})$/.test(amount))invalid('INVALID_AMOUNT');
  const n=BigInt(amount),s=scale(currency.scale),factor=10n**BigInt(s);
  const whole=n/factor,frac=String(n%factor).padStart(s,'0');
  const fmt=new Intl.NumberFormat(locale,{maximumFractionDigits:0});
  const parts=new Intl.NumberFormat(locale,{minimumFractionDigits:1}).formatToParts(1.1);
  const sep=parts.find(p=>p.type==='decimal')?.value??'.';
  const digits=new Intl.NumberFormat(locale,{useGrouping:false,maximumFractionDigits:0});
  const localFrac=[...frac].map(d=>digits.format(BigInt(d))).join('');
  return (symbol||currency.code)+' '+fmt.format(whole)+(s?sep+localFrac:'');
}
const SIM_FIELDS=['operator_id','currency_version','model','gross_minor','returns_minor','purchase_invoice_minor','access_count','fee_bps','fixed_invoice_minor'];
export function simulateSample(workspace,input){
  exactObject(input,SIM_FIELDS);
  const config=getSampleCurrency(workspace,input.operator_id,input.currency_version);
  if(!['gross_usage','net_consumption','purchase_revenue','fixed_usage'].includes(input.model))invalid('INVALID_BILLING_MODEL');
  const gross=integer(input.gross_minor),returned=integer(input.returns_minor),purchase=integer(input.purchase_invoice_minor),count=integer(input.access_count),fixed=integer(input.fixed_invoice_minor);
  if(returned>gross)invalid('NEGATIVE_NET_REQUIRES_ADJUSTMENT');
  if(!Number.isInteger(input.fee_bps)||input.fee_bps<0||input.fee_bps>10000)invalid('INVALID_FEE_BPS');
  const net=gross-returned,fee=BigInt(input.fee_bps),r=config.invoice.rate;
  let numerator,denominator,basis;
  if(input.model==='gross_usage'||input.model==='net_consumption'){
    basis=input.model==='gross_usage'?gross:net;
    numerator=basis*positive(r.numerator)*fee;denominator=positive(r.denominator)*10000n;
  }else if(input.model==='purchase_revenue'){
    basis=purchase;numerator=basis*fee;denominator=10000n;
  }else{
    basis=count;numerator=count*fixed;denominator=1n;
  }
  const total=roundRational(numerator,denominator,config.rounding);
  return {operator_id:config.operator_id,environment:'development',model:input.model,synthetic_only:true,commercial_invoice_eligible:false,production_enabled:false,currency_version:config.version,currency_snapshot:structuredClone(config),basis_minor:String(basis),basis_unit:input.model==='fixed_usage'?'access_count':input.model==='purchase_revenue'?config.invoice.code:config.transaction.code,gross_minor:String(gross),returns_minor:String(returned),net_minor:String(net),display_gross_minor:convertMinor(String(gross),config.display,config.rounding),reference_gross_minor:convertMinor(String(gross),config.reference,config.rounding),invoice_currency:config.invoice.code,invoice_scale:config.invoice.scale,fee_minor:String(total),fee_bps:input.fee_bps,rounding:config.rounding};
}

// A versioned read-only contract for local interoperability rehearsal.
// This does NOT describe a deployed Core API, live launch or wallet service.
export const CONTRACT_VERSION='2.0.0-preview.1';
export const CONTRACT_ENVIRONMENT='contract-test';
export const CONTRACT_DOMAIN='xdplay.contract.v2';
const boundary={contract_version:CONTRACT_VERSION,environment:CONTRACT_ENVIRONMENT,synthetic_only:true,live_game_launch:false,commercial_invoice_eligible:false,production_enabled:false};
const fixtures={
 '/contract/v2/status':{...boundary,service:'xdplay-local-contract-fixture',scope:'read_only_local_fixture',wallet_connected:false,external_operator_qualified:false},
 '/contract/v2/session-example':{...boundary,session_id:'test_session_example',operator_id:'test_operator_example',game_id:'uno-luck',player_id:'test_player_example',player_fingerprint:'TEST-FINGERPRINT-EXAMPLE',session_state:'fixture_only',currency_display:{version:1,transaction:{code:'VCOIN',scale:0},display:{code:'TESTCOIN',scale:0,rate:{numerator:'1',denominator:'1'},symbol:'TC'}},launch_url:null},
 '/contract/v2/reconciliation-example':{...boundary,statement_id:'test_statement_example',operator_id:'test_operator_example',status:'attention',matched_count:0,issues:[{reference:'test_reference_example',code:'MISSING_RECEIPT'}],usage_source:'fixed_contract_fixture',recognized_revenue:null,invoice_id:null}
};
export const contractPaths=Object.freeze(Object.keys(fixtures));
export function contractFixture(path){return Object.hasOwn(fixtures,path)?structuredClone(fixtures[path]):null;}
const headerNames=['X-SoftTech-Key','X-SoftTech-Version','X-SoftTech-Environment','X-SoftTech-Audience','X-SoftTech-Timestamp','X-SoftTech-Nonce','X-SoftTech-Signature'];
// Describe these exact fixed example payloads, not hypothetical live responses.
function shape(value){
 if(value===null)return {type:'null'};
 if(Array.isArray(value))return {type:'array',items:value.length?shape(value[0]):{}};
 if(typeof value==='object')return {type:'object',required:Object.keys(value),additionalProperties:false,properties:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,shape(v)]))};
 if(typeof value==='number')return {type:'integer'};
 if(typeof value==='boolean')return {type:'boolean',const:value};
 return {type:'string'};
}
export function contractOpenAPI(){
 const headers=headerNames.map(name=>({name,in:'header',required:true,schema:name==='X-SoftTech-Version'?{type:'string',const:'2'}:name==='X-SoftTech-Environment'?{type:'string',const:CONTRACT_ENVIRONMENT}:{type:'string',minLength:1}}));
 const error=code=>({description:code,content:{'application/json':{schema:{type:'object',required:['error','synthetic_only','production_enabled'],properties:{error:{type:'string'},synthetic_only:{const:true},production_enabled:{const:false}}}}}});
 return {openapi:'3.1.0',info:{title:'XDPLAY V2 local contract rehearsal',version:CONTRACT_VERSION,description:'Loopback-only read-only fixed fixtures. Not the protected operator API. No actual game launch, wallet, transaction, invoice, production or externally hosted service.'},servers:[{url:'http://127.0.0.1:{port}',variables:{port:{default:'18081',description:'Use the ephemeral port printed by the local fixture process.'}}}],paths:Object.fromEntries(contractPaths.map(path=>[path,{get:{summary:path.split('/').at(-1),parameters:headers,responses:{'200':{description:'Fixed synthetic example',content:{'application/json':{schema:shape(fixtures[path]),example:contractFixture(path)}}},'401':error('AUTHENTICATION_FAILED'),'403':error('LOCAL_CLIENT_REQUIRED'),'404':error('NOT_FOUND'),'405':error('READ_ONLY'),'409':error('REPLAY_DETECTED'),'503':error('FIXTURE_NONCE_CAPACITY')}}}])), 'x-contract-signing':{domain:CONTRACT_DOMAIN,environment:CONTRACT_ENVIRONMENT,version:'2',algorithm:'HMAC-SHA256 lowercase hex',canonical_fields:['domain','environment','local_ephemeral_audience','GET','exact_path','unix_timestamp_seconds','nonce','sha256_empty_body'],separator:'LF, no trailing LF',clock_skew_seconds:300,credentials:'Ephemeral loopback fixture keys only, never valid at Core or any hosted service.',query_parameters:'not supported',nonce:'Unique URL-safe 16 to 80 characters; replay protection lasts for the process lifetime and freshness window.'},'x-boundary':{...boundary,hosted_staging:false,external_operator_qualified:false}};
}

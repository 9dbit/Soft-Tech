// Loopback-only qualification listener. No regular Core or hosted preview routes.
import {createServer} from 'node:http';
import {once} from 'node:events';
import {Fault,fail,json} from './security.mjs';
import {referenceTestWalletURL} from './identity-v2-test.mjs';
const LIMIT=540000;
async function read(req){
 let size=0,parts=[];
 for await(const chunk of req){size+=chunk.length;if(size>LIMIT)fail(413,'BODY_TOO_LARGE');parts.push(chunk);}
 return Buffer.concat(parts).toString('utf8');
}
function send(res,status,data){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','x-frame-options':'DENY'});res.end(JSON.stringify(data));}
export async function startReferenceEvidenceGateway(core){
 if(!referenceTestWalletURL(core.env)||!core.evidenceRehearsal||core.deploymentIdentity.environment!=='sandbox')throw Error('Local reference evidence gateway required');
 const server=createServer({maxHeaderSize:8192},async(req,res)=>{
  try{
   if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.origin!==undefined||req.headers['sec-fetch-site']!==undefined)fail(403,'LOOPBACK_SERVER_TO_SERVER_ONLY');
   const path=req.url,method=req.method;
   const ingest=path==='/test/v2/evidence/statements'&&method==='POST';
   const lookup=method==='GET'&&typeof path==='string'&&/^\/test\/v2\/evidence\/statements\/[0-9a-f]{64}\/latest-check$/.test(path);
   if(!ingest&&!lookup)fail(404,'NOT_FOUND');
   if(ingest&&req.headers['content-type']!=='application/json')fail(415,'JSON_REQUIRED');
   const raw=await read(req);
   if(lookup&&raw!=='')fail(400,'UNEXPECTED_BODY');
   const p=await core.authenticateDurable({method,path,body:raw,headers:req.headers});
   const op=core.operator(p.operator.id);
   if(!core.identityRehearsal.allowed(op)||op.wallet_mode!=='seamless')fail(403,'REFERENCE_OPERATOR_REQUIRED');
   core.requireScope(p,ingest?'evidence:write':'evidence:read');
   if(ingest){
    core.ensureOperatorEnabled(op);
    const packet=json(raw);
    if(packet?.payload?.operator_id!==op.id)fail(403,'OPERATOR_SCOPE_MISMATCH');
    const result=core.evidenceRehearsal.ingest(packet);
    send(res,result.replayed?200:201,result);
   }else{
    const statementId=path.split('/')[5];
    core.evidenceRehearsal.statement(op.id,statementId);
    const row=core.get('SELECT result_json FROM v2_test_evidence_checks WHERE statement_id=? AND operator_id=? ORDER BY checked_at DESC,rowid DESC LIMIT 1',statementId,op.id);
    if(!row)fail(404,'CHECK_NOT_FOUND');
    send(res,200,{report:JSON.parse(row.result_json),synthetic_only:true,commercial_invoice_eligible:false});
   }
  }catch(e){if(!res.destroyed)send(res,e instanceof Fault?e.status:500,{error:e instanceof Fault?e.code:'INTERNAL_ERROR'});}
 });
 server.headersTimeout=10000;server.requestTimeout=15000;server.keepAliveTimeout=1000;
 server.listen(0,'127.0.0.1');await once(server,'listening');
 return {server,origin:'http://127.0.0.1:'+server.address().port,async close(){server.closeAllConnections();await new Promise((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}};
}

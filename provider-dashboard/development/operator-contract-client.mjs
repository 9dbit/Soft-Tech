// Local test client; does not accept remote URLs or real credentials.
import {createHash,createHmac,randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {CONTRACT_DOMAIN,CONTRACT_ENVIRONMENT,contractPaths} from './operator-contract-spec.mjs';
export function contractHeaders(credential,path,{timestamp=String(Math.floor(Date.now()/1000)),nonce=randomBytes(16).toString('hex')}={}){
 if(!contractPaths.includes(path)||typeof credential?.key_id!=='string'||!/^test_contract_[a-f0-9]{32}$/.test(credential.key_id)||typeof credential.secret!=='string'||!/^[a-f0-9]{64}$/.test(credential.secret)||typeof credential.audience!=='string'||!/^contract_[a-f0-9]{32}$/.test(credential.audience))throw Error('LOCAL_FIXTURE_CREDENTIAL_REQUIRED');
 const digest=createHash('sha256').update('').digest('hex');
 const canonical=[CONTRACT_DOMAIN,CONTRACT_ENVIRONMENT,credential.audience,'GET',path,timestamp,nonce,digest].join('\n');
 return {'X-SoftTech-Key':credential.key_id,'X-SoftTech-Version':'2','X-SoftTech-Environment':CONTRACT_ENVIRONMENT,'X-SoftTech-Audience':credential.audience,'X-SoftTech-Timestamp':timestamp,'X-SoftTech-Nonce':nonce,'X-SoftTech-Signature':createHmac('sha256',credential.secret).update(canonical).digest('hex')};
}
export async function readContractFixture(origin,credential,path){
 const u=new URL(origin);
 if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||!u.port||u.origin!==origin||u.username||u.password)throw Error('LOOPBACK_FIXTURE_ORIGIN_REQUIRED');
 const response=await fetch(origin+path,{method:'GET',headers:contractHeaders(credential,path),redirect:'error',signal:AbortSignal.timeout(5000)});
 if(!response.ok)throw Error('FIXTURE_HTTP_'+response.status);
 const payload=await response.json();
 if(payload.environment!==CONTRACT_ENVIRONMENT||payload.synthetic_only!==true||payload.production_enabled!==false||payload.commercial_invoice_eligible!==false)throw Error('FIXTURE_RESPONSE_BOUNDARY');
 return payload;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const credential={key_id:process.env.XDPLAY_CONTRACT_KEY_ID,secret:process.env.XDPLAY_CONTRACT_SECRET,audience:process.env.XDPLAY_CONTRACT_AUDIENCE};
 try{for(const path of contractPaths)console.log(JSON.stringify({path,response:await readContractFixture(process.env.XDPLAY_CONTRACT_ORIGIN,credential,path)},null,2));}
 catch(e){console.error('Local fixture client failed: '+e.message);process.exitCode=1;}
}

import baseProject from './atlantis-project.json';
import manifest from './atlantis-manifest.json';
export const ATLANTIS_GAME='empire-of-atlantis';
export const ATLANTIS_VIEWPORT={width:393,height:852};
const sx=393/1080,sy=852/1920;
const base=import.meta.env.BASE_URL+'presets/empire-of-atlantis/';
const assetMap=Object.fromEntries(Object.keys(manifest.assets).map(n=>['custom/atlantis-'+n+'.webp',base+n+'.webp']));
for(const n of ['gold_banner','blue_button'])assetMap['ui/'+n+'.svg']=base+'panel.svg';
for(const n of ['spin_button','spin_button_clean'])assetMap['ui/'+n+'.svg']=base+'spin.svg';
export const symbolAssets=Object.fromEntries(Object.entries(manifest.symbols).map(([k,v])=>[k,base+v.asset]));
const rect=l=>({x:l.x*sx,y:l.y*sy,width:l.w*sx,height:l.h*sy});
const captions={spinbutton:'SPIN',autobtn:'▶',turbobtn:'ϟ',menubtn:'MENU',soundbtn:'♪',infobtn:'RULES',minusbtn:'−',plusbtn:'+',buybtn:'BUY SPIN',antebtn:'BONUS BOOSTER'};
export function createAtlantisDraft(brand){
 const layers=baseProject.layers.map(l=>{
  const r=rect(l),type=l.kind==='grid'?'reels':l.asset?'image':l.kind==='text'?'text':'button';
  return {id:l.id,name:l.name,type,...r,mobile:r,opacity:l.opacity,visible:l.visible,locked:l.locked,fill:l.kind==='grid'?'#06101c':l.color||'#f5d18a',text:l.id==='credits'?baseProject.credit.toLocaleString('en-US',{minimumFractionDigits:2}):l.id==='betlabel'?baseProject.bet.toFixed(2):l.text||'',z:l.z,rotate:l.rotate,atlas:l.kind==='grid',asset:l.asset,src:assetMap[l.asset],caption:captions[l.id],fontSize:(l.font||40)*sx,initialGrid:baseProject.grid};
 });
 return {gameId:ATLANTIS_GAME,name:'Empire of Atlantis',canvas:{device:'mobile',grid:'clean',background:'#23252a',gridSize:24,gridOpacity:28,zoom:75,snap:false},layers,audio:baseProject.tracks.map(t=>({id:t.id,name:t.name,volume:t.volume,muted:false})),economy:{minBet:.2,maxBet:300,paylines:0,reels:6,rows:5,targetRtp:0},brand:{...brand,name:'Empire of Atlantis',shortName:'Atlantis',color:'#cba45b',background:'#06101c',description:'Original Atlantean art. Virtual-credit visual preview only.'}};
}
// Convert only visual edits to the engine's original schema; no RNG/economy edits.
export function exportAtlantisProject(draft){
 if(draft?.gameId!==ATLANTIS_GAME)throw Error('Wrong game project');
 const out=structuredClone(baseProject);
 const byId=new Map(draft.layers.map(l=>[l.id,l]));
 if(byId.size!==out.layers.length||draft.layers.length!==out.layers.length)throw Error('The engine adapter supports existing layers only. Restore added or removed layers.');
 for(const l of out.layers){
  const a=byId.get(l.id);if(!a||a.asset!==l.asset)throw Error('Unmapped asset/layer '+l.id);
  const r=a.mobile;if(!r||![r.x,r.y,r.width,r.height,a.opacity].every(Number.isFinite))throw Error('Invalid geometry '+l.id);
  const xy=[r.x/sx,r.y/sy,r.width/sx,r.height/sy];
  [l.x,l.y,l.w,l.h]=xy.map(n=>Math.round(n*1000)/1000);
  if(l.w<4||l.h<4||a.opacity<0||a.opacity>100||l.x< -1080||l.y< -1920||l.x>2160||l.y>3840||l.w>2160||l.h>3840)throw Error('Invalid bounds '+l.id);
  l.visible=!!a.visible;l.locked=!!a.locked;l.opacity=a.opacity;
  if(l.kind==='text'||l.kind==='circle'){l.color=a.fill;l.text=a.text;}
 }
 // Sound and economy remain source-locked for this visual-only bridge.
 return out;
}

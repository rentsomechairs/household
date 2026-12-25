import {PartyUI} from './game-ui.js?v=party8';
import {hubActor,cachedGameNickname} from './game-store.js?v=party8';
import {dataService} from './data-service.js?v=party8';
let ui=null,activeUid='',epoch=0;
export function stopGames(){epoch++;ui?.dispose();ui=null;activeUid='';}
export async function loadGameNickname(profile){
 if(!profile?.uid)return '';
 const actor=await hubActor(profile),store=dataService.getPartyStore(profile.uid);
 return store.getNickname(actor.id);
}
export async function saveGameNickname(profile,name){
 if(!profile?.uid)throw Error('Select a household profile first.');
 const actor=await hubActor(profile),store=dataService.getPartyStore(profile.uid);
 return store.saveNickname(actor,name);
}
const withDeadline=async(p,ms)=>{let t;try{return await Promise.race([p,new Promise((_,reject)=>{t=setTimeout(()=>reject(Error('Firebase did not respond in time.')),ms);})]);}finally{clearTimeout(t);}};
export async function openGames(profile,force=false){
 const root=document.getElementById('partyRoot');
 if(!profile?.uid){stopGames();root.textContent='Select a household profile to play.';return;}
 if(!force&&activeUid===profile.uid&&ui)return;
 stopGames();const n=epoch;activeUid=profile.uid;root.textContent='Loading games…';
 const retry=()=>openGames(profile,true);
 try{
  const actor=await hubActor(profile),store=dataService.getPartyStore(profile.uid);
  let connectionError='';
  try{actor.name=await withDeadline(store.getNickname(actor.id),6500);}
  catch(e){actor.name=cachedGameNickname(actor.id);connectionError='Could not refresh your game nickname. You can still find and close rooms; retry to sync your name.';}
  if(n!==epoch)return;
  // Render the actual live store immediately. A temporary nickname read or
  // old-room migration must not convert the entire lobby into test-only mode.
  ui=new PartyUI(root,{store,actor,connectionError,onRetry:retry});
  if(actor.name)store.renameActiveRooms(actor,actor.name).catch(()=>{});
  if(connectionError&&!actor.name){ui.screen='library';ui.render();}
 }catch(e){
  if(n!==epoch)return;
  ui=new PartyUI(root,{localOnly:true,connectionError:'Live games could not connect. '+(e.message||'Check your connection.'),onRetry:retry});
 }
}

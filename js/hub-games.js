import {PartyUI} from './game-ui.js?v=party7';
import {hubActor} from './game-store.js?v=party7';
import {dataService} from './data-service.js?v=party7';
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
export async function openGames(profile){
 const root=document.getElementById('partyRoot');
 if(!profile?.uid){stopGames();root.textContent='Select a household profile to play.';return;}
 if(activeUid===profile.uid&&ui)return;
 stopGames();const n=epoch;activeUid=profile.uid;root.textContent='Loading games…';
 try{const actor=await hubActor(profile);const store=dataService.getPartyStore(profile.uid);actor.name=await store.getNickname(actor.id);if(actor.name)await store.renameActiveRooms(actor,actor.name).catch(()=>{});if(n!==epoch)return;ui=new PartyUI(root,{store,actor});}
 catch(e){if(n!==epoch)return;root.textContent='Live games unavailable. '+e.message+' — Test mode is still available.';ui=new PartyUI(root,{localOnly:true});}
}

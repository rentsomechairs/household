import {makeGame,reduceGame} from './game-engine.js?v=party6';
import {projectTV} from './tv-view.js?v=party6';
const makeId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
export const newGuestId=()=> 'g-'+makeId();
export const newScreenId=makeId;
export const validRoom=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
export async function hubActor(profile){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('household-party:'+profile.uid));
 const id='h-'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('').slice(0,32);
 return {id,name:profile.nickname||profile.name||profile.displayName||'Player',guest:false};
}
export function makeRoomStore(fs,db,auth,householdId){
 const roomRef=id=>{if(!validRoom(id))throw Error('Invalid game invite.');return fs.doc(db,'partyRooms',id);};
 const displayRef=id=>{if(!validRoom(id))throw Error('Invalid TV link.');return fs.doc(db,'partyDisplays',id);};
 const keyRef=id=>fs.doc(db,'partyDisplayKeys',id);
 const index=householdId?fs.doc(db,'households',householdId,'games','party-room-index-v3'):null;
 const legacy=householdId?fs.doc(db,'households',householdId,'games','party-active-v2'):null;
 const publicLobby=fs.doc(db,'partyLobby','primary-home');
 const screenRef=id=>{if(!validRoom(id))throw Error('Invalid TV ID.');return fs.doc(db,'partyTVs',id);};
 const fresh=rooms=>Object.fromEntries(Object.entries(rooms||{}).filter(([k,v])=>validRoom(k)&&v.expiresAt>Date.now()));
 const summary=(id,room,state)=>({roomId:id,expiresAt:room.expiresAt,createdAt:room.createdAt,kind:state.kind,displayId:room.displayId||'',host:state.players.find(p=>p.id===state.host)?.name||'Host'});
 const publicEntries=(rooms,id,room,state)=>{
  const next=fresh(rooms);
  if(state.config.guestOpen&&!['complete','ended'].includes(state.phase))next[id]=summary(id,room,state);
  else delete next[id];
  return next;
 };
 const syncDisplay=(tx,room,state)=>tx.set(displayRef(room.displayId),{expiresAt:room.expiresAt,view:projectTV(state)});
 return {
  watchActive(cb,err){
   if(!index)throw Error('Household access required.');
   let rooms={},old=null;
   const report=()=>{const all=fresh(rooms);if(old?.roomId&&old.expiresAt>Date.now()&&!all[old.roomId])all[old.roomId]=old;cb(Object.values(all).sort((a,b)=>(b.createdAt||b.expiresAt)-(a.createdAt||a.expiresAt)));};
   const a=fs.onSnapshot(index,s=>{rooms=s.data()?.rooms||{};report();},err),b=fs.onSnapshot(legacy,s=>{old=s.data();report();},err);
   const timer=setInterval(report,60000);return()=>{a();b();clearInterval(timer);};
  },
  watchLobby(cb,err){
   let rooms={};const displays=new Map(),stops=new Map();
   const report=()=>cb(Object.values(fresh(rooms)).map(r=>{
    const v=displays.get(r.roomId);return {...r,players:v?.players?.length,limit:v?.limit,phase:v?.phase};
   }).filter(r=>!['ended','complete'].includes(r.phase)).sort((a,b)=>b.createdAt-a.createdAt));
   const stop=fs.onSnapshot(publicLobby,s=>{
    rooms=s.data()?.rooms||{};const current=fresh(rooms);
    for(const [id,entry] of stops){if(!current[id]||current[id].displayId!==entry.displayId){entry.stop();stops.delete(id);displays.delete(id);}}
    for(const r of Object.values(current)){if(stops.has(r.roomId)||!validRoom(r.displayId))continue;
     const unwatch=fs.onSnapshot(displayRef(r.displayId),d=>{const view=d.data()?.view;if(view)displays.set(r.roomId,view);report();},()=>{displays.delete(r.roomId);report();});
     stops.set(r.roomId,{displayId:r.displayId,stop:unwatch});
    }
    report();
   },err);
   const timer=setInterval(report,30000);return()=>{stop();for(const e of stops.values())e.stop();clearInterval(timer);};
  },
  async publishRoom(id,actor){
   if(!index||!auth?.currentUser)return;
   return fs.runTransaction(db,async tx=>{
    const room=(await tx.get(roomRef(id))).data();if(!room||room.expiresAt<=Date.now())return;
    const rooms=(await tx.get(publicLobby)).data()?.rooms||{};const next=publicEntries(rooms,id,room,room.state);
    if(JSON.stringify(rooms)!==JSON.stringify(next))tx.set(publicLobby,{rooms:next});
   });
  },
  watchScreens(cb,err){
   if(!auth?.currentUser)throw Error('Household access required.');
   let rows=[];const report=()=>cb(rows.filter(x=>x.expiresAt>Date.now()).sort((a,b)=>a.name.localeCompare(b.name)));
   const stop=fs.onSnapshot(fs.query(fs.collection(db,'partyTVs'),fs.where('expiresAt','>',Date.now()-60000)),s=>{rows=s.docs.map(d=>({id:d.id,...d.data()}));report();},err);
   const timer=setInterval(report,30000);return()=>{stop();clearInterval(timer);};
  },
  watchScreen(id,cb,err){return fs.onSnapshot(screenRef(id),s=>cb(s.exists()?s.data():null),err);},
  async registerScreen(id,name){
   const ref=screenRef(id),label=String(name||'TV screen').trim().slice(0,40)||'TV screen';
   return fs.runTransaction(db,async tx=>{
    const old=(await tx.get(ref)).data();
    if(old)tx.update(ref,{name:label,expiresAt:Date.now()+5*60*1000});
    else tx.set(ref,{name:label,expiresAt:Date.now()+5*60*1000,displayId:''});
   });
  },
  async assignScreen(id,displayId){
   if(!auth?.currentUser)throw Error('Household access required.');
   return fs.runTransaction(db,async tx=>{
    const ref=screenRef(id),screen=(await tx.get(ref)).data();
    if(!screen||screen.expiresAt<=Date.now())throw Error('That TV is offline.');
    if(displayId&&!validRoom(displayId))throw Error('Invalid display.');
    tx.update(ref,{displayId});
   });
  },
  watch(id,cb,err){return fs.onSnapshot(roomRef(id),s=>cb(s.exists()?s.data():null),err);},
  async fetchRoom(id){const s=await fs.getDocFromServer(roomRef(id));return s.exists()?s.data():null;},
  watchDisplay(id,cb,err){return fs.onSnapshot(displayRef(id),s=>cb(s.exists()?s.data():null),err);},
  async create(actor,kind,config){
   if(!index||!auth?.currentUser)throw Error('Select a household profile first.');
   const id=makeId(),displayId=makeId(),now=Date.now(),expiresAt=now+12*60*60*1000,ref=roomRef(id);
   const room={owner:auth.currentUser.uid,createdAt:now,expiresAt,displayId,state:makeGame(kind,actor,config)};
   await fs.runTransaction(db,async tx=>{
    const rooms=fresh((await tx.get(index)).data()?.rooms);
    const publicRooms=(await tx.get(publicLobby)).data()?.rooms||{};
    // Independent rooms: starting a new game never closes another person's game.
    const next={...rooms,[id]:{roomId:id,expiresAt,createdAt:now,kind,host:room.state.players[0].name}};
    tx.set(ref,room);tx.set(keyRef(displayId),{roomId:id,expiresAt});syncDisplay(tx,room,room.state);tx.set(index,{rooms:next});tx.set(publicLobby,{rooms:publicEntries(publicRooms,id,room,room.state)});
   });return id;
  },
  async ensureDisplay(id,actor){
   if(!auth?.currentUser)throw Error('Ask the host to open the TV display.');
   return fs.runTransaction(db,async tx=>{
    const ref=roomRef(id),room=(await tx.get(ref)).data();
    if(!room||room.expiresAt<=Date.now()||room.state.phase==='ended')throw Error('Game is no longer active.');
    if(!room.state.players.some(p=>p.id===actor.id))throw Error('Join the room first.');
    if(room.displayId)return room.displayId;
    const displayId=makeId();tx.update(ref,{displayId});tx.set(keyRef(displayId),{roomId:id,expiresAt:room.expiresAt});syncDisplay(tx,{...room,displayId},room.state);return displayId;
   });
  },
  async action(id,actor,action){
   const ref=roomRef(id);
   return fs.runTransaction(db,async tx=>{
    const room=(await tx.get(ref)).data();if(!room||room.expiresAt<=Date.now())throw Error('This invitation has expired.');
    let rooms,old,publicRooms;const updatePublic=index&&['settings','end','next'].includes(action.type);if(updatePublic)publicRooms=(await tx.get(publicLobby)).data()?.rooms||{};if(action.type==='end'&&index){rooms=fresh((await tx.get(index)).data()?.rooms);old=(await tx.get(legacy)).data();}
    const state=reduceGame(room.state,actor,action);
    if(JSON.stringify(state)!==JSON.stringify(room.state)){
     tx.update(ref,{state});if(room.displayId)syncDisplay(tx,room,state);
    }
    if(updatePublic){const next=publicEntries(publicRooms,id,room,state);if(JSON.stringify(next)!==JSON.stringify(publicRooms))tx.set(publicLobby,{rooms:next});}
    if(action.type==='end'&&index){delete rooms[id];tx.set(index,{rooms});if(old?.roomId===id)tx.set(legacy,{roomId:null,expiresAt:0,kind:'',host:''});}
    return state;
   });
  }
 };
}

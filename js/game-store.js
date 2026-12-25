import {makeGame,reduceGame} from './game-engine.js?v=party7';
import {projectTV} from './tv-view.js?v=party6';
const makeId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
export const newGuestId=()=> 'g-'+makeId();
export const newScreenId=makeId;
export const validRoom=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
const accountActor=id=>typeof id==='string'&&/^h-[a-f0-9]{32}$/.test(id);
const browserRead=key=>{try{return JSON.parse(globalThis.localStorage?.getItem(key)||'null');}catch{return null;}};
const browserWrite=(key,value)=>{try{globalThis.localStorage?.setItem(key,JSON.stringify(value));}catch{}};
const hostedKey=id=>'hh-party-hosted-v1:'+id;
const nicknameKey=id=>'hh-party-nickname-v1:'+id;
const localHosted=id=>accountActor(id)?browserRead(hostedKey(id))||{}:{};
const saveHosted=(actorId,id,row)=>{
 if(!accountActor(actorId)||!validRoom(id))return;
 const rows=localHosted(actorId);for(const [k,v] of Object.entries(rows))if(!v||v.expiresAt<=Date.now())delete rows[k];
 if(row)rows[id]=row;else delete rows[id];
 const key=hostedKey(actorId);if(JSON.stringify(rows)!==JSON.stringify(browserRead(key)))browserWrite(key,rows);
};
export const cachedGameNickname=id=>accountActor(id)?String(browserRead(nicknameKey(id))||'').trim().slice(0,32):'';
export async function hubActor(profile){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('household-party:'+profile.uid));
 const id='h-'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('').slice(0,32);
 return {id,name:'',guest:false};
}
export function makeRoomStore(fs,db,auth,householdId){
 const roomRef=id=>{if(!validRoom(id))throw Error('Invalid game invite.');return fs.doc(db,'partyRooms',id);};
 const displayRef=id=>{if(!validRoom(id))throw Error('Invalid TV link.');return fs.doc(db,'partyDisplays',id);};
 const keyRef=id=>fs.doc(db,'partyDisplayKeys',id);
 const index=householdId?fs.doc(db,'households',householdId,'games','party-room-index-v3'):null;
 const legacy=householdId?fs.doc(db,'households',householdId,'games','party-active-v2'):null;
 const publicLobby=fs.doc(db,'partyLobby','primary-home');
 const hostRef=id=>index&&accountActor(id)?fs.doc(db,'households',householdId,'gameHostRooms',id):null;
 const nicknameRef=id=>{if(!index||!auth?.currentUser||!accountActor(id))throw Error('Select a household profile first.');return fs.doc(db,'households',householdId,'gameProfiles',id);};
 const screenRef=id=>{if(!validRoom(id))throw Error('Invalid TV ID.');return fs.doc(db,'partyTVs',id);};
 const fresh=rooms=>Object.fromEntries(Object.entries(rooms||{}).filter(([k,v])=>validRoom(k)&&v?.expiresAt>Date.now()));
 const summary=(id,room,state)=>({roomId:id,expiresAt:room.expiresAt,createdAt:room.createdAt,kind:state.kind,displayId:room.displayId||'',host:state.players.find(p=>p.id===state.host)?.name||'Host'});
 const hostSummary=(id,room,state)=>({...summary(id,room,state),hostId:state.host});
 const legacyRows=old=>old?.roomId&&validRoom(old.roomId)&&old.expiresAt>Date.now()?{[old.roomId]:old}:{};
 const publicEntries=(rooms,id,room,state)=>{
  const next=fresh(rooms);
  if(state.config.guestOpen&&!['complete','ended'].includes(state.phase))next[id]=summary(id,room,state);
  else delete next[id];
  return next;
 };
 const syncDisplay=(tx,room,state)=>tx.set(displayRef(room.displayId),{expiresAt:room.expiresAt,view:projectTV(state)});
 return {
  async getNickname(actorId){
   const doc=await fs.getDocFromServer(nicknameRef(actorId));const name=String(doc.data()?.nickname||'').trim().slice(0,32);browserWrite(nicknameKey(actorId),name);return name;
  },
  async renameActiveRooms(actor,name){
   if(!index||!auth?.currentUser)return [];
   const h=hostRef(actor.id);
   const refs=[index,legacy,publicLobby,...(h?[h]:[])];
   const reads=await Promise.allSettled(refs.map(r=>fs.getDocFromServer(r)));
   if(reads.every(r=>r.status==='rejected'))throw Error('Game catalogs could not be reached.');
   const data=i=>reads[i]?.status==='fulfilled'?reads[i].value.data():null;
   const rooms={...fresh(data(2)?.rooms),...legacyRows(data(1)),...fresh(data(0)?.rooms),...fresh(data(3)?.rooms),...fresh(localHosted(actor.id))};
   const failures=[];
   for(const id of Object.keys(rooms)){
    try{
     const room=await this.fetchRoom(id),member=room?.state?.players.find(p=>p.id===actor.id);
     if(member&&(member.name!==name||(room.state.host===actor.id&&rooms[id].host!==name))&&room.state.phase!=='ended')await this.action(id,{...actor,name},{type:'rename',value:name});
    }catch(e){failures.push(id);}
   }
   return failures;
  },
  async saveNickname(actor,name){
   name=String(name||'').trim().slice(0,32);if(!name)throw Error('Enter a game nickname.');
   await fs.runTransaction(db,async tx=>{tx.set(nicknameRef(actor.id),{nickname:name});});browserWrite(nicknameKey(actor.id),name);
   let failures=[];try{failures=await this.renameActiveRooms(actor,name);}catch{failures=['active games'];}
   return {name,failures};
  },
  async touchPresence(id,actor){
   if(!actor?.guest)return false;
   const ref=roomRef(id);
   return fs.runTransaction(db,async tx=>{
    const room=(await tx.get(ref)).data(),g=room?.state;
    if(!g||room.expiresAt<=Date.now()||['ended','complete'].includes(g.phase)||!g.players.some(p=>p.id===actor.id&&p.guest))return false;
    const now=Date.now(),last=g.presence?.[actor.id]||0;
    if(now-last>=15000)tx.update(ref,{state:{...g,presence:{...g.presence,[actor.id]:now}}});
    return true;
   });
  },
  watchActive(cb,err,actor=null){
   if(!index)throw Error('Household access required.');
   const actorId=actor?.id,ownRef=hostRef(actorId);
   const sources=[{ref:publicLobby,rows:{}},{ref:legacy,legacy:true,rows:{}},{ref:index,rows:{}},...(ownRef?[{ref:ownRef,rows:{},personal:true}]:[])];
   const details=new Map(),watches=new Map();let stopped=false,signature='',refreshing=null;
   const candidates=()=>Object.assign({},...sources.map(x=>fresh(x.rows)),fresh(localHosted(actorId)));
   const emit=()=>{
    if(stopped)return;
    const all=candidates(),rows=[];
    for(const [id,row] of Object.entries(all)){
     const verified=details.get(id);
     if(verified===null||(!verified&&row.pending))continue;
     const entry=verified||{...row,roomId:id,owned:!!actorId&&row.hostId===actorId,verified:false};
     if(entry.expiresAt>Date.now())rows.push(entry);
    }
    rows.sort((a,b)=>Number(!!b.owned)-Number(!!a.owned)||(b.createdAt||b.expiresAt)-(a.createdAt||a.expiresAt));
    const next=JSON.stringify(rows);if(next!==signature){signature=next;cb(rows);}
   };
   const acceptRoom=(id,s)=>{
    const room=s.data(),g=room?.state;
    if(!g||room.expiresAt<=Date.now()||g.phase==='ended'){
     // A cache miss while offline is not proof that an invitation disappeared.
     if(!g&&s.metadata?.fromCache)return;
     details.set(id,null);
     if(g||!localHosted(actorId)[id]?.pending)saveHosted(actorId,id,null);
    }else{
     const entry={...hostSummary(id,room,g),owned:!!actorId&&g.host===actorId,member:!!actorId&&g.players.some(p=>p.id===actorId),verified:true,phase:g.phase,players:g.players.length,limit:g.config.limit};
     details.set(id,entry);if(entry.owned)saveHosted(actorId,id,{...hostSummary(id,room,g),pending:false});
    }
    emit();
   };
   const attachRoom=id=>{
    const existing=watches.get(id);existing?.stop?.();
    const watch={stop:null,failed:false,sequence:0};watches.set(id,watch);
    const current=()=>!stopped&&watches.get(id)===watch;
    try{watch.stop=fs.onSnapshot(roomRef(id),s=>{if(current()){watch.sequence++;acceptRoom(id,s);}},()=>{if(current()){watch.failed=true;emit();}});}catch{watch.failed=true;}
   };
   const reconcile=()=>{
    if(stopped)return;
    const all=candidates();
    for(const [id,w] of watches)if(!all[id]){w.stop?.();watches.delete(id);details.delete(id);}
    for(const id of Object.keys(all))if(!watches.has(id))attachRoom(id);
    emit();
   };
   const acceptSource=(source,s)=>{if(s.metadata?.fromCache&&!s.exists())return;source.rows=source.legacy?legacyRows(s.data()):s.data()?.rooms||{};reconcile();};
   const attachSource=source=>{
    source.stop?.();source.failed=false;const generation=(source.generation||0)+1;source.generation=generation;
    const current=()=>!stopped&&source.generation===generation;
    try{source.stop=fs.onSnapshot(source.ref,s=>{if(current()){source.sequence=(source.sequence||0)+1;acceptSource(source,s);}},e=>{if(current()){source.failed=true;err?.(e);reconcile();}});}catch(e){source.failed=true;err?.(e);}
   };
   const refresh=()=>{
    if(stopped)return Promise.resolve();
    if(refreshing)return refreshing;
    const pending=(async()=>{
     for(const source of sources)if(source.failed)attachSource(source);
     for(const [id,w] of watches)if(w.failed)attachRoom(id);
     const reads=await Promise.allSettled(sources.map(async source=>{
      const seq=source.sequence||0;const s=await fs.getDocFromServer(source.ref);
      if(!stopped&&seq===(source.sequence||0))acceptSource(source,s);
     }));
     reconcile();
     if(reads.every(r=>r.status==='rejected'))throw Error('Could not reach Firebase. Check the connection and refresh again.');
     await Promise.allSettled([...watches].map(async ([id,w])=>{
      const seq=w.sequence,s=await fs.getDocFromServer(roomRef(id));
      if(!stopped&&watches.get(id)===w&&w.sequence===seq)acceptRoom(id,s);
     }));
     reconcile();
    })();refreshing=pending;
    return pending.finally(()=>{if(refreshing===pending)refreshing=null;});
   };
   for(const source of sources)attachSource(source);
   reconcile();
   const timer=setInterval(()=>{for(const source of sources)if(source.failed)attachSource(source);for(const [id,w] of watches)if(w.failed)attachRoom(id);reconcile();},60000);timer.unref?.();
   const stop=()=>{stopped=true;clearInterval(timer);for(const source of sources)source.stop?.();for(const w of watches.values())w.stop?.();watches.clear();};
   stop.refresh=refresh;return stop;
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
   if(!index||!auth?.currentUser||!actor?.id)return;
   let saved;
   await fs.runTransaction(db,async tx=>{
    const room=(await tx.get(roomRef(id))).data();if(!room||room.expiresAt<=Date.now()||room.state.phase==='ended')return;
    // Repair both private catalogs when a hosted game is recovered from any
    // source, including a legacy save or the guest lobby.
    const own=room.state.host===actor.id,profileRef=own?hostRef(actor.id):null;
    if(!own)return;
    const rooms=fresh((await tx.get(index)).data()?.rooms),publicRooms=(await tx.get(publicLobby)).data()?.rooms||{};
    const hosted=profileRef?fresh((await tx.get(profileRef)).data()?.rooms):{};
    saved=hostSummary(id,room,room.state);
    if(JSON.stringify(rooms[id])!==JSON.stringify(saved))tx.set(index,{rooms:{...rooms,[id]:saved}});
    if(profileRef&&JSON.stringify(hosted[id])!==JSON.stringify(saved))tx.set(profileRef,{rooms:{...hosted,[id]:saved}});
    const next=publicEntries(publicRooms,id,room,room.state);
    if(JSON.stringify(publicRooms)!==JSON.stringify(next))tx.set(publicLobby,{rooms:next});
   });
   if(saved)saveHosted(actor.id,id,{...saved,pending:false});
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
   const profileRef=hostRef(actor.id),row=hostSummary(id,room,room.state);
   saveHosted(actor.id,id,{...row,pending:true});
   await fs.runTransaction(db,async tx=>{
    const rooms=fresh((await tx.get(index)).data()?.rooms);
    const publicRooms=(await tx.get(publicLobby)).data()?.rooms||{};
    const hosted=profileRef?fresh((await tx.get(profileRef)).data()?.rooms):{};
    // Independent rooms: starting a new game never closes another person's game.
    const next={...rooms,[id]:row};
    tx.set(ref,room);tx.set(keyRef(displayId),{roomId:id,expiresAt});syncDisplay(tx,room,room.state);tx.set(index,{rooms:next});if(profileRef)tx.set(profileRef,{rooms:{...hosted,[id]:row}});tx.set(publicLobby,{rooms:publicEntries(publicRooms,id,room,room.state)});
   });saveHosted(actor.id,id,{...row,pending:false});return id;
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
  async recoverRoom(id,actor){
   if(!index||!auth?.currentUser||!accountActor(actor?.id))throw Error('Select your household profile first.');
   const room=await this.fetchRoom(id),g=room?.state;
   if(!g||room.expiresAt<=Date.now()||g.phase==='ended')throw Error('This game is no longer active.');
   if(g.host!==actor.id)throw Error('Only the original host can recover this game into their hosted rooms.');
   const row={...hostSummary(id,room,g),owned:true,member:true,verified:true,phase:g.phase,players:g.players.length,limit:g.config.limit};
   saveHosted(actor.id,id,{...hostSummary(id,room,g),pending:false});
   await this.publishRoom(id,actor).catch(()=>{});
   return row;
  },
  async closeRoom(id,actor){return this.action(id,actor,{type:'end'});},
  async action(id,actor,action){
   const ref=roomRef(id);
   const result=await fs.runTransaction(db,async tx=>{
    const room=(await tx.get(ref)).data();if(!room||room.expiresAt<=Date.now())throw Error('This invitation has expired.');
    let rooms,old,publicRooms,hosted;const renameHost=action.type==='rename'&&room.state.host===actor.id;const ownEnd=action.type==='end'&&room.state.host===actor.id;const profileRef=index&&(ownEnd||renameHost)?hostRef(actor.id):null;const updatePublic=index&&(['settings','end','next'].includes(action.type)||renameHost);if(updatePublic)publicRooms=(await tx.get(publicLobby)).data()?.rooms||{};if(index&&(action.type==='end'||renameHost)){rooms=fresh((await tx.get(index)).data()?.rooms);old=(await tx.get(legacy)).data();}if(profileRef)hosted=fresh((await tx.get(profileRef)).data()?.rooms);
    const state=reduceGame(room.state,actor,action);
    if(JSON.stringify(state)!==JSON.stringify(room.state)){
     tx.update(ref,{state});if(room.displayId)syncDisplay(tx,room,state);
    }
    if(updatePublic){const next=publicEntries(publicRooms,id,room,state);if(JSON.stringify(next)!==JSON.stringify(publicRooms))tx.set(publicLobby,{rooms:next});}
    if(renameHost&&index){const row=hostSummary(id,room,state);if(JSON.stringify(rooms[id])!==JSON.stringify(row)){rooms[id]=row;tx.set(index,{rooms});}if(profileRef&&JSON.stringify(hosted[id])!==JSON.stringify(row))tx.set(profileRef,{rooms:{...hosted,[id]:row}});if(old?.roomId===id&&old.host!==row.host)tx.set(legacy,{...old,host:row.host});}
    if(action.type==='end'&&index){delete rooms[id];tx.set(index,{rooms});if(profileRef){delete hosted[id];tx.set(profileRef,{rooms:hosted});}if(old?.roomId===id)tx.set(legacy,{roomId:null,expiresAt:0,kind:'',host:''});}
    return state;
   });if(action.type==='end')saveHosted(actor.id,id,null);return result;
  }
 };
}

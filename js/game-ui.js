import {projectTV,renderTV} from './tv-view.js?v=party6';
import {games,wavePrompts} from './game-content.js?v=party6';
import {makeGame,reduceGame,ready,guessers,pointFor,canReroll,spokenOdd,oddHint,oddJudge} from './game-engine.js?v=party7';
import {newGuestId,validRoom} from './game-store.js?v=party8';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
const count=(o)=>Object.keys(o||{}).length;
const player=(g,id)=>g.players.find(p=>p.id===id);
const button=(a,label,kind='primary',value='',disabled=false)=>`<button type="button" class="gp-btn ${kind}" data-act="${a}" data-value="${esc(value)}" ${disabled?'disabled':''}>${label}</button>`;
const field=(label,body)=>`<label class="gp-field"><span>${label}</span>${body}</label>`;
const select=(key,options,value)=>`<select data-config="${key}">${options.map(([v,l])=>`<option value="${esc(v)}" ${String(v)===String(value)?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
const headings={lobby:'Waiting room',clue:'Clue time',guess:'Make a guess',write:'Write your answer',vote:'Time to vote',escape:'Last chance',result:'Round reveal',complete:'Final results',ended:'Game ended'};
const numericOpts=(a,b)=>Array.from({length:b-a+1},(_,i)=>[a+i,a+i]);
const cfgDefaults=kind=>({limit:kind==='wavelength'?2:8,roundLimit:0,format:'casual',mode:'person',categories:Object.keys(wavePrompts),guestOpen:true,testPlayers:kind==='wavelength'?2:3});
function initials(s){return s.split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();}
const formatScore=x=>Number.isInteger(x)?String(x):Number(x).toFixed(2).replace(/0+$/,'').replace(/\.$/,'');
function stageBadge(g){return `<span class="gp-pill">${g.phase==='lobby'?'Lobby':g.phase==='complete'?'Finished':`Round ${g.round}${g.config.roundLimit?' / '+g.config.roundLimit:''}`}</span><span class="gp-pill ${g.phase==='result'?'gold':''}">${headings[g.phase]||'In play'}</span>`;}
// Per-room recovery keys survive a browser/tab close. Read legacy tab keys once
// so existing guests can upgrade without losing their current seats.
const SEATS_KEY='hh-party-seats-v1';
const safeGet=(key,session=false)=>{try{return (session?globalThis.sessionStorage:globalThis.localStorage)?.getItem(key)||'';}catch{return '';}};
const safeSet=(key,value,session=false)=>{try{(session?globalThis.sessionStorage:globalThis.localStorage)?.setItem(key,value);return true;}catch{return false;}};
const seatMap=()=>{try{const v=JSON.parse(safeGet(SEATS_KEY)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}};
const validGuest=a=>a&&/^g-[a-f0-9]{32}$/.test(a.id)&&typeof a.name==='string'&&a.guest===true;
const readSeat=id=>{
 if(!validRoom(id))return null;
 const row=seatMap()[id];if(validGuest(row)&&(!row.expiresAt||row.expiresAt>Date.now()))return row;
 try{const a=JSON.parse(safeGet('hh-party-'+id,true)||'null');if(validGuest(a))return a;}catch{}
 return null;
};
const storeSeat=(id,actor,info={})=>{
 if(!validRoom(id)||!validGuest(actor))return;
 const rows=seatMap();for(const [k,v] of Object.entries(rows))if(v.expiresAt&&v.expiresAt<=Date.now())delete rows[k];
 rows[id]={...(rows[id]?.id===actor.id?rows[id]:{}),id:actor.id,name:actor.name,guest:true,...info};
 safeSet(SEATS_KEY,JSON.stringify(rows));safeSet('hh-party-'+id,JSON.stringify({id:actor.id,name:actor.name,guest:true}),true);
};
const forgetSeat=id=>{const rows=seatMap();delete rows[id];safeSet(SEATS_KEY,JSON.stringify(rows));safeSet('hh-party-'+id,'null',true);};
const savedName=()=>safeGet('hh-party-name')||safeGet('hh-party-name',true);
const rememberName=name=>{safeSet('hh-party-name',name);safeSet('hh-party-name',name,true);};
const guestStatus=(g,p)=>{const last=g.presence?.[p.id];return !last?'Connection unknown':Date.now()-last>100000?'Offline · seat reserved':'Online';};
const presenceKey=g=>g?g.players.filter(p=>p.guest).map(p=>p.id+':'+guestStatus(g,p)).join('|'):'';
const stateWithoutPresence=g=>{const {presence,...rest}=g;return JSON.stringify(rest);};
async function deadline(p,ms,message){let t;try{return await Promise.race([p,new Promise((_,reject)=>{t=setTimeout(()=>reject(Error(message)),ms);t.unref?.();})]);}finally{clearTimeout(t);}}

export class PartyUI{
 constructor(root,{store=null,actor=null,guest=false,localOnly=false,roomId=null,connectionError='',onRetry=null}={}){
  this.root=root;this.store=store;this.actor=actor;this.homeActor=actor;this.guest=guest;this.localOnly=localOnly;this.roomId=roomId;this.screen=guest?(roomId?'session':'guest-lobby'):(!localOnly&&store?.saveNickname&&!actor?.name?'nickname':'library');this.active=[];this.closedRooms=new Set();this.closeRoomId='';this.recoveryOpen=false;this.recoveryCode='';this.roomsRefreshing=false;this.lastRoomsRefresh=0;this.connectionError=connectionError;this.onRetry=onRetry;this.game=null;this.displayId=null;this.showTV=false;this.gameName=actor?.name||(localOnly?'You':'');this.savedGameName=actor?.name||'';this.nicknameReturn='library';this.roomMeta=null;this.lastPresenceBeat=0;this.presencePending=null;this.presenceKey='';this.kind='wavelength';this.config=cfgDefaults(this.kind);this.test=false;this.testActors=[];this.settingsOpen=false;this.busy=false;this.error='';this.draft='';this.guess=50;this.choice='';this.disposed=false;this.roomStop=null;this.activeStop=null;this.testCount=0;this.say='';this.guestName=actor?.name||'';this.listenerVersion=0;this.phaseKey='';this.sessionTab='play';this.page=0;this.settingsPage='general';this.detailMode='points';this.screens=[];this.screenStop=null;this.synced=new Set();this.pendingGuest=false;this.copyURL='';this.snapshotSequence=0;this.syncState='connecting';this.syncPending=null;this.syncTimer=null;this.listenerFailed=false;this.watchGeneration=0;
  this.root.addEventListener('click',this.onClick=e=>{const el=e.target.closest('[data-act]');if(el&&this.root.contains(el)&&!el.disabled)this.act(el.dataset.act,el.dataset.value);});
  this.root.addEventListener('input',this.onInput=e=>{if(e.target.id==='gpDraft')this.draft=e.target.value;if(e.target.id==='gpGuestName')this.guestName=e.target.value;if(e.target.id==='gpGameName')this.gameName=e.target.value;if(e.target.id==='gpRecoveryCode')this.recoveryCode=e.target.value;if(e.target.id==='gpSlider'){this.guess=Number(e.target.value);const v=this.root.querySelector('#gpGuessValue');if(v)v.textContent=this.guess;}});
  this.root.addEventListener('change',this.onChange=e=>{if(e.target.id==='gpSimPlayer'){this.act('switch',e.target.value);return;}const k=e.target.dataset.config;if(!k)return;this.config[k]=['limit','roundLimit','testPlayers'].includes(k)?Number(e.target.value):k==='guestOpen'?e.target.checked:e.target.value;if(k==='format'&&this.config.format==='team'){this.config.limit=Math.max(4,this.config.limit);this.config.testPlayers=Math.max(4,this.config.testPlayers);}if(k==='limit')this.config.testPlayers=Math.min(this.config.testPlayers,this.config.limit);this.render();});
  if(this.guest){try{this.guestName=this.guestName||savedName();}catch{}if(roomId)this.connect(roomId);else this.validateSavedSeats();try{this.activeStop=this.store.watchLobby(p=>{this.active=p||[];if(this.screen==='guest-lobby')this.render();},e=>{this.error='Lobby unavailable: '+e.message;this.render();});}catch(e){this.error=e.message;}}
  else if(this.store){try{
   this.activeStop=this.store.watchActive(p=>{
    if(this.disposed)return;
    this.active=(p||[]).filter(r=>!this.closedRooms.has(r.roomId));
    if(this.screen==='library'||this.screen==='setup')this.render();
    for(const r of this.active){
     if(!r.owned||!r.verified||this.synced.has(r.roomId))continue;
     this.synced.add(r.roomId);
     this.store.publishRoom?.(r.roomId,this.homeActor).catch(e=>{this.synced.delete(r.roomId);console.warn('Lobby sync',e.message);});
    }
   },e=>{if(!this.disposed){this.error='Some room listings could not sync. Refresh rooms to retry.';if(this.screen==='library')this.render();}},this.homeActor);
  }catch(e){this.error=e.message;}}
  this.resumeSync=()=>{if(!document.hidden){this.syncLive();this.heartbeat();if(this.guest&&this.screen==='guest-lobby')this.validateSavedSeats();else if(!this.guest&&this.screen==='library')this.refreshRooms(false);}};document.addEventListener?.('visibilitychange',this.resumeSync);globalThis.addEventListener?.('online',this.resumeSync);globalThis.addEventListener?.('focus',this.resumeSync);this.offlineSync=()=>{if(this.screen==='session'&&!this.test){this.syncState='reconnecting';this.render();}};globalThis.addEventListener?.('offline',this.offlineSync);
  this.viewportUpdate=()=>{const vv=globalThis.visualViewport;if(vv&&this.root.style)this.root.style.setProperty('--gp-viewport-height',vv.height+'px');this.fitPanel();};globalThis.visualViewport?.addEventListener('resize',this.viewportUpdate);this.viewportUpdate();
  this.render();
 }
 dispose(){this.disposed=true;this.listenerVersion++;this.stopSync();document.removeEventListener?.('visibilitychange',this.resumeSync);globalThis.removeEventListener?.('online',this.resumeSync);globalThis.removeEventListener?.('focus',this.resumeSync);globalThis.removeEventListener?.('offline',this.offlineSync);this.roomStop?.();this.activeStop?.();this.screenStop?.();globalThis.visualViewport?.removeEventListener('resize',this.viewportUpdate);this.root.classList.remove?.('gp-viewport');document.body?.classList.remove('gp-playing');if(document.fullscreenElement===this.root)document.exitFullscreen?.().catch(()=>{});this.root.removeEventListener('click',this.onClick);this.root.removeEventListener('input',this.onInput);this.root.removeEventListener('change',this.onChange);}
 clearDraft(){this.draft='';this.guess=50;this.choice='';}
 receive(g,force=false){
  if(g&&this.game&&!this.test&&(Number(g.revision)||0)<(Number(this.game.revision)||0))return;
  const nextPresence=presenceKey(g);
  if(!force&&g&&this.game&&stateWithoutPresence(g)===stateWithoutPresence(this.game)&&nextPresence===this.presenceKey){this.game=g;return;}
  this.presenceKey=nextPresence;
  const key=g?g.round+':'+g.phase+':'+(g.prompt?.key||''):'';
  if(this.phaseKey!==key){this.clearDraft();this.phaseKey=key;this.page=0;if(!['settings','connectTV','tvPreview'].includes(this.sessionTab))this.sessionTab='play';}
  this.game=g;
  if(g)this.kind=g.kind;
  this.render();
 }
 stopSync(){clearInterval(this.syncTimer);this.syncTimer=null;this.syncPending=null;this.presencePending=null;this.lastPresenceBeat=0;}
 isCurrentRoom(id,version){return !this.disposed&&this.screen==='session'&&!this.test&&this.roomId===id&&this.listenerVersion===version;}
 seatInfo(room,joined=true){return {joined,expiresAt:room.expiresAt,kind:room.state.kind,host:player(room.state,room.state.host)?.name||'Host'};}
 async validateSavedSeats(){
  if(!this.store?.fetchRoom||this.validatingSeats)return;
  this.validatingSeats=true;
  try{for(const [id,seat] of Object.entries(seatMap())){
   if(!validRoom(id)||!validGuest(seat)||seat.expiresAt<=Date.now()){if(seat.expiresAt&&seat.expiresAt<=Date.now())forgetSeat(id);continue;}
   try{const r=await this.store.fetchRoom(id);if(this.disposed||this.screen!=='guest-lobby')break;if(!r||['ended','complete'].includes(r.state.phase)||(!player(r.state,seat.id)&&seat.joined)){if(readSeat(id)?.id===seat.id)forgetSeat(id);}else if(player(r.state,seat.id)&&readSeat(id)?.id===seat.id)storeSeat(id,seat,this.seatInfo(r));}catch{}
  }}finally{this.validatingSeats=false;if(!this.disposed&&this.screen==='guest-lobby')this.render();}
 }
 async heartbeat(){
  if(this.disposed||this.test||!this.guest||this.screen!=='session'||document.hidden||!this.store?.touchPresence||!this.game||!player(this.game,this.actor?.id)||['complete','ended'].includes(this.game.phase)||this.presencePending||Date.now()-this.lastPresenceBeat<30000)return;
  const id=this.roomId,version=this.listenerVersion,token={};this.presencePending=token;this.lastPresenceBeat=Date.now();
  try{await this.store.touchPresence(id,this.actor);}catch{if(this.isCurrentRoom(id,version))this.lastPresenceBeat=0;}
  finally{if(this.presencePending===token)this.presencePending=null;}
 }
 tickRoom(){
  const key=presenceKey(this.game);if(key!==this.presenceKey){this.presenceKey=key;if(this.sessionTab==='scores'||this.actor?.id===this.game?.host&&this.sessionTab==='play')this.render();}
  this.heartbeat();this.syncLive();
 }
 applyRoom(room){
  if(room?.state&&this.game&&(Number(room.state.revision)||0)<(Number(this.game.revision)||0))return;
  const changed=this.syncState!=='live';this.syncState='live';
  if(!room){this.error='This invitation no longer exists.';if(this.guest)forgetSeat(this.roomId);this.receive(null,true);return;}
  const displayChanged=this.displayId!==(room.displayId||null);this.displayId=room.displayId||null;this.roomMeta=room;
  if(!this.game)this.error='';
  this.receive(room.state,changed||displayChanged);
  if(this.guest){
   const member=player(room.state,this.actor?.id),closed=['complete','ended'].includes(room.state.phase);
   if(closed)forgetSeat(this.roomId);
   else if(member&&validGuest(this.actor)){this.actor={...this.actor,name:member.name};storeSeat(this.roomId,this.actor,this.seatInfo(room));rememberName(member.name);this.heartbeat();}
   else if(this.actor&&readSeat(this.roomId)?.joined){forgetSeat(this.roomId);}
   if(this.pendingGuest){
    this.pendingGuest=false;
    if(!member&&!closed&&room.state.config.guestOpen&&room.state.players.length<room.state.config.limit)this.act('joinGuest');
   }
  }
 }
 attachRoomWatch(id,version){
  this.roomStop?.();this.roomStop=null;this.listenerFailed=false;const watch=++this.watchGeneration;
  const active=()=>this.isCurrentRoom(id,version)&&watch===this.watchGeneration;
  const failed=e=>{if(!active())return;this.listenerFailed=true;this.syncState='reconnecting';if(!this.game)this.error='Could not open this game. Check the invite and connection. ('+(e.code||e.message||'offline')+')';this.render();};
  try{this.roomStop=this.store.watch(id,room=>{if(!active())return;this.snapshotSequence++;this.applyRoom(room);},failed);}catch(e){failed(e);}
 }
 async syncLive(manual=false){
  if(this.disposed||this.test||this.screen!=='session'||!this.roomId||!this.store?.fetchRoom||(!manual&&(document.hidden||['complete','ended'].includes(this.game?.phase)))||this.syncPending)return;
  const id=this.roomId,version=this.listenerVersion,sequence=this.snapshotSequence,token={};this.syncPending=token;
  let timeout;
  if(manual){this.error='';this.syncState='syncing';this.render();}
  try{
   const room=await Promise.race([this.store.fetchRoom(id),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Connection timed out.')),12000);timeout.unref?.();})]);
   if(!this.isCurrentRoom(id,version))return;
   // A newer listener update may have arrived while the server read was pending.
   if(sequence===this.snapshotSequence||(room?.state&&((Number(room.state.revision)||0)>(Number(this.game?.revision)||0))))this.applyRoom(room);
   else if(this.syncState!=='live'){this.syncState='live';this.render();}
   if(this.listenerFailed)this.attachRoomWatch(id,version);
  }catch(e){if(this.isCurrentRoom(id,version)&&(sequence===this.snapshotSequence||this.listenerFailed)){const changed=this.syncState!=='reconnecting';this.syncState='reconnecting';if(changed)this.render();}}
  finally{clearTimeout(timeout);if(this.syncPending===token)this.syncPending=null;}
 }
 connect(id){
  this.stopSync();this.roomStop?.();this.roomStop=null;const version=++this.listenerVersion;this.roomId=id;
  if(this.guest){const seat=readSeat(id);this.actor=seat?{id:seat.id,name:seat.name,guest:true}:null;if(seat&&!this.guestName)this.guestName=seat.name;}
  this.game=null;this.sessionTab='play';this.page=0;this.displayId=null;this.roomMeta=null;this.showTV=false;this.screen='session';this.test=false;this.error='';this.settingsOpen=false;this.phaseKey='';this.snapshotSequence=0;this.syncState='connecting';
  this.attachRoomWatch(id,version);
  if(this.store?.fetchRoom){this.syncTimer=setInterval(()=>this.tickRoom(),15000);this.syncTimer.unref?.();}
  this.render();
 }
 nicknamePanel(){return `<div class="gp-hero"><div class="gp-hero-copy"><h2>Game nickname</h2><p>Choose the name people will see in games, on the scoreboards and on TV.</p></div></div><div class="gp-panel"><h3>Your game identity</h3>${field('Game nickname',`<input id="gpGameName" maxlength="32" autocomplete="nickname" placeholder="Enter your game nickname" value="${esc(this.gameName)}">`)}<p class="gp-muted">This is separate from your household profile and is saved for future games.</p>${button('saveNickname','Save game nickname')}${button('skipNickname','Back to games','ghost')}</div>`;} 
 gameNameField(){
  if(this.savedGameName&&!this.localOnly)return `<div class="gp-room-meta gp-game-identity"><span>Playing as</span><strong>${esc(this.savedGameName)}</strong></div>`;
  return field('Your game nickname',`<input id="gpGameName" maxlength="32" autocomplete="nickname" value="${esc(this.gameName)}" placeholder="Enter your game nickname">`);
 }
 async persistNickname(){
  const name=this.gameName.trim().slice(0,32);if(!name)throw Error('Enter a game nickname.');
  const result=this.store?.saveNickname?await this.store.saveNickname(this.homeActor,name):{name,failures:[]};
  this.savedGameName=result.name;this.gameName=result.name;
  if(this.homeActor){this.homeActor={...this.homeActor,name:result.name};this.actor=this.homeActor;}
  if(result.failures?.length)this.say='Nickname saved. Some existing rooms could not be renamed; new games use your nickname.';
  else this.say='Game nickname saved.';
  return result.name;
 }
 async refreshRooms(manual=true){
  if(this.disposed||this.guest||this.localOnly||this.roomsRefreshing||!this.activeStop?.refresh||(!manual&&Date.now()-this.lastRoomsRefresh<30000))return;
  this.roomsRefreshing=true;this.lastRoomsRefresh=Date.now();if(manual){this.error='';this.say='';this.render();}
  let timeout;
  try{
   await Promise.race([this.activeStop.refresh(),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Room refresh timed out. Try again when connected.')),10000);timeout.unref?.();})]);
   if(manual)this.say='Room list refreshed.';
  }catch(e){if(manual)this.error=e.message||'Room refresh failed.';}
  finally{clearTimeout(timeout);this.roomsRefreshing=false;if(!this.disposed&&this.screen==='library')this.render();}
 }
 roomCard(a){
  const own=a.owned===true,confirming=own&&this.closeRoomId===a.roomId;
  const phase=a.phase==='lobby'?'Waiting room':a.phase==='complete'?'Finished':a.phase?'In progress':a.verified?'Active':'Checking room';
  return `<div class="gp-active gp-host-room ${own?'gp-owned-room':''}"><div class="gp-host-room-info"><span class="gp-live-dot"></span> ${esc(phase)}<strong>${esc(games[a.kind]?.title||'Party game')}</strong><small>${own?'Hosted by you':'Hosted by '+esc(a.host||'Host')}${a.players!=null?' · '+a.players+'/'+a.limit+' players':''}</small></div><div class="gp-host-room-actions">${confirming?`<small>Close for everyone?</small><div>${button('cancelCloseRoom','Cancel','ghost')}${button('confirmCloseRoom','Close game','danger',a.roomId,this.busy)}</div>`:`<div>${button('resume',own||a.member?'Resume':'Open room','secondary',a.roomId,this.busy)}${own?button('closeLobbyRoom','Close game','danger',a.roomId,this.busy):''}</div>`}</div></div>`;
 }
 library(){
  const active=this.active.filter(a=>a.expiresAt>Date.now()&&!this.closedRooms.has(a.roomId)),own=active.filter(a=>a.owned),other=active.filter(a=>!a.owned);
  return `<div class="gp-hero"><div class="gp-hero-copy"><h2>Game night</h2><p>Pick a game, invite your people, and play together.</p></div><div class="gp-hero-art" aria-hidden="true"><span>✦</span><span>↔</span><span>◉</span></div></div>
  ${this.connectionError?`<div class="gp-lobby-invite gp-reconnect-card"><div><strong>Connection needs attention</strong><small>${esc(this.connectionError)}</small></div>${button('retryGames','Retry connection','secondary')}</div>`:''}
  ${!this.localOnly?`<div class="gp-lobby-invite"><div><strong>Game nickname</strong><small>${esc(this.savedGameName||'Not set')}</small></div>${button('nickname','Edit','secondary')}</div>
  <div class="gp-library-head"><h3>Your hosted games</h3><div class="gp-host-room-heading-actions">${button('toggleRecovery','Recover','ghost')}${button('refreshRooms',this.roomsRefreshing?'Refreshing…':'↻ Refresh','ghost','',this.roomsRefreshing)}</div></div>
  ${this.recoveryOpen?`<div class="gp-panel gp-recovery-panel"><h3>Recover a hosted room</h3><p>Paste a room recovery link or code copied from the Room panel on any player’s device.</p>${field('Room link or code',`<input id="gpRecoveryCode" value="${esc(this.recoveryCode)}" placeholder="Paste room link or code" autocomplete="off">`)}${button('recoverRoom','Recover room','secondary','',this.busy)}</div>`:''}
  ${own.length?`<div class="gp-room-list">${own.map(a=>this.roomCard(a)).join('')}</div>`:'<div class="gp-empty gp-host-empty">No hosted games listed. Start a new game below or refresh to check again.</div>'}
  ${other.length?`<div class="gp-library-head"><h3>Other active rooms</h3></div><div class="gp-room-list">${other.map(a=>this.roomCard(a)).join('')}</div>`:''}
  <div class="gp-lobby-invite"><div><strong>Guest lobby</strong><small>One permanent link for all open games.</small></div>${button('share','Copy lobby link','secondary')}</div>`:''}
  <div class="gp-library-head"><h3>All games</h3></div>
  <div class="gp-library">${Object.entries(games).map(([k,v])=>`<button type="button" class="gp-game-tile ${v.theme}" data-act="select" data-value="${k}"><div class="gp-game-art"><b>${v.icon}</b><span class="gp-art-ring"></span><span class="gp-art-dot"></span></div><div class="gp-game-copy"><small>${v.tag} · ${v.min}–12 players</small><strong>${v.title}</strong><p>${v.description}</p><span class="gp-open">Play game <span>↗</span></span></div></button>`).join('')}</div>
  <div class="gp-info"><strong>Try before game night</strong><p>Choose any game, then select Test mode. You can control every simulated player from this device.</p></div>`;
 }
 configFields(live=false){
  const c=this.config,kind=this.kind,min=games[kind].min;
  return `<div class="gp-config-grid">
   ${field('Player limit',select('limit',numericOpts(c.format==='team'?4:min,12),c.limit))}
   ${field('Game length',select('roundLimit',[[0,'Casual · open ended'],...numericOpts(2,30).map(([n])=>[n,'Tournament · '+n+' rounds'])],c.roundLimit))}
   ${['wavelength','impostor'].includes(kind)?field('Clue style',select('mode',[['person','In person · out loud'],['online','Online · type clues']],c.mode)):''}${kind==='wavelength'?field('Format',select('format',[['casual','Everyone guesses'],['team','Blue vs Coral teams']],c.format)):''}
  </div>
  ${kind==='wavelength'?`<div class="gp-cat-head"><div><h4>Prompt categories</h4><small>${c.categories.length} selected · ${c.categories.length*50} prompts</small></div><div>${button('allCats','All','slim')}${button('noCats','None','slim')}</div></div><div class="gp-cats">${Object.keys(wavePrompts).map((name,i)=>`<button type="button" data-act="category" data-value="${esc(name)}" class="${c.categories.includes(name)?'on':''}" aria-pressed="${c.categories.includes(name)}"><span>${['☀','♨','♧','❋','▷','♡','⌂','✈','▤','⌘','⚡','♫','◇','☁','☆','✦','$','◎','↔','❖'][i]}</span><strong>${esc(name)}</strong><small>50 prompts</small></button>`).join('')}</div>`:''}
  ${!this.test&&!this.localOnly?'<label class="gp-check"><input type="checkbox" data-config="guestOpen" '+(c.guestOpen?'checked':'')+'> Allow new guests with the invite link</label>':''}`;}
 setup(){const m=games[this.kind],min=this.config.format==='team'?4:m.min;return `<div class="gp-setup ${m.theme}"><div class="gp-setup-top">${button('back','← All games','ghost')}<span class="gp-pill">${m.min}–12 players</span></div><div class="gp-setup-title"><span class="gp-emblem">${m.icon}</span><div><h2>${m.title}</h2><p>${m.how}</p></div></div><div class="gp-panel"><h3>Game settings</h3>${this.gameNameField()}${this.configFields()}<div class="gp-launch-actions">${!this.localOnly?button('create','Create new room','primary'):''}</div></div><div class="gp-panel gp-test-panel"><div><h3>Test mode</h3><p>No other players or Firebase needed. Switch between simulated players to check every role.</p></div><div class="gp-test-start">${field('Simulated players',select('testPlayers',numericOpts(min,Math.max(min,this.config.limit)),Math.max(min,this.config.testPlayers)))}${button('test','Launch test','secondary')}</div></div></div>`;}
 session(){
  const g=this.game,a=this.actor;
  if(!g)return `<div class="gp-session gp-wait-screen"><div class="gp-session-head">${button('back',this.guest?'← Lobby':'← Games','ghost')}</div><div class="gp-stage gp-center"><div class="gp-emblem">✦</div><h2>${this.error?'Room unavailable':'Connecting…'}</h2><p>${this.error?'Check your connection or choose another game from the lobby.':'Waiting for the game room.'}</p>${this.syncButton()}</div></div>`;
  const meta=games[g.kind],p=player(g,a?.id),host=a?.id===g.host,member=!!p,active=g.roundPlayers.includes(a?.id);
  const tab=this.sessionTab;
  let h=`<div class="gp-session ${meta.theme} gp-state-${g.phase}"><header class="gp-session-head"><div class="gp-game-heading">${button('back','←','ghost')}<div class="gp-session-name"><span>${meta.icon}</span> ${meta.title}<small>${g.phase==='lobby'?'Waiting room':g.phase==='complete'?'Final results':`Round ${g.round}${g.config.roundLimit?' / '+g.config.roundLimit:''}`}</small></div></div><div class="gp-badges">${p?`<span class="gp-score-chip">★ ${formatScore(p.score)}</span>`:''}${member&&!this.test?button('tab','TV','ghost','connectTV'):''}${button('fullscreen','⛶','ghost')}</div></header>`;
  if(this.test)h+=`<div class="gp-simulator"><span>TEST</span><select aria-label="Switch simulated player" id="gpSimPlayer">${g.players.map(x=>`<option value="${esc(x.id)}" ${x.id===a?.id?'selected':''}>${esc(x.name)}${x.id===g.host?' · Host':''}</option>`).join('')}</select>${button('addTest','+ Player','slim','',g.players.length>=g.config.limit)}${button('previewTV',tab==='tvPreview'?'Play':'TV preview','slim')}</div>`;
  if(g.phase==='ended')return h+`<div class="gp-stage gp-center"><div class="gp-emblem">✦</div><h2>Game ended</h2><p>The host closed this room.</p>${button('back',this.guest?'Back to lobby':'Return to games')}</div></div>`;
  if(!member){
   const text=`${g.players.length} of ${g.config.limit} players · ${g.phase==='lobby'?'Waiting to start':'Game in progress'}`;
   const closed=g.phase==='complete'||g.phase==='ended'||(this.guest&&!g.config.guestOpen);
   return h+`<div class="gp-stage gp-center"><div class="gp-emblem">${meta.icon}</div><h2>Join ${meta.title}</h2><p>${text}</p>${!closed&&g.players.length>=g.config.limit&&this.guest?'<p class="gp-muted">Room full. Reopen using the browser you originally joined with, or ask the host to remove an abandoned seat.</p>':''}${closed?'<p>This room is not accepting new players.</p>':this.guest?field('Your display name',`<input id="gpGuestName" autocomplete="nickname" maxlength="32" value="${esc(this.guestName)}" placeholder="Enter your name">`)+button('joinGuest','Join game','primary','',g.players.length>=g.config.limit):this.gameNameField()+button('join','Join game','primary','',g.players.length>=g.config.limit)}</div></div>`;
  }
  let body='';
  if(tab==='scores')body=this.roster(g,p);
  else if(tab==='room')body=this.roomPanel(g,p,host);
  else if(tab==='settings'&&host)body=this.liveSettings(g);
  else if(tab==='connectTV')body=this.tvPanel(g);
  else if(tab==='tvPreview'&&this.test)body=`<div class="gp-tv-preview-area">${renderTV(projectTV(g),{preview:true,animate:g.phase==='result'||g.phase==='complete'})}</div>`;
  else if(tab==='round'&&['result','complete'].includes(g.phase))body=this.roundDetails(g);
  else body=`<div class="gp-stage gp-play-stage ${g.kind==='wavelength'?'gp-wave-stage':''}">${host&&!this.test?this.offlineNotice(g):''}${g.kind==='wavelength'?this.waveBoard(g,p):''}${this.stage(g,p,host,active)}</div>`;
  const tabs=[['play','▷','Play'],['scores','★','Scores'],['room','⚙','Room']];
  h+=`<div class="gp-session-body">${body}</div><nav class="gp-game-nav" aria-label="Game panels">${tabs.map(([k,i,l])=>`<button type="button" class="${tab===k||(k==='scores'&&tab==='round')||(k==='room'&&['settings','connectTV'].includes(tab))?'on':''}" data-act="tab" data-value="${k}"><b>${i}</b><span>${l}</span></button>`).join('')}</nav></div>`;
  return h;
 }
 guestLobby(){
  const rooms=this.active.filter(x=>x.expiresAt>Date.now()),saved=Object.entries(seatMap()).filter(([id,a])=>validRoom(id)&&validGuest(a)&&a.joined&&a.expiresAt>Date.now());
  const extra=saved.filter(([id])=>!rooms.some(r=>r.roomId===id)).map(([id,a])=>({roomId:id,kind:a.kind,host:a.host,expiresAt:a.expiresAt}));
  const all=[...rooms,...extra].sort((a,b)=>Number(!!readSeat(b.roomId))-Number(!!readSeat(a.roomId)));
  return `<div class="gp-hero"><div class="gp-hero-copy"><h2>Game night</h2><p>Pick a live game and join the fun.</p></div><div class="gp-hero-art" aria-hidden="true"><span>✦</span><span>↔</span><span>◉</span></div></div><div class="gp-panel"><h3>Your name</h3>${field('Display name',`<input id="gpGuestName" autocomplete="nickname" maxlength="32" value="${esc(this.guestName)}" placeholder="Enter your name">`)}<p class="gp-muted">Your seats are saved in this browser so you can return after closing it.</p></div><div class="gp-library-head"><h3>Active games</h3><span>${all.length} rooms</span></div>${all.length?`<div class="gp-room-list">${all.map(a=>{const seat=readSeat(a.roomId);return `<div class="gp-active ${games[a.kind]?.theme||'wave'}"><div><span class="gp-live-dot"></span> <strong>${esc(games[a.kind]?.title||'Party game')}</strong><small>Hosted by ${esc(a.host||'Host')}${a.players!=null?' · '+a.players+'/'+a.limit+' players':''}${a.phase&&a.phase!=='lobby'?' · In progress':''}${seat?.joined?' · Your saved seat':''}</small></div>${button('guestOpen',seat?'Rejoin':a.players!=null&&a.players>=a.limit?'Open room':'Join','primary',a.roomId)}</div>`;}).join('')}</div>`:'<div class="gp-panel gp-center"><div class="gp-emblem">✦</div><h3>No games yet</h3><p>Ask your host to start a game. New rooms appear here automatically.</p></div>'}`;
 }
 pager(total,size=4){
  const pages=Math.max(1,Math.ceil(total/size)),page=Math.min(this.page,pages-1);
  return pages>1?`<div class="gp-pager">${button('page','‹','ghost',String(page-1),page===0)}<span>${page+1} / ${pages}</span>${button('page','›','ghost',String(page+1),page===pages-1)}</div>`:'';
 }
 slice(items,size){const page=Math.min(this.page,Math.max(0,Math.ceil(items.length/size)-1));return items.slice(page*size,(page+1)*size);}
 roomPanel(g,p,host){
  return `<section class="gp-panel gp-room-panel"><h2>Room controls</h2><div class="gp-room-meta"><strong>${esc(p.name)}</strong><span>${g.players.length}/${g.config.limit} players · ${host?'Host':'Player'}</span>${!this.test?button('copyRecovery','Room code','slim'):''}</div><div class="gp-room-actions">${!this.test?`<div class="gp-room-action"><div><strong>Invite friends</strong><small>One permanent lobby link for every game</small></div>${button('share','Copy link','secondary')}</div><div class="gp-room-action"><div><strong>Big screen</strong><small>Choose a TV or open the scoreboard</small></div>${button('tab','Connect TV','secondary','connectTV')}</div>`:''}${host&&!['complete','ended'].includes(g.phase)?`<div class="gp-room-action"><div><strong>Game settings</strong><small>Players, clue mode and prompts</small></div>${button('toggleSettings','Edit','secondary')}</div>${!['lobby','result'].includes(g.phase)?button('skip','Skip this round','ghost'):''}`:''}${host?button('end',g.phase==='complete'?'Close room':'End game','danger'):button('leave','Leave game','danger')}${button('back',this.guest?'Back to lobby':'Back to games','ghost')}</div></section>`;
 }
 liveSettings(g){
  const c=this.config,kind=g.kind,min=games[kind].min,cats=Object.keys(wavePrompts);
  return `<section class="gp-panel gp-live-settings"><div class="gp-row">${button('tab','‹ Room','ghost','room')}<h3>Game settings</h3></div>${kind==='wavelength'?`<div class="gp-settings-switch">${button('settingsPage','General',this.settingsPage==='general'?'selected':'ghost','general')}${button('settingsPage','Categories',this.settingsPage==='cats'?'selected':'ghost','cats')}</div>`:''}
  ${this.settingsPage==='cats'&&kind==='wavelength'?`<div class="gp-row"><span>${c.categories.length} selected</span><div>${button('allCats','All','slim')}${button('noCats','None','slim')}</div></div><div class="gp-cats">${this.slice(cats,6).map(name=>`<button type="button" data-act="category" data-value="${esc(name)}" class="${c.categories.includes(name)?'on':''}"><strong>${esc(name)}</strong><small>50 prompts</small></button>`).join('')}</div>${this.pager(cats.length,6)}`:`<div class="gp-config-grid">${field('Player limit',select('limit',numericOpts(c.format==='team'?4:min,12),c.limit))}${field('Length',select('roundLimit',[[0,'Open ended'],...numericOpts(2,30).map(([n])=>[n,n+' rounds'])],c.roundLimit))}${['wavelength','impostor'].includes(kind)?field('Clue style',select('mode',[['person','In person · out loud'],['online','Online · type clues']],c.mode)):''}${kind==='wavelength'?field('Format',select('format',[['casual','Everyone guesses'],['team','Blue vs Coral']],c.format)):''}</div>${!this.test?`<label class="gp-check"><input type="checkbox" data-config="guestOpen" ${c.guestOpen?'checked':''}> List in public guest lobby</label>`:''}`}${button('saveSettings','Save settings','primary')}</section>`;
 }
 tvPanel(g){
  const screens=this.screens.filter(s=>s.expiresAt>Date.now());
  const standby=this.baseURL('tv.html');
  return `<section class="gp-panel gp-tv-panel"><div class="gp-row">${button('tab','‹ Room','ghost','room')}<h3>Connect TV</h3></div>
   <div class="gp-tv-intro"><strong>Available screens</strong><p>Open <b class="gp-link-text">${esc(standby.replace(/^https?:\/\//,''))}</b> in your TV browser or another display, once. It will appear below.</p></div>
   ${!this.guest?`<div class="gp-screen-list">${screens.length?this.slice(screens,3).map(s=>`<div class="gp-screen"><div><b>▣ ${esc(s.name)}</b><small>${s.displayId===this.displayId?'Showing this game':'Online'}</small></div>${button('assignTV',s.displayId===this.displayId?'Connected':'Connect','secondary',s.id,s.displayId===this.displayId)}</div>`).join(''):'<p class="gp-empty">No registered screens online yet.</p>'}</div>${this.pager(screens.length,3)}`:''}
   ${button('findTV','Find nearby display','primary')}${this.displayId?'':'<small>Older rooms may need a new TV link first.</small>'}
   <div class="gp-tv-buttons">${button('openTV','Open scoreboard','ghost')}${button('copyTV','Copy TV link','ghost')}${button('copyStandby','Copy TV setup link','ghost')}</div><small class="gp-muted">Nearby discovery depends on the browser and TV. Screens already open on the TV page work without casting.</small></section>`;
 }
 roundDetails(g){
  const results=[...g.results].sort((a,b)=>b.points-a.points);
  const answers=g.kind==='bluff'&&this.detailMode==='answers';
  const data=answers?g.options:results;
  return `<section class="gp-panel gp-round-details"><div class="gp-row">${button('tab','‹ Scores','ghost','scores')}<h3>Round details</h3></div>${g.kind==='bluff'?`<div class="gp-settings-switch">${button('detailMode','Points',!answers?'selected':'ghost','points')}${button('detailMode','Answers',answers?'selected':'ghost','answers')}</div>`:''}<div class="gp-result-list">${this.slice(data,2).map(r=>answers?`<div><span><strong>${esc(r.text)}</strong><small>${r.truth?'Real answer':'By '+esc(player(g,r.owner)?.name)}</small></span><b>${Object.values(g.votes).filter(v=>v===r.id).length} votes</b></div>`:`<div><span><strong>${esc(r.name||player(g,r.id)?.name)}</strong><small>${r.guess!=null?'Guess '+r.guess+' · '+Math.abs(r.guess-g.target)+' away':esc(g.entries[r.id]||'')}</small></span><b>+${r.points}</b></div>`).join('')||'<p>No points awarded.</p>'}</div>${this.pager(data.length,2)}${button('tab','Back to play','primary','play')}</section>`;
 }
 baseURL(file){const u=new URL(file,typeof location==='undefined'?'https://rentsomechairs.github.io/household/':location.href);u.search='';u.hash='';return u.href;}
 startScreenWatch(){
  this.screenStop?.();this.screenStop=null;this.screens=[];
  if(!this.guest&&!this.test)try{this.screenStop=this.store.watchScreens(s=>{this.screens=s;if(this.sessionTab==='connectTV')this.render();},e=>{this.error='TV discovery: '+e.message;this.render();});}catch(e){this.error=e.message;}
 }
 roster(g,p){
  const team=g.kind==='wavelength'&&g.config.format==='team',host=p.id===g.host;
  const all=[...g.players].sort((a,b)=>g.phase==='lobby'?0:b.score-a.score);
  return `<div class="gp-roster-panel"><h2>Scores</h2><div class="gp-roster-head"><strong>${g.players.length}/${g.config.limit} players</strong><span>${g.phase==='lobby'?'Waiting room':team?'Team scores':'Leaderboard'}</span></div>
  ${team?`<div class="gp-team-scores"><div class="blue">Blue <b>${formatScore(g.teamScores[0])}</b></div><div class="coral">Coral <b>${formatScore(g.teamScores[1])}</b></div></div>`:g.kind==='wavelength'?'<div class="gp-total">Combined score <strong>'+g.teamPoints+'</strong></div>':''}
  <div class="gp-roster">${this.slice(all,6).map(x=>`<div class="gp-person ${x.id===p.id?'you':''}"><span class="gp-avatar ${team?(x.team?'coral':'blue'):''}">${esc(initials(x.name))}</span><div><strong>${esc(x.name)}${x.id===p.id?' (you)':''}</strong><small>${[x.id===g.host?'Host':null,x.guest?(this.test?'Guest':guestStatus(g,x)):null,g.giver===x.id&&g.phase!=='lobby'?'Clue giver':null,team?(x.team?'Coral':'Blue'):null,!g.roundPlayers.includes(x.id)&&g.phase!=='lobby'&&!['result','complete'].includes(g.phase)?'Next round':null].filter(Boolean).join(' · ')||'Player'}</small></div><b>${formatScore(x.score)}</b>${host&&g.phase==='lobby'&&team?button('team','⇄','slim',x.id):''}${host&&x.id!==g.host&&(['lobby','result'].includes(g.phase)||(x.guest&&!['complete','ended'].includes(g.phase)))?`<button type="button" class="gp-btn slim" data-act="remove" data-value="${esc(x.id)}" title="Remove ${esc(x.name)}" aria-label="Remove ${esc(x.name)}">×</button>`:''}</div>`).join('')}</div>${this.pager(all.length,6)}${['result','complete'].includes(g.phase)?button('tab','Round details','secondary','round'):''}</div>`;
 }
 offlineNotice(g){
  if(['ended','complete'].includes(g.phase))return '';
  const offline=g.players.filter(x=>x.guest&&guestStatus(g,x).startsWith('Offline'));
  return offline.length?`<div class="gp-offline-notice"><span>${offline.length===1?esc(offline[0].name)+' is offline':offline.length+' guests are offline'}. Seat reserved.</span>${button('tab','Players','ghost','scores')}</div>`:'';
 }
 syncButton(){
  if(this.test||!this.store?.fetchRoom)return '';
  const status=this.syncState==='live'?'Live':this.syncState==='syncing'?'Syncing…':this.syncState==='reconnecting'?'Reconnect':'Connecting…';
  return `<button type="button" class="gp-btn ghost gp-sync ${this.syncState==='live'?'is-live':''}" data-act="sync" title="Refresh game from server" aria-label="Refresh game from server: ${status}"><i></i>${status} ↻</button>`;
 }
 waveBoard(g,p){
  const giver=player(g,g.giver),inRound=['clue','guess','result'].includes(g.phase),team=g.config.format==='team';
  const sorted=[...g.players].sort((a,b)=>b.score-a.score);
  return `<section class="gp-wave-board" aria-label="Live scores and hint giver">
   <div class="gp-wave-role"><div><small>${inRound?'Hint giver':'Live scores'}</small><strong title="${inRound?esc(giver?.name||'Player'):''}">${inRound?esc(giver?.name||'Player')+(giver?.id===p.id?' (you)':''):g.phase==='lobby'?'Waiting to start':'Game finished'}</strong></div><div class="gp-wave-tools">${canReroll(g,p.id)?button('reroll','↻ Skip prompt','ghost'):''}${this.syncButton()}</div></div>
   <div class="gp-wave-total">${team?`<span class="blue">Blue <b>${formatScore(g.teamScores[0])}</b></span><span class="coral">Coral <b>${formatScore(g.teamScores[1])}</b></span>`:`<span>Combined score <b>${formatScore(g.teamPoints)}</b></span>`}</div>
   <div class="gp-wave-ranks" style="--wave-cols:${sorted.length<=2?2:sorted.length<=6?3:4}">${sorted.map(x=>`<div class="gp-wave-rank ${x.id===p.id?'you':''} ${team?(x.team?'coral':'blue'):''}" title="${esc(x.name)}: ${formatScore(x.score)} points"><span>${esc(x.name)}</span><b>${formatScore(x.score)}</b></div>`).join('')}</div>
  </section>`;
 }
 stage(g,p,host,active){
  const me=p.id,meta=games[g.kind];
  if(g.phase==='lobby')return `<div class="gp-center"><div class="gp-emblem">${meta.icon}</div><h2>${g.players.length<2?'Waiting for second player':'Ready to play?'}</h2><p>${g.config.format==='team'?'At least two players per team. Use ⇄ to change teams.':`Minimum ${meta.min} players. Invite up to ${g.config.limit}.`}</p>${host?button('start','Start game','primary','',!ready(g)):'<p>Your host will start the game.</p>'}${button('tab','View players','ghost','scores')}${!this.test?button('share','Copy guest lobby link','secondary'):''}</div>`;
  if(g.phase==='complete'){
   const top=Math.max(...g.players.map(x=>x.score));const winners=g.players.filter(x=>x.score===top).map(x=>x.name).join(' & ');const team=g.config.format==='team';
   return `<div class="gp-center gp-finale"><span class="gp-emblem">✦</span><h2>That’s a wrap!</h2><p>${team?'Winning team':'Top scorer'} </p><div class="gp-winner">${esc(team?(g.teamScores[0]===g.teamScores[1]?'Tie game':g.teamScores[0]>g.teamScores[1]?'Blue team':'Coral team'):winners)}</div><p>${g.round} rounds played</p>${host?button('end','Finish game'):''}</div>`;
  }
  if(g.phase==='result')return this.reveal(g,host,p);
  if(!active)return `<div class="gp-center"><h2>${g.config.format==='team'?'Watch the '+(g.turnTeam?'Coral':'Blue')+' team':'You’re in!'}</h2><p>${g.config.format==='team'?'Your team will have its turn soon.':'You’ll play in the next round.'}</p>${g.kind==='wavelength'?this.spectrum(g,false,false):''}</div>`;
  if(g.kind==='wavelength'){
   const giver=g.giver===me;
   if(g.phase==='clue')return `<h2>${giver?'Give a clue':'Waiting for the clue'}</h2><p>${giver?'Only you can see the target. Write a clue that fits it.':esc(player(g,g.giver)?.name)+' is writing a clue.'}</p>${this.spectrum(g,giver,false)}${giver?this.answerBox('Type your clue','clue','Lock clue'):''}`;
   if(giver)return `<h2>${g.config.mode==='person'?'Give your clue aloud':'Clue locked'}</h2><p>${g.config.mode==='person'?'Say a word or phrase that matches the hidden target. No need to type.':esc(g.clue)}</p>${this.spectrum(g,true,false)}${this.progress(count(g.entries),guessers(g).length,'guesses locked')}`;
   if(has(g.entries,me))return `<h2>Guess locked!</h2>${this.spectrum(g,false,false,g.entries[me])}<p>Your guess: ${g.entries[me]}</p>${this.progress(count(g.entries),guessers(g).length,'guesses locked')}`;
   return `<h2>${g.config.mode==='person'?'Listen to the clue':'Where does this clue fit?'}</h2>${g.clue?'<div class="gp-clue">'+esc(g.clue)+'</div>':''}<p>Drag directly on the number line.</p>${this.spectrum(g,false,true)}<div class="gp-value"><span>Your guess</span><strong id="gpGuessValue">${this.guess}</strong></div>${button('guess','Lock guess','primary')}${this.progress(count(g.entries),guessers(g).length,'guesses locked')}`;
  }
  if(g.kind==='impostor'&&g.phase==='escape'){
   if(spokenOdd(g)){
    const judge=oddJudge(g),caught=player(g,g.odd)?.name||'The outsider',judgeName=player(g,judge)?.name||'The judge';
    if(g.odd===me)return `<div class="gp-center gp-odd-escape"><div class="gp-emblem">◉</div><h2>You were caught!</h2><p>Say your one final guess out loud. Get it right for 2 points.</p><div class="gp-role danger"><small>Your subtle hint</small><strong>${esc(oddHint(g))}</strong></div><p>${esc(judgeName)} will confirm your answer.</p></div>`;
    if(me===judge)return `<h2>Judge the final guess</h2><p>Listen to ${esc(caught)}’s one spoken guess. Keep your screen private.</p><div class="gp-role gp-odd-secret"><small>Secret word</small><strong>${esc(g.answer)}</strong></div><p>Did they say the correct word?</p><div class="gp-odd-judge">${button('judgeEscape','✓ Correct · +2','primary','correct')}${button('judgeEscape','✕ Incorrect','secondary','incorrect')}</div>`;
    return `<div class="gp-center gp-odd-escape"><div class="gp-emblem">◉</div><h2>${esc(caught)} was caught!</h2><p>Listen to their final guess. ${esc(judgeName)} will confirm the result.</p></div>`;
   }
   return `<h2>${g.odd===me?'You were caught!':'The outsider was caught'}</h2><p>${g.odd===me?'One chance to work out the secret word and earn two points.':esc(player(g,g.odd)?.name)+' has one chance to escape.'}</p>${g.odd===me?this.answerBox('Guess the secret word','escape','Submit final guess'):''}`;
  }
  let h=`<div class="gp-prompt"><small>${g.kind==='impostor'?'CATEGORY':g.kind==='bluff'?'THE QUESTION':'MAKE IT FUNNY'}</small><h2>${esc(g.prompt.text)}</h2></div>`;
  if(g.kind==='impostor'&&g.phase==='write'){
   h+=g.odd===me?`<div class="gp-role danger gp-odd-secret"><small>YOUR ROLE · OUTSIDER</small><strong>You’re the outsider</strong><div class="gp-odd-private-hint"><small>Private hint</small><b>${esc(oddHint(g))}</b></div><p>Blend in without giving away your role.</p></div>`:`<div class="gp-role gp-odd-secret"><small>YOUR SECRET WORD</small><strong>${esc(g.answer)}</strong><p>Give a clue without saying the secret word.</p></div>`;
   if(spokenOdd(g))return h+`<div class="gp-odd-verbal"><h3>Say one clue out loud</h3><p>Take turns in this order. Discuss after everyone has spoken.</p><ol class="gp-odd-order">${g.roundPlayers.map(id=>`<li class="${id===me?'you':''}"><span>${esc(player(g,id)?.name||'Player')}</span>${id===me?'<b>You</b>':''}</li>`).join('')}</ol></div>${host?button('startVote','Start voting','primary'):'<p class="gp-wait">The host will start voting when everyone has spoken.</p>'}`;
  }
  if(g.phase==='write')return h+`<h3>${g.kind==='bluff'?'Invent a believable lie':g.kind==='comedy'?'Write your punchline':'Give a short clue'}</h3>${has(g.entries,me)?`<div class="gp-locked">✓ Answer locked <strong>${esc(g.entries[me])}</strong></div>`:this.answerBox(g.kind==='impostor'?'Your clue':'Your answer','write','Lock in')}${this.progress(count(g.entries),g.roundPlayers.length,'answers locked')}`;
  if(g.phase==='vote'){
   const options=g.options.filter(o=>o.owner!==me);
   const current=this.slice(options,1)[0],i=Math.min(this.page,options.length-1);
   const heading=g.kind==='bluff'?'Which answer is true?':g.kind==='comedy'?'Which answer is funniest?':'Who is the outsider?';
   h=`<div class="gp-vote-title"><small>${esc(g.prompt.text)}</small><h2>${heading}</h2></div>`;
   if(has(g.votes,me))return h+'<div class="gp-locked">✓ Vote locked. Waiting for others.</div>'+this.progress(count(g.votes),g.roundPlayers.length,'votes locked');
   if(spokenOdd(g))return h+`<p>Tap the person you think is the outsider.</p><div class="gp-odd-vote-grid">${options.map(o=>`<button type="button" title="${esc(o.text)}" aria-pressed="${this.choice===o.id}" class="gp-btn gp-odd-candidate ${this.choice===o.id?'selected':'secondary'}" data-act="pick" data-value="${esc(o.id)}"><span class="gp-odd-avatar">${esc(initials(o.text))}</span><span>${esc(o.text)}</span>${this.choice===o.id?'<b>✓</b>':''}</button>`).join('')}</div>`+button('vote',this.choice?'Lock vote':'Choose a player','primary','',!this.choice)+this.progress(count(g.votes),g.roundPlayers.length,'votes locked');
   if(current)h+=`<div class="gp-option-card"><span>OPTION ${i+1} OF ${options.length}</span><h3>${esc(current.text)}</h3>${g.kind==='impostor'?'<p>'+esc(g.entries[current.owner]||'')+'</p>':''}${button('pick',this.choice===current.id?'✓ Selected':'Select this answer',this.choice===current.id?'selected':'secondary',current.id)}</div>`;
   return h+this.pager(options.length,1)+button('vote',this.choice?'Lock vote':'Choose an answer','primary','',!this.choice)+this.progress(count(g.votes),g.roundPlayers.length,'votes locked');
  }
  return h;
 }
 answerBox(label,action,cta){return field(label,`<textarea id="gpDraft" maxlength="200" rows="3" placeholder="${esc(label)}…">${esc(this.draft)}</textarea>`)+button(action,cta);}
 progress(n,total,label){return `<div class="gp-progress"><div><span>${label}</span><strong>${n}/${total}</strong></div><div class="gp-progress-line"><i style="width:${Math.round(100*n/Math.max(1,total))}%"></i></div></div>`;}
 spectrum(g,target=false,interactive=false,locked=null){
  const markers=g.phase==='result'?g.results.filter(r=>r.guess!=null):[];
  return `<div class="gp-spectrum"><div class="gp-category">${esc(g.prompt.category)} · ${esc(g.prompt.context)}</div><div class="gp-ends"><strong>${esc(g.prompt.left)}</strong><strong>${esc(g.prompt.right)}</strong></div><div class="gp-track">
   ${target||g.phase==='result'?`<i class="gp-target-band" style="left:${Math.max(0,g.target-5)}%;width:${Math.min(100,g.target+5)-Math.max(0,g.target-5)}%"></i><i class="gp-target" style="left:${g.target}%"><span>${g.target}</span></i>`:''}
   ${interactive?`<input aria-label="Guess on the spectrum" id="gpSlider" type="range" min="0" max="100" value="${this.guess}">`:''}
   ${locked!==null?`<i class="gp-guess-marker" style="left:${locked}%"></i>`:''}
   ${markers.map((r,i)=>`<i title="${esc(r.name||player(g,r.id)?.name)}: ${r.guess}" class="gp-guess-marker" style="left:${r.guess}%;--marker-y:${i%3*8}px"></i>`).join('')}
   </div><div class="gp-ticks"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>${target?'<div class="gp-target-note">Secret target · <b>'+g.target+'</b></div>':''}</div>`;
 }
 reveal(g,host,p){
  const mine=g.results.find(r=>r.id===p.id),byScore=[...g.results].sort((a,b)=>b.points-a.points),top=byScore[0];
  let h=`<div class="gp-reveal-head"><div><span class="gp-overline">THE REVEAL</span><h2>${g.results.length?'Round results':'Round skipped'}</h2></div><div class="gp-earned">+${mine?.points||0}<small>points</small></div></div>`;
  if(g.kind==='wavelength')h+=`${this.spectrum(g,true,false)}<p class="gp-result-summary">${mine?.guess!=null?`Your guess: ${mine.guess} · ${Math.abs(mine.guess-g.target)} away`:g.results.length?'Great clues make great guesses.':'No points this round.'}</p>`;
  if(g.kind==='bluff')h+=`<div class="gp-truth"><small>THE REAL ANSWER</small><h2>${esc(g.answer)}</h2><p>${esc(g.explanation)}</p></div>`;
  if(g.kind==='impostor')h+=`<div class="gp-truth"><small>${g.found?(g.escaped?'CAUGHT, BUT ESCAPED':'OUTSIDER CAUGHT'):'OUTSIDER GOT AWAY'}</small><h2>${esc(g.results.find(r=>r.id===g.odd)?.name||player(g,g.odd)?.name)}</h2><p>Secret word: ${esc(g.answer)}${g.finalGuess?' · Final guess: '+esc(g.finalGuess):spokenOdd(g)&&g.found?' · Spoken guess: '+(g.escaped?'correct':'incorrect'):''}</p></div>`;
  if(g.kind==='comedy'&&top)h+=`<div class="gp-truth"><small>TOP PUNCHLINE</small><h2>${esc(g.entries[top.id])}</h2><p>${esc(top.name||player(g,top.id)?.name)} · ${top.votes||0} votes</p></div>`;
  if(top)h+=`<div class="gp-round-leader"><span>★ Round leader</span><strong>${esc(top.name||player(g,top.id)?.name)} +${top.points}</strong></div>`;
  h+=button('tab','See all results','secondary','round');
  return h+(host?button('next',g.config.roundLimit&&g.round>=g.config.roundLimit?'Show final scores':'Next round'):'<p class="gp-wait">Waiting for the host to continue.</p>');
 }
 render(){
  if(this.disposed)return;
  const focused=document.activeElement,focusId=focused?.id,selection=focused?.selectionStart;
  this.root.classList.add('gp-root');
  const playing=this.screen==='session';
  if(playing){this.root.classList.add('gp-viewport');document.body?.classList.add('gp-playing');}
  else{this.root.classList.remove?.('gp-viewport');document.body?.classList.remove('gp-playing');}
  let h=this.screen==='nickname'?this.nicknamePanel():this.screen==='library'?this.library():this.screen==='guest-lobby'?this.guestLobby():this.screen==='setup'?this.setup():this.session();
  this.root.innerHTML=h+`<div class="gp-feedback" role="status">${this.busy?'Saving…':this.copyURL?`<label>Copy link <input readonly value="${esc(this.copyURL)}" onclick="this.select()"></label>`:esc(this.error||this.say)}</div>`;
  this.fitPanel();
  if(focusId&&['gpDraft','gpGuestName','gpGameName','gpRecoveryCode'].includes(focusId)){const input=this.root.querySelector('#'+focusId);if(input){input.focus({preventScroll:true});try{input.setSelectionRange(selection,selection);}catch{}}}
 }
 fitPanel(){
  if(this.screen!=='session'||!globalThis.requestAnimationFrame||!this.root.querySelector)return;
  requestAnimationFrame(()=>{
   if(this.disposed||this.screen!=='session')return;
   const panel=this.root.querySelector('.gp-session-body > :first-child')||this.root.querySelector('.gp-session > .gp-stage');
   if(!panel?.style)return;
   panel.style.zoom='1';
   for(let i=0;i<2;i++){
    const height=panel.clientHeight,need=panel.scrollHeight;
    if(!height||need<=height+2)break;
    const current=Number(panel.style.zoom)||1;
    panel.style.zoom=String(Math.max(.65,current*height/need*.98));
   }
  });
 }
 async doAction(action,actor=this.actor){
  if(this.test){this.receive(reduceGame(this.game,actor,{round:this.game.round,promptKey:this.game.prompt?.key,...action}));return;}
  const id=this.roomId,version=this.listenerVersion,sequence=this.snapshotSequence;
  const payload={round:this.game.round,...(this.game.kind==='wavelength'&&['guess','clue','reroll'].includes(action.type)?{promptKey:this.game.prompt?.key}:{}),...action};
  let timeout;
  let next;
  try{
   const pending=this.store.action(id,actor,payload);
   // A stalled lock-in should not keep the controls disabled indefinitely.
   next=await (['guess','clue','reroll','next','skip','start','write','vote','escape','startVote','judgeEscape'].includes(action.type)?Promise.race([pending,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Game sync timed out. Refresh the game before trying again.')),18000);timeout.unref?.();})]):pending);
  }finally{clearTimeout(timeout);}
  if(this.isCurrentRoom(id,version)&&next&&(sequence===this.snapshotSequence||(Number(next.revision)||0)>(Number(this.game?.revision)||0)))this.receive(next);
 }
 async act(a,v){
  if(this.disposed)return;
  if(a==='sync'){await this.syncLive(true);return;}
  if(a==='refreshRooms'){await this.refreshRooms(true);return;}
  if(a==='retryGames'){this.onRetry?.();return;}
  if(this.busy)return;
  this.error='';this.say='';this.copyURL='';
  if(a==='skipNickname'){this.screen='library';this.render();this.scroll();return;}
  if(a==='toggleRecovery'){this.recoveryOpen=!this.recoveryOpen;this.render();return;}
  if(a==='closeLobbyRoom'){if(this.active.some(x=>x.roomId===v&&x.owned)){this.closeRoomId=v;this.render();}return;}
  if(a==='cancelCloseRoom'){this.closeRoomId='';this.render();return;}
  if(a==='nickname'){this.gameName=this.savedGameName;this.screen='nickname';this.render();return;}
  if(a==='select'){this.kind=v;this.config=cfgDefaults(v);this.screen='setup';this.render();this.scroll();return;}
  if(a==='back'){this.goBack();return;}
  if(a==='resume'){if(this.active.some(x=>x.roomId===v)){this.closeRoomId='';this.connect(v);}return;}
  if(a==='guestOpen'){
   const seat=readSeat(v);
   if(!this.guestName.trim()&&!seat){this.error='Enter your name first.';this.render();return;}
   if(seat&&!this.guestName.trim())this.guestName=seat.name;
   rememberName(this.guestName.trim());
   if(this.active.some(x=>x.roomId===v)||seat){this.pendingGuest=true;this.connect(v);}return;
  }
  if(a==='tab'){
   this.sessionTab=v;this.page=0;
   if(v==='connectTV')this.startScreenWatch();else{this.screenStop?.();this.screenStop=null;}
   this.render();return;
  }
  if(a==='page'){this.page=Math.max(0,Number(v)||0);this.render();return;}
  if(a==='settingsPage'){this.settingsPage=v;this.page=0;this.render();return;}
  if(a==='detailMode'){this.detailMode=v;this.page=0;this.render();return;}
  if(a==='previewTV'){this.sessionTab=this.sessionTab==='tvPreview'?'play':'tvPreview';this.page=0;this.render();return;}
  if(a==='fullscreen'){
   try{if(document.fullscreenElement)await document.exitFullscreen();else if(this.root.requestFullscreen)await this.root.requestFullscreen();else this.say='The game already fills the available browser screen.';}catch{this.say='This browser does not allow immersive fullscreen.';}this.render();return;
  }
  if(a==='findTV'){
   if(!this.displayId){this.error='Open the scoreboard once to enable this room’s display, then try again.';this.render();return;}
   if(typeof PresentationRequest!=='function'){this.error='This browser does not support nearby display discovery. Open the TV setup page on your TV, then select it above.';this.render();return;}
   try{const u=new URL(this.baseURL('tv.html'));u.searchParams.set('display',this.displayId);const request=new PresentationRequest(u.href);await request.start();this.say='Display connected.';}catch(e){this.error='No compatible display connected. Use an online TV screen above or open the scoreboard.';}this.render();return;
  }
  if(a==='assignTV'){
   try{const id=this.displayId||await this.store.ensureDisplay(this.roomId,this.actor);this.displayId=id;await this.store.assignScreen(v,id);this.say='Scoreboard sent to the TV.';}catch(e){this.error=e.message;}this.render();return;
  }
  if(a==='category'){this.config.categories=this.config.categories.includes(v)?this.config.categories.filter(c=>c!==v):[...this.config.categories,v];this.render();return;}
  if(a==='allCats'||a==='noCats'){this.config.categories=a==='allCats'?Object.keys(wavePrompts):[];this.render();return;}
  if(a==='toggleSettings'){this.sessionTab='settings';this.settingsPage='general';this.page=0;this.config={...this.game.config,categories:[...this.game.config.categories],testPlayers:this.game.players.length};this.render();return;}
  if(a==='switch'){this.actor=this.testActors.find(x=>x.id===v)||this.actor;this.clearDraft();this.page=0;this.sessionTab='play';this.render();return;}
  if(a==='pick'){this.choice=v;this.render();return;}
  if(a==='openTV'||a==='copyTV'){
   if(!this.displayId&&this.guest){this.error='Ask the host to enable the TV display.';this.render();return;}
   let win=null;
   if(a==='openTV')win=window.open('about:blank','_blank');
   try{
    const id=this.displayId||await this.store.ensureDisplay(this.roomId,this.actor);this.displayId=id;
    const url=new URL(this.baseURL('tv.html'));url.search='';url.hash='';url.searchParams.set('display',id);
    if(a==='openTV'&&win){win.opener=null;win.location.href=url.href;this.say='TV display opened in a new tab.';this.render();}
    else try{await navigator.clipboard.writeText(url.href);this.say=a==='openTV'?'Pop-up blocked. TV link copied; open it in another tab.':'TV link copied. Open it on your TV or cast the TV tab.';this.render();}catch{this.copyURL=url.href;this.render();}
   }catch(e){win?.close();this.error=e.message;this.render();}
   return;
  }
  if(a==='share'||a==='copyStandby'||a==='copyRecovery'){
   const u=new URL(this.baseURL(a==='copyStandby'?'tv.html':'play.html'));if(a==='copyRecovery')u.searchParams.set('room',this.roomId);const url=u.href;
   try{await navigator.clipboard.writeText(url);this.say=a==='share'?'Permanent guest lobby link copied.':a==='copyRecovery'?'Room recovery link copied.':'TV setup link copied.';}catch{this.copyURL=url;}this.render();return;
  }
  if(['end','skip','remove','leave'].includes(a)&&!confirm(a==='end'?'Close this game for everyone?':a==='skip'?'Skip the current round?':a==='leave'?'Leave this game? If you are playing in this round, it will be skipped.':'Remove this player? If they are playing, the current round will be skipped.'))return;
  this.busy=true;this.render();
  try{
   if(a==='recoverRoom'){
    let id=this.recoveryCode.trim();if(!validRoom(id)){try{id=new URL(id).searchParams.get('room');}catch{}}
    if(!validRoom(id))throw Error('Paste a valid room recovery link or 32-character room code.');
    const recovered=await this.store.recoverRoom(id,this.homeActor);
    this.closedRooms.delete(id);this.active=[recovered,...this.active.filter(r=>r.roomId!==id)];this.recoveryCode='';this.recoveryOpen=false;this.say='Hosted game recovered.';this.activeStop?.refresh?.().catch(()=>{});
   }else if(a==='confirmCloseRoom'){
    if(this.closeRoomId!==v||!this.active.some(x=>x.roomId===v&&x.owned))throw Error('Only the host can close this room.');
    await deadline(this.store.closeRoom?this.store.closeRoom(v,this.homeActor):this.store.action(v,this.homeActor,{type:'end'}),18000,'Closing is taking longer than expected. Refresh rooms before retrying.');
    this.closedRooms.add(v);this.active=this.active.filter(r=>r.roomId!==v);this.closeRoomId='';this.say='Game closed for everyone.';
   }else if(a==='saveNickname'){await this.persistNickname();this.screen='library';this.scroll();}
   else if(a==='test'){
    this.test=true;this.screen='session';this.sessionTab='play';this.page=0;this.testActors=[];this.testCount=0;
    const n=Math.max(this.config.format==='team'?4:games[this.kind].min,Math.min(this.config.limit,this.config.testPlayers));
    const actor={id:'test-1',name:this.savedGameName||this.gameName.trim()||'You',guest:false};this.testActors.push(actor);this.actor=actor;let g=makeGame(this.kind,actor,this.config);this.testCount=1;
    for(let i=1;i<n;i++){const preferred=['You','Alex','Jordan','Sam','Casey','Taylor','Morgan','Riley','Jamie','Cameron','Avery','Drew'][i];const name=preferred.toLowerCase()===actor.name.toLowerCase()?preferred+' (test)':preferred;const fake={id:'test-'+(i+1),name,guest:false};this.testActors.push(fake);g=reduceGame(g,fake,{type:'join'});this.testCount++;}
    this.phaseKey='';this.receive(g);this.scroll();
   }else if(a==='addTest'){
    const n=++this.testCount,actor={id:'test-'+n,name:'Player '+n,guest:false};this.game=reduceGame(this.game,actor,{type:'join'});this.testActors.push(actor);this.render();
   }else if(a==='create'){
    const name=this.savedGameName||await this.persistNickname();const actor={...this.homeActor,name};this.actor=actor;const id=await deadline(this.store.create(actor,this.kind,this.config),20000,'Game creation is taking longer than expected. Return to the lobby and refresh before creating another game.');if(!this.disposed){this.connect(id);this.scroll();}
   }else if(a==='joinGuest'){
    const name=this.guestName.trim().slice(0,32);if(!name)throw Error('Enter your display name.');
    const id=this.roomId,actor={id:this.actor?.id||readSeat(id)?.id||newGuestId(),name,guest:true};
    // Persist BEFORE the transaction: even if the tab closes after commit but
    // before its response, the returning browser still knows the seat ID.
    this.actor=actor;storeSeat(id,actor,this.roomMeta?this.seatInfo(this.roomMeta,false):{joined:false});rememberName(name);
    await this.doAction({type:'join'},actor);
    if(!this.disposed&&this.roomId===id&&this.game&&player(this.game,actor.id)){storeSeat(id,actor,this.roomMeta?this.seatInfo(this.roomMeta):{joined:true});this.heartbeat();}
   }else if(a==='join'){const name=this.savedGameName||await this.persistNickname();const actor={...this.homeActor,name};await this.doAction({type:'join'},actor);this.actor=actor;}
   else if(a==='leave'){await this.doAction({type:'leave'});if(this.test){this.actor=this.testActors.find(x=>x.id===this.game.host);this.clearDraft();this.sessionTab='play';this.page=0;}else{if(this.guest)forgetSeat(this.roomId);this.goBack();this.say='You left the game.';}}
   else if(a==='end'){await this.doAction({type:'end'});if(!this.guest&&!this.test){this.closedRooms.add(this.roomId);this.active=this.active.filter(r=>r.roomId!==this.roomId);this.goBack();this.say='Game closed.';}}
   else if(a==='saveSettings'){await this.doAction({type:'settings',config:this.config});this.sessionTab='play';this.page=0;this.say='Settings saved.';}
   else if(a==='team'||a==='remove')await this.doAction({type:a,id:v});
   else{
    const value=a==='guess'?this.guess:a==='vote'?this.choice:a==='judgeEscape'?v:this.draft;
    await this.doAction({type:a,value});
   }
  }catch(e){this.error=e.message||'Something went wrong. Try again.';if(!this.test&&this.screen==='session')this.syncLive();}
  finally{this.busy=false;this.render();}
 }
 goBack(){
  this.listenerVersion++;this.stopSync();this.roomStop?.();this.roomStop=null;this.screenStop?.();this.screenStop=null;this.game=null;this.displayId=null;this.actor=this.guest?null:this.homeActor;if(!this.guest&&!this.localOnly&&this.savedGameName)this.gameName=this.savedGameName;this.test=false;this.pendingGuest=false;this.screen=this.guest?'guest-lobby':'library';this.closeRoomId='';if(this.guest)this.validateSavedSeats();this.sessionTab='play';this.page=0;this.clearDraft();if(document.fullscreenElement===this.root)document.exitFullscreen?.().catch(()=>{});this.render();this.scroll();
 }
 scroll(){if(this.screen!=='session')this.root.scrollIntoView({block:'start',behavior:'smooth'});}
}

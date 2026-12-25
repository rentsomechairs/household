import {projectTV,renderTV} from './tv-view.js?v=party3';
import {games,wavePrompts} from './game-content.js?v=party3';
import {makeGame,reduceGame,ready,guessers,pointFor} from './game-engine.js?v=party3';
import {newGuestId} from './game-store.js?v=party3';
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
export class PartyUI{
 constructor(root,{store=null,actor=null,guest=false,localOnly=false,roomId=null}={}){
  this.root=root;this.store=store;this.actor=actor;this.homeActor=actor;this.guest=guest;this.localOnly=localOnly;this.roomId=roomId;this.screen=guest?'session':'library';this.active=[];this.game=null;this.displayId=null;this.showTV=false;this.gameName=actor?.name||'You';this.kind='wavelength';this.config=cfgDefaults(this.kind);this.test=false;this.testActors=[];this.settingsOpen=false;this.busy=false;this.error='';this.draft='';this.guess=50;this.choice='';this.disposed=false;this.roomStop=null;this.activeStop=null;this.testCount=0;this.say='';this.guestName=actor?.name||'';this.listenerVersion=0;this.phaseKey='';
  this.root.addEventListener('click',this.onClick=e=>{const el=e.target.closest('[data-act]');if(el&&this.root.contains(el)&&!el.disabled)this.act(el.dataset.act,el.dataset.value);});
  this.root.addEventListener('input',this.onInput=e=>{if(e.target.id==='gpDraft')this.draft=e.target.value;if(e.target.id==='gpGuestName')this.guestName=e.target.value;if(e.target.id==='gpGameName')this.gameName=e.target.value;if(e.target.id==='gpSlider'){this.guess=Number(e.target.value);const v=this.root.querySelector('#gpGuessValue');if(v)v.textContent=this.guess;}});
  this.root.addEventListener('change',this.onChange=e=>{const k=e.target.dataset.config;if(!k)return;this.config[k]=['limit','roundLimit','testPlayers'].includes(k)?Number(e.target.value):k==='guestOpen'?e.target.checked:e.target.value;if(k==='format'&&this.config.format==='team'){this.config.limit=Math.max(4,this.config.limit);this.config.testPlayers=Math.max(4,this.config.testPlayers);}if(k==='limit')this.config.testPlayers=Math.min(this.config.testPlayers,this.config.limit);this.render();});
  if(this.guest){this.connect(roomId);}else if(this.store){try{this.activeStop=this.store.watchActive(p=>{if(this.disposed)return;this.active=p||[];if(this.screen==='library'||this.screen==='setup')this.render();},e=>{this.error='Live games unavailable: '+e.message;this.render();});}catch(e){this.error=e.message;}}
  this.render();
 }
 dispose(){this.disposed=true;this.listenerVersion++;this.roomStop?.();this.activeStop?.();this.root.removeEventListener('click',this.onClick);this.root.removeEventListener('input',this.onInput);this.root.removeEventListener('change',this.onChange);}
 clearDraft(){this.draft='';this.guess=50;this.choice='';}
 receive(g){
  const key=g?g.round+':'+g.phase:'';
  if(this.phaseKey!==key){this.clearDraft();this.phaseKey=key;}
  this.game=g;
  if(g)this.kind=g.kind;
  this.render();
 }
 connect(id){this.roomStop?.();this.roomStop=null;const version=++this.listenerVersion;this.roomId=id;this.game=null;this.displayId=null;this.showTV=false;this.screen='session';this.test=false;this.error='';this.settingsOpen=false;this.phaseKey='';try{this.roomStop=this.store.watch(id,room=>{if(this.disposed||version!==this.listenerVersion)return;if(!room){this.error='This invitation no longer exists.';this.receive(null);return;}this.displayId=room.displayId||null;this.receive(room.state);},e=>{if(this.disposed||version!==this.listenerVersion)return;this.error='Could not open this game. Check the link, connection, and whether the host published the updated rules. ('+e.code+')';this.render();});}catch(e){this.error=e.message;}this.render();}
 library(){const active=this.active.filter(a=>a.expiresAt>Date.now());return `<div class="gp-hero"><div class="gp-hero-copy"><h2>Game night</h2><p>Pick a game, invite your people, and play together.</p></div><div class="gp-hero-art" aria-hidden="true"><span>✦</span><span>↔</span><span>◉</span></div></div>
 ${active.length?`<div class="gp-library-head"><h3>Active rooms</h3><span>Join or resume a game</span></div><div class="gp-room-list">${active.map(a=>`<div class="gp-active"><div><span class="gp-live-dot"></span> Active room <strong>${esc(games[a.kind]?.title||'Party game')}</strong><small>Hosted by ${esc(a.host)}</small></div>${button('resume','Open room','secondary',a.roomId)}</div>`).join('')}</div>`:''}
 <div class="gp-library-head"><h3>All games</h3></div>
 <div class="gp-library">${Object.entries(games).map(([k,v])=>`<button type="button" class="gp-game-tile ${v.theme}" data-act="select" data-value="${k}"><div class="gp-game-art"><b>${v.icon}</b><span class="gp-art-ring"></span><span class="gp-art-dot"></span></div><div class="gp-game-copy"><small>${v.tag} · ${v.min}–12 players</small><strong>${v.title}</strong><p>${v.description}</p><span class="gp-open">Play game <span>↗</span></span></div></button>`).join('')}</div>
 <div class="gp-info"><strong>Try before game night</strong><p>Choose any game, then select Test mode. You can control every simulated player from this device.</p></div>`;}
 configFields(live=false){
  const c=this.config,kind=this.kind,min=games[kind].min;
  return `<div class="gp-config-grid">
   ${field('Player limit',select('limit',numericOpts(c.format==='team'?4:min,12),c.limit))}
   ${field('Game length',select('roundLimit',[[0,'Casual · open ended'],...numericOpts(2,30).map(([n])=>[n,'Tournament · '+n+' rounds'])],c.roundLimit))}
   ${kind==='wavelength'?field('Clue style',select('mode',[['person','In person · verbal'],['online','Text · type clues']],c.mode))+field('Format',select('format',[['casual','Everyone guesses'],['team','Blue vs Coral teams']],c.format)):''}
  </div>
  ${kind==='wavelength'?`<div class="gp-cat-head"><div><h4>Prompt categories</h4><small>${c.categories.length} selected · ${c.categories.length*50} prompts</small></div><div>${button('allCats','All','slim')}${button('noCats','None','slim')}</div></div><div class="gp-cats">${Object.keys(wavePrompts).map((name,i)=>`<button type="button" data-act="category" data-value="${esc(name)}" class="${c.categories.includes(name)?'on':''}" aria-pressed="${c.categories.includes(name)}"><span>${['☀','♨','♧','❋','▷','♡','⌂','✈','▤','⌘','⚡','♫','◇','☁','☆','✦','$','◎','↔','❖'][i]}</span><strong>${esc(name)}</strong><small>50 prompts</small></button>`).join('')}</div>`:''}
  ${!this.test&&!this.localOnly?'<label class="gp-check"><input type="checkbox" data-config="guestOpen" '+(c.guestOpen?'checked':'')+'> Allow new guests with the invite link</label>':''}`;}
 setup(){const m=games[this.kind],min=this.config.format==='team'?4:m.min;return `<div class="gp-setup ${m.theme}"><div class="gp-setup-top">${button('back','← All games','ghost')}<span class="gp-pill">${m.min}–12 players</span></div><div class="gp-setup-title"><span class="gp-emblem">${m.icon}</span><div><h2>${m.title}</h2><p>${m.how}</p></div></div><div class="gp-panel"><h3>Game settings</h3>${field('Your game name',`<input id="gpGameName" maxlength="32" autocomplete="nickname" value="${esc(this.gameName)}" placeholder="Name shown in this game">`)}${this.configFields()}<div class="gp-launch-actions">${!this.localOnly?button('create','Create new room','primary'):''}</div></div><div class="gp-panel gp-test-panel"><div><h3>Test mode</h3><p>No other players or Firebase needed. Switch between simulated players to check every role.</p></div><div class="gp-test-start">${field('Simulated players',select('testPlayers',numericOpts(min,Math.max(min,this.config.limit)),Math.max(min,this.config.testPlayers)))}${button('test','Launch test','secondary')}</div></div></div>`;}
 session(){
  const g=this.game,a=this.actor;
  if(!g)return `<div class="gp-panel">${!this.guest?button('back','← Games','ghost'):''}<h2>${this.error?'Room unavailable':'Connecting to game…'}</h2><p>${this.error?'Ask your host for a new invitation.':'Waiting for room data.'}</p></div>`;
  const meta=games[g.kind],p=player(g,a?.id),host=a?.id===g.host,member=!!p,active=g.roundPlayers.includes(a?.id);
  let h=`<div class="gp-session ${meta.theme}"><div class="gp-session-head"><div>${!this.guest?button('back','← Games','ghost'):''}<span class="gp-session-name"><span>${meta.icon}</span> ${meta.title}</span></div><div class="gp-badges">${stageBadge(g)}${member&&!host&&g.phase!=='ended'?button('leave','Leave game','danger'):''}</div></div>`;
  if(this.test)h+=`<div class="gp-simulator"><div><strong>Test mode</strong><small>Local simulation · nothing is sent to Firebase</small></div><div class="gp-switchers">${g.players.map(x=>button('switch',esc(x.name)+(x.id===g.host?' · Host':''),x.id===a?.id?'selected':'ghost',x.id)).join('')}${button('addTest','+ Player','ghost','',g.players.length>=g.config.limit)}${button('previewTV',this.showTV?'Hide TV preview':'Preview TV','secondary')}</div></div>`;
  if(this.test&&this.showTV)h+=`<div class="gp-tv-preview-area">${renderTV(projectTV(g),{preview:true,animate:g.phase==='result'||g.phase==='complete'})}</div>`;
  if(g.phase==='ended')return h+`<div class="gp-panel gp-center"><h2>Game ended</h2><p>The host closed this room.</p>${!this.guest?button('back','Return to games'):''}</div></div>`;
  if(!member){
   if(this.guest){
    h+=`<div class="gp-panel gp-center"><div class="gp-emblem">${meta.icon}</div><h2>Join ${meta.title}</h2><p>${g.players.length} of ${g.config.limit} players · ${g.phase==='lobby'?'Waiting to start':'Game in progress'}</p>${g.config.guestOpen?field('Your display name',`<input id="gpGuestName" autocomplete="nickname" maxlength="32" value="${esc(this.guestName)}" placeholder="Enter your name">`)+button('joinGuest','Join game','primary','',g.players.length>=g.config.limit):'<p>Guest joining is currently closed.</p>'}</div>`;
   }else h+=`<div class="gp-panel"><h2>Join ${meta.title}</h2><p>${g.players.length}/${g.config.limit} players · ${g.phase==='lobby'?'Waiting room':'Join the next round'}</p>${field('Your game name',`<input id="gpGameName" maxlength="32" autocomplete="nickname" value="${esc(this.gameName)}" placeholder="Name shown in this game">`)}${button('join','Join game','primary','',g.players.length>=g.config.limit)}</div>`;
   return h+'</div>';
  }
  if(this.test===false&&!this.guest&&(host||g.config.guestOpen)&&g.config.guestOpen&&g.phase!=='complete')h+=`<div class="gp-invite"><div><strong>Invite friends & family</strong><small>They enter a name. No account or app needed.</small></div>${button('share','Copy invite link','secondary')}</div>`;
  if(!this.test)h+=`<div class="gp-tv-invite"><div><strong>TV scoreboard</strong><small>Live results on the big screen · no login needed</small></div><div class="gp-tv-buttons">${button('openTV','Open TV','secondary')}${button('copyTV','Copy TV link','ghost')}</div></div>`;
  h+=this.roster(g,p);
  h+=`<div class="gp-stage">${this.stage(g,p,host,active)}</div>`;
  if(host&&!['ended','complete'].includes(g.phase)){
   h+=`<div class="gp-manage">${button('toggleSettings',this.settingsOpen?'Close settings':'Game settings','ghost')}${!['lobby','result'].includes(g.phase)?button('skip','Skip round','ghost'):''}${button('end','End game','danger')}</div>`;
   if(this.settingsOpen)h+=`<div class="gp-panel gp-settings-open"><h3>Room settings</h3>${this.configFields(true)}${button('saveSettings','Save settings','primary')}</div>`;
  }else if(host&&g.phase==='complete')h+=`<div class="gp-manage">${button('end','Close room','danger')}</div>`;
  return h+'</div>';
 }
 roster(g,p){
  const team=g.kind==='wavelength'&&g.config.format==='team',host=p.id===g.host;
  return `<div class="gp-roster-panel"><div class="gp-roster-head"><strong>${g.players.length}/${g.config.limit} players</strong><span>${g.phase==='lobby'?'Waiting room':team?'Team scores':'Leaderboard'}</span></div>
  ${team?`<div class="gp-team-scores"><div class="blue">Blue <b>${formatScore(g.teamScores[0])}</b></div><div class="coral">Coral <b>${formatScore(g.teamScores[1])}</b></div></div>`:g.kind==='wavelength'?'<div class="gp-total">Combined score <strong>'+g.teamPoints+'</strong></div>':''}
  <div class="gp-roster">${[...g.players].sort((a,b)=>g.phase==='lobby'?0:b.score-a.score).map(x=>`<div class="gp-person ${x.id===p.id?'you':''}"><span class="gp-avatar ${team?(x.team?'coral':'blue'):''}">${esc(initials(x.name))}</span><div><strong>${esc(x.name)}${x.id===p.id?' (you)':''}</strong><small>${[x.id===g.host?'Host':null,x.guest?'Guest':null,g.giver===x.id&&g.phase!=='lobby'?'Clue giver':null,team?(x.team?'Coral':'Blue'):null,!g.roundPlayers.includes(x.id)&&g.phase!=='lobby'&&!['result','complete'].includes(g.phase)?'Next round':null].filter(Boolean).join(' · ')||'Player'}</small></div><b>${formatScore(x.score)}</b>${host&&g.phase==='lobby'&&team?button('team','⇄','slim',x.id):''}${host&&x.id!==g.host&&['lobby','result'].includes(g.phase)?button('remove','×','slim',x.id):''}</div>`).join('')}</div></div>`;
 }
 stage(g,p,host,active){
  const me=p.id,meta=games[g.kind];
  if(g.phase==='lobby')return `<div class="gp-center"><div class="gp-emblem">${meta.icon}</div><h2>${g.players.length<2?'Waiting for second player':'Ready to play?'}</h2><p>${g.config.format==='team'?'At least two players per team. Use ⇄ to change teams.':`Minimum ${meta.min} players. Invite up to ${g.config.limit}.`}</p>${host?button('start','Start game','primary','',!ready(g)):'<p>Your host will start the game.</p>'}</div>`;
  if(g.phase==='complete'){
   const top=Math.max(...g.players.map(x=>x.score));const winners=g.players.filter(x=>x.score===top).map(x=>x.name).join(' & ');const team=g.config.format==='team';
   return `<div class="gp-center gp-finale"><span class="gp-emblem">✦</span><h2>That’s a wrap!</h2><p>${team?'Winning team':'Top scorer'} </p><div class="gp-winner">${esc(team?(g.teamScores[0]===g.teamScores[1]?'Tie game':g.teamScores[0]>g.teamScores[1]?'Blue team':'Coral team'):winners)}</div><p>${g.round} rounds played</p>${host?button('end','Finish game'):''}</div>`;
  }
  if(g.phase==='result')return this.reveal(g,host);
  if(!active)return `<div class="gp-center"><h2>${g.config.format==='team'?'Watch the '+(g.turnTeam?'Coral':'Blue')+' team':'You’re in!'}</h2><p>${g.config.format==='team'?'Your team will have its turn soon.':'You’ll play in the next round.'}</p>${g.kind==='wavelength'?this.spectrum(g,false,false):''}</div>`;
  if(g.kind==='wavelength'){
   const giver=g.giver===me;
   if(g.phase==='clue')return `<h2>${giver?'Give a clue':'Waiting for the clue'}</h2><p>${giver?'Only you can see the target. Write a clue that fits it.':esc(player(g,g.giver)?.name)+' is writing a clue.'}</p>${this.spectrum(g,giver,false)}${giver?this.answerBox('Type your clue','clue','Lock clue'):''}`;
   if(giver)return `<h2>${g.config.mode==='person'?'Give your clue aloud':'Clue locked'}</h2><p>${g.config.mode==='person'?'Say a word or phrase that matches the hidden target. No need to type.':esc(g.clue)}</p>${this.spectrum(g,true,false)}${this.progress(count(g.entries),guessers(g).length,'guesses locked')}`;
   if(has(g.entries,me))return `<h2>Guess locked!</h2>${this.spectrum(g,false,false,g.entries[me])}<p>Your guess: ${g.entries[me]}</p>${this.progress(count(g.entries),guessers(g).length,'guesses locked')}`;
   return `<h2>${g.config.mode==='person'?'Listen to the clue':'Where does this clue fit?'}</h2>${g.clue?'<div class="gp-clue">'+esc(g.clue)+'</div>':''}<p>Drag directly on the number line.</p>${this.spectrum(g,false,true)}<div class="gp-value"><span>Your guess</span><strong id="gpGuessValue">${this.guess}</strong></div>${button('guess','Lock guess','primary')}${this.progress(count(g.entries),guessers(g).length,'guesses locked')}`;
  }
  if(g.kind==='impostor'&&g.phase==='escape')return `<h2>${g.odd===me?'You were caught!':'The outsider was caught'}</h2><p>${g.odd===me?'One chance to work out the secret word and earn two points.':esc(player(g,g.odd)?.name)+' has one chance to escape.'}</p>${g.odd===me?this.answerBox('Guess the secret word','escape','Submit final guess'):''}`;
  let h=`<div class="gp-prompt"><small>${g.kind==='impostor'?'CATEGORY':g.kind==='bluff'?'THE QUESTION':'MAKE IT FUNNY'}</small><h2>${esc(g.prompt.text)}</h2></div>`;
  if(g.kind==='impostor')h+=g.odd===me?`<div class="gp-role danger"><strong>You’re the outsider</strong><p>Everyone else knows the word. Blend in with a clue.</p></div>`:`<div class="gp-role"><strong>Your secret word: ${esc(g.answer)}</strong><p>Give a clue that helps insiders without giving the word away.</p></div>`;
  if(g.phase==='write')return h+`<h3>${g.kind==='bluff'?'Invent a believable lie':g.kind==='comedy'?'Write your punchline':'Give a short clue'}</h3>${has(g.entries,me)?`<div class="gp-locked">✓ Answer locked <strong>${esc(g.entries[me])}</strong></div>`:this.answerBox(g.kind==='impostor'?'Your clue':'Your answer','write','Lock in')}${this.progress(count(g.entries),g.roundPlayers.length,'answers locked')}`;
  if(g.phase==='vote'){
   if(g.kind==='impostor')h+=`<div class="gp-clue-grid">${g.roundPlayers.map(id=>`<div><strong>${esc(player(g,id)?.name)}</strong><p>${esc(g.entries[id])}</p></div>`).join('')}</div>`;
   h+=`<h3>${g.kind==='bluff'?'Which answer is true?':g.kind==='comedy'?'Which answer is funniest?':'Who is the outsider?'}</h3>`;
   h+=has(g.votes,me)?'<div class="gp-locked">✓ Vote locked. Waiting for others.</div>':`<div class="gp-options">${g.options.filter(o=>o.owner!==me).map(o=>`<button type="button" class="${this.choice===o.id?'picked':''}" data-act="pick" data-value="${esc(o.id)}">${esc(o.text)}</button>`).join('')}</div>${button('vote','Lock vote','primary','',!this.choice)}`;
   return h+this.progress(count(g.votes),g.roundPlayers.length,'votes locked');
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
 reveal(g,host){
  const byScore=[...g.results].sort((a,b)=>b.points-a.points);
  let h=`<div class="gp-reveal-head"><span class="gp-overline">THE REVEAL</span><h2>${g.results.length?'Here’s how you did':'Round skipped'}</h2></div>`;
  if(g.kind==='wavelength')h+=`${g.clue?'<div class="gp-clue">'+esc(g.clue)+'</div>':''}${this.spectrum(g,true,false)}<div class="gp-result-list">${byScore.map(r=>`<div><span><strong>${esc(r.name||player(g,r.id)?.name)}</strong><small>Guess ${r.guess} · ${Math.abs(r.guess-g.target)} away</small></span><b>+${r.points} pts</b></div>`).join('')}</div>`;
  if(g.kind==='bluff')h+=`<div class="gp-truth"><small>THE REAL ANSWER</small><h2>${esc(g.answer)}</h2><p>${esc(g.explanation)}</p></div>`;
  if(g.kind==='impostor')h+=`<div class="gp-truth"><small>${g.found?(g.escaped?'CAUGHT, BUT ESCAPED':'OUTSIDER CAUGHT'):'OUTSIDER GOT AWAY'}</small><h2>${esc(player(g,g.odd)?.name)}</h2><p>Secret word: ${esc(g.answer)}${g.finalGuess?' · Final guess: '+esc(g.finalGuess):''}</p></div>`;
  if(g.kind==='bluff'&&g.options.length)h+=`<div class="gp-panel gp-answer-reveal"><h3>Who wrote what?</h3>${g.options.map(o=>`<div class="gp-answer-row"><div><strong>${esc(o.text)}</strong><small>${o.truth?'Real answer':'Written by '+esc(player(g,o.owner)?.name)}</small></div><b>${Object.values(g.votes).filter(v=>v===o.id).length} votes</b></div>`).join('')}</div>`;
  if(g.kind!=='wavelength')h+=`<div class="gp-result-list">${byScore.map(r=>`<div><span><strong>${esc(r.name||player(g,r.id)?.name)}${g.kind==='impostor'&&r.id===g.odd?' · Outsider':''}</strong><small>${esc(g.entries[r.id]||'')} · ${r.votes||0} vote${r.votes===1?'':'s'}</small></span><b>+${r.points} pts</b></div>`).join('')}</div>`;
  return h+(host?button('next',g.config.roundLimit&&g.round>=g.config.roundLimit?'Show final scores':'Next round'):'<p class="gp-wait">Waiting for the host to continue.</p>');
 }
 render(){
  if(this.disposed)return;
  const focused=document.activeElement,focusId=focused?.id,selection=focused?.selectionStart;
  this.root.classList.add('gp-root');
  let h=this.screen==='library'?this.library():this.screen==='setup'?this.setup():this.session();
  this.root.innerHTML=h+`<div class="gp-feedback" role="status">${this.busy?'Saving…':esc(this.error||this.say)}</div>`;
  if(focusId&&['gpDraft','gpGuestName','gpGameName'].includes(focusId)){const input=this.root.querySelector('#'+focusId);if(input){input.focus({preventScroll:true});try{input.setSelectionRange(selection,selection);}catch{}}}
 }
 async doAction(action,actor=this.actor){
  if(this.test){this.receive(reduceGame(this.game,actor,{round:this.game.round,...action}));return;}
  await this.store.action(this.roomId,actor,{round:this.game.round,...action});
 }
 async act(a,v){
  if(this.busy||this.disposed)return;
  this.error='';this.say='';
  if(a==='select'){this.kind=v;this.config=cfgDefaults(v);this.screen='setup';this.render();this.scroll();return;}
  if(a==='back'){
   this.listenerVersion++;this.roomStop?.();this.roomStop=null;this.game=null;this.displayId=null;this.showTV=false;this.actor=this.homeActor;this.test=false;this.screen='library';this.settingsOpen=false;this.clearDraft();this.render();this.scroll();return;
  }
  if(a==='resume'){if(this.active.some(x=>x.roomId===v))this.connect(v);return;}
  if(a==='previewTV'){this.showTV=!this.showTV;this.render();return;}
  if(a==='category'){this.config.categories=this.config.categories.includes(v)?this.config.categories.filter(c=>c!==v):[...this.config.categories,v];this.render();return;}
  if(a==='allCats'||a==='noCats'){this.config.categories=a==='allCats'?Object.keys(wavePrompts):[];this.render();return;}
  if(a==='toggleSettings'){this.settingsOpen=!this.settingsOpen;this.config={...this.game.config,categories:[...this.game.config.categories],testPlayers:this.game.players.length};this.render();return;}
  if(a==='switch'){this.actor=this.testActors.find(x=>x.id===v)||this.actor;this.clearDraft();this.render();return;}
  if(a==='pick'){this.choice=v;this.render();return;}
  if(a==='openTV'||a==='copyTV'){
   if(!this.displayId&&this.guest){this.error='Ask the host to enable the TV display.';this.render();return;}
   let win=null;
   if(a==='openTV')win=window.open('about:blank','_blank');
   try{
    const id=this.displayId||await this.store.ensureDisplay(this.roomId,this.actor);this.displayId=id;
    const url=new URL('tv.html',location.href);url.search='';url.hash='';url.searchParams.set('display',id);
    if(a==='openTV'&&win){win.opener=null;win.location.href=url.href;this.say='TV display opened in a new tab.';this.render();}
    else try{await navigator.clipboard.writeText(url.href);this.say=a==='openTV'?'Pop-up blocked. TV link copied; open it in another tab.':'TV link copied. Open it on your TV or cast the TV tab.';this.render();}catch{this.render();this.root.querySelector('.gp-feedback').innerHTML=`<label>Copy TV link<input readonly value="${esc(url.href)}" onclick="this.select()"></label>`;}
   }catch(e){win?.close();this.error=e.message;this.render();}
   return;
  }
  if(a==='share'){
   const url=new URL('play.html',location.href);url.search='';url.hash='';url.searchParams.set('room',this.roomId);
   try{await navigator.clipboard.writeText(url.href);this.say='Invite copied. Send it to your guests.';this.render();}catch{this.root.querySelector('.gp-feedback').innerHTML=`<label>Copy this link<input readonly value="${esc(url.href)}" onclick="this.select()"></label>`;}
   return;
  }
  if(['end','skip','remove','leave'].includes(a)&&!confirm(a==='end'?'Close this game for everyone?':a==='skip'?'Skip the current round?':a==='leave'?'Leave this game? If you are playing in this round, it will be skipped.':'Remove this player between rounds?'))return;
  this.busy=true;this.render();
  try{
   if(a==='test'){
    this.test=true;this.screen='session';this.testActors=[];this.testCount=0;
    const n=Math.max(this.config.format==='team'?4:games[this.kind].min,Math.min(this.config.limit,this.config.testPlayers));
    const actor={id:'test-1',name:this.gameName.trim()||'You',guest:false};this.testActors.push(actor);this.actor=actor;let g=makeGame(this.kind,actor,this.config);this.testCount=1;
    for(let i=1;i<n;i++){const preferred=['You','Alex','Jordan','Sam','Casey','Taylor','Morgan','Riley','Jamie','Cameron','Avery','Drew'][i];const name=preferred.toLowerCase()===actor.name.toLowerCase()?preferred+' (test)':preferred;const fake={id:'test-'+(i+1),name,guest:false};this.testActors.push(fake);g=reduceGame(g,fake,{type:'join'});this.testCount++;}
    this.phaseKey='';this.receive(g);this.scroll();
   }else if(a==='addTest'){
    const n=++this.testCount,actor={id:'test-'+n,name:'Player '+n,guest:false};this.game=reduceGame(this.game,actor,{type:'join'});this.testActors.push(actor);this.render();
   }else if(a==='create'){
    const name=this.gameName.trim();if(!name)throw Error('Enter your game name.');const actor={...this.homeActor,name};this.actor=actor;const id=await this.store.create(actor,this.kind,this.config);if(!this.disposed){this.connect(id);this.scroll();}
   }else if(a==='joinGuest'){
    const name=this.guestName.trim();if(!name)throw Error('Enter your display name.');
    const actor={id:this.actor?.id||newGuestId(),name,guest:true};await this.doAction({type:'join'},actor);this.actor=actor;try{sessionStorage.setItem('hh-party-'+this.roomId,JSON.stringify(actor));}catch{}this.render();
   }else if(a==='join'){const name=this.gameName.trim();if(!name)throw Error('Enter your game name.');const actor={...this.homeActor,name};await this.doAction({type:'join'},actor);this.actor=actor;}
   else if(a==='leave'){await this.doAction({type:'leave'});if(!this.guest&&!this.test){this.listenerVersion++;this.roomStop?.();this.roomStop=null;this.game=null;this.actor=this.homeActor;this.screen='library';this.say='You left the game.';}else if(this.test){this.actor=this.testActors.find(x=>x.id===this.game.host);this.clearDraft();}else{this.say='You left the game. You can join again at any time.';}}
   else if(a==='end'){await this.doAction({type:'end'});if(!this.guest&&!this.test){this.listenerVersion++;this.roomStop?.();this.roomStop=null;this.game=null;this.actor=this.homeActor;this.screen='library';this.say='Game closed.';}}
   else if(a==='saveSettings'){await this.doAction({type:'settings',config:this.config});this.settingsOpen=false;this.say='Settings saved.';}
   else if(a==='team'||a==='remove')await this.doAction({type:a,id:v});
   else{
    const value=a==='guess'?this.guess:a==='vote'?this.choice:this.draft;
    await this.doAction({type:a,value});
   }
  }catch(e){this.error=e.message||'Something went wrong. Try again.';}
  finally{this.busy=false;this.render();}
 }
 scroll(){this.root.scrollIntoView({block:'start',behavior:'smooth'});}
}

import {games,wavePrompts,trivia,jokes,words,wordHints} from './game-content.js?v=party6';
export const clone=o=>JSON.parse(JSON.stringify(o));
const fail=m=>{throw new Error(m)};
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const random=n=>Math.floor(Math.random()*n);
const pick=a=>a[random(a.length)];
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=random(i+1);[a[i],a[j]]=[a[j],a[i]];}return a};
const integer=(v,min,max,def)=>Number.isInteger(Number(v))?Math.max(min,Math.min(max,Number(v))):def;
export const pointFor=d=>d<=5?4:d<=10?3:d<=15?2:d<=20?1:0;
const normalize=s=>String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 ]/g,'').trim().replace(/\s+/g,' ');
const namestr=s=>String(s||'').trim().slice(0,32);
const entry=s=>{const v=String(s||'').trim();if(!v||v.length>200)fail('Enter an answer (1–200 characters).');return v};
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id)&&!['__proto__','constructor','prototype'].includes(id);
export function settings(kind,d={}){
 const min=games[kind].min;
 return {limit:integer(d.limit,min,12,kind==='wavelength'?2:8),roundLimit:integer(d.roundLimit,0,30,0),mode:d.mode==='online'?'online':'person',format:kind==='wavelength'&&d.format==='team'?'team':'casual',categories:kind==='wavelength'?(Array.isArray(d.categories)?[...new Set(d.categories.filter(c=>has(wavePrompts,c)))]:Object.keys(wavePrompts)):[],guestOpen:d.guestOpen!==false};
}
export function makeGame(kind,actor,d={}){
 if(!has(games,kind)||!validId(actor.id)||!namestr(actor.name))fail('Choose a game and player name.');
 const config=settings(kind,d);if(kind==='wavelength'&&!config.categories.length)fail('Choose at least one category.');
 if(config.format==='team'&&config.limit<4)config.limit=4;
 return {version:2,revision:0,kind,host:actor.id,players:[{id:actor.id,name:namestr(actor.name),team:0,score:0,guest:!!actor.guest}],config,phase:'lobby',round:0,roundPlayers:[],giver:'',turnTeam:0,teamScores:[0,0],teamPoints:0,entries:{},votes:{},results:[],options:[],used:[],prompt:null,target:null,clue:'',odd:'',answer:'',explanation:'',winner:'',history:[]};
}
const player=(g,id)=>g.players.find(p=>p.id===id);
export const participants=g=>g.roundPlayers.map(id=>player(g,id)).filter(Boolean);
export const guessers=g=>g.roundPlayers.filter(id=>id!==g.giver);
export const waitingCount=g=>{
 const ids=g.kind==='wavelength'?guessers(g):g.roundPlayers;
 return ids.filter(id=>!has(g.phase==='vote'?g.votes:g.entries,id)).length;
};
function nextPrompt(g,pool){
 let available=pool.filter(p=>!g.used.includes(p.key));
 if(!available.length){g.used=[];available=pool;}
 if(available.length>1&&g.prompt)available=available.filter(p=>p.key!==g.prompt.key);
 const chosen=pick(available);g.used.push(chosen.key);if(g.used.length>1000)g.used.shift();return chosen;
}
// A reroll replaces both the public prompt and secret target, without consuming a round.
function newWavePrompt(g){
 const pool=g.config.categories.flatMap(c=>wavePrompts[c].map((p,i)=>({...p,key:c+':'+i,category:c})));
 const previous=g.target;
 g.prompt=nextPrompt(g,pool);g.target=random(101);
 if(g.target===previous)g.target=(g.target+1)%101;
 g.entries={};g.clue='';g.phase=g.config.mode==='person'?'guess':'clue';
}
export const spokenOdd=g=>g.kind==='impostor'&&g.oddClueMode==='person';
export const oddHint=g=>wordHints[g.answer]||'Think of something familiar in this category.';
export const oddJudge=g=>g.roundPlayers.includes(g.host)&&g.host!==g.odd?g.host:g.roundPlayers.find(id=>id!==g.odd);
export const canReroll=(g,id)=>g.kind==='wavelength'&&['clue','guess'].includes(g.phase)&&(id===g.giver||id===g.host)&&!Object.keys(g.entries).length;
function ready(g){if(g.players.length<games[g.kind].min)return false;if(g.config.format==='team')return [0,1].every(t=>g.players.filter(p=>p.team===t).length>=2);return true;}
export {ready};
function begin(g){
 if(!ready(g))fail(g.config.format==='team'?'Each team needs at least two players.':`At least ${games[g.kind].min} players are required.`);
 g.round++;g.entries={};g.votes={};g.results=[];g.options=[];g.target=null;g.clue='';g.answer='';g.explanation='';g.odd='';g.winner='';g.finalGuess='';g.found=false;g.escaped=false;
 g.roundPlayers=g.players.map(p=>p.id);
 if(g.kind==='wavelength'){
  const old=g.giver;
  if(g.config.format==='team'){
   g.turnTeam=(g.round-1)%2;
   const eligible=g.players.filter(p=>p.team===g.turnTeam);
   g.giver=eligible[Math.floor((g.round-1)/2)%eligible.length].id;
   g.roundPlayers=eligible.map(p=>p.id);
  }else g.giver=g.round===1?pick(g.players).id:g.players[(g.players.findIndex(p=>p.id===old)+1)%g.players.length].id;
  newWavePrompt(g);
 }else if(g.kind==='bluff'){
  const p=nextPrompt(g,trivia.map((p,i)=>({key:'t'+i,text:p[0],answer:p[1],explanation:p[2]})));g.prompt={key:p.key,text:p.text};g.answer=p.answer;g.explanation=p.explanation;g.phase='write';
 }else if(g.kind==='comedy'){
  g.prompt=nextPrompt(g,jokes.map((text,i)=>({key:'j'+i,text})));g.phase='write';
 }else{
  const p=nextPrompt(g,Object.entries(words).flatMap(([category,list])=>list.map((answer,i)=>({key:category+i,text:category,answer}))));
  g.prompt={key:p.key,text:p.text};g.answer=p.answer;g.oddClueMode=g.config.mode;g.roundPlayers=shuffle(g.roundPlayers);g.odd=pick(g.roundPlayers);g.phase='write';
 }
}
function award(g,id,points){const p=player(g,id);if(p)p.score+=points;}
function finish(g){
 g.phase='result';
 g.results=g.results.map(r=>({...r,name:player(g,r.id)?.name||'Player'}));
 g.history.push({round:g.round,prompt:g.kind==='wavelength'?g.prompt.context:g.prompt.text,results:g.results.map(r=>({name:player(g,r.id)?.name||'Player',points:r.points}))});
 if(g.history.length>30)g.history.shift();
}
function finishWave(g){
 const ids=guessers(g);g.results=ids.map(id=>({id,guess:g.entries[id],points:pointFor(Math.abs(g.entries[id]-g.target))}));
 for(const r of g.results)award(g,r.id,r.points);
 const sum=g.results.reduce((n,r)=>n+r.points,0);g.teamPoints+=sum;
 if(g.config.format==='team')g.teamScores[g.turnTeam]+=Math.round(100*sum/Math.max(1,ids.length))/100;
 finish(g);
}
function revealOdd(g){
 const counts=Object.fromEntries(g.roundPlayers.map(id=>[id,Object.values(g.votes).filter(v=>v===id).length]));
 const top=Math.max(...Object.values(counts));const winners=g.roundPlayers.filter(id=>counts[id]===top);
 g.found=winners.length===1&&winners[0]===g.odd;
 if(g.found){g.phase='escape';return;}
 scoreOdd(g);
}
function scoreOdd(g){
 g.results=g.roundPlayers.map(id=>({id,points:id===g.odd?(!g.found?3:g.escaped?2:0):g.votes[id]===g.odd?2:0,votes:Object.values(g.votes).filter(v=>v===id).length}));
 for(const r of g.results)award(g,r.id,r.points);finish(g);
}
function votesDone(g){
 if(g.kind==='impostor'){revealOdd(g);return;}
 const gains=Object.fromEntries(g.roundPlayers.map(id=>[id,0]));
 for(const [id,v] of Object.entries(g.votes)){
  const opt=g.options.find(o=>o.id===v);if(!opt)continue;
  if(g.kind==='bluff'&&opt.truth)gains[id]+=2;
  else if(opt.owner)gains[opt.owner]++;
 }
 g.results=g.roundPlayers.map(id=>({id,points:gains[id],votes:Object.values(g.votes).filter(v=>g.options.find(o=>o.id===v)?.owner===id).length}));
 for(const r of g.results)award(g,r.id,r.points);finish(g);
}
function makeOptions(g){
 if(g.kind==='impostor')g.options=g.roundPlayers.map(id=>({id,text:player(g,id).name,owner:id}));
 else {g.options=shuffle(g.roundPlayers.map(id=>({text:g.entries[id],owner:id,truth:false})).concat(g.kind==='bluff'?[{text:g.answer,owner:'',truth:true}]:[])).map((o,i)=>({...o,id:'choice-'+i}));}
 g.phase='vote';
}
export function reduceGame(original,actor,a){
 const next=reduceCore(original,actor,a);
 if(JSON.stringify(next)!==JSON.stringify(original))next.revision=(Number(original.revision)||0)+1;
 return next;
}
function reduceCore(original,actor,a){
 if(!validId(actor.id))fail('Invalid player.');
 const g=clone(original),id=actor.id,p=player(g,id),host=id===g.host;
 if(a.type==='join'){
  if(p)return g;
  if(g.phase==='complete'||g.phase==='ended')fail('This game is over.');
  if(actor.guest&&!g.config.guestOpen)fail('Guest joining is closed.');
  if(g.players.length>=g.config.limit)fail('This game is full.');
  const name=namestr(actor.name);if(!name)fail('Enter your name.');
  if(g.players.some(x=>normalize(x.name)===normalize(name)))fail('That name is already in use.');
  const counts=[0,1].map(t=>g.players.filter(p=>p.team===t).length);
  g.players.push({id,name,team:counts[0]<=counts[1]?0:1,score:0,guest:!!actor.guest});
  if(actor.guest){g.presence=g.presence||{};g.presence[id]=Date.now();}
  if(g.kind==='wavelength'&&g.phase==='lobby'&&g.config.format==='casual'&&g.config.limit===2&&ready(g))begin(g);
  return g;
 }
 if(!p)fail('Join the room first.');
 if(a.round!==undefined&&a.round!==g.round)fail('The round changed. Try again.');
 if(a.type==='leave'||a.type==='remove'){
  const leaving=a.type==='leave'?id:a.id,member=player(g,leaving);
  if(a.type==='leave'&&host)fail('The host can close the room or return to Games without ending it.');
  if(a.type==='remove'&&(!host||leaving===g.host||!member||(!['lobby','result'].includes(g.phase)&&(!member.guest||['ended','complete'].includes(g.phase)))))fail('The host can remove guests during play, or other players between rounds.');
  if(g.phase==='ended')return g;
  const participating=g.roundPlayers.includes(leaving)&&['clue','guess','write','vote','escape'].includes(g.phase);
  g.players=g.players.filter(x=>x.id!==leaving);
  if(g.presence)delete g.presence[leaving];
  if(participating){g.results=[];finish(g);}
  if(!ready(g)&&g.phase!=='complete'&&g.phase!=='ended'&&!(g.config.roundLimit&&g.round>=g.config.roundLimit)){
   if(g.phase!=='lobby'){g.phase='lobby';g.roundPlayers=[];g.entries={};g.votes={};g.results=[];g.options=[];}
  }
  return g;
 }
 if(a.type==='rename'){
  const name=namestr(a.value);if(!name)fail('Enter a game nickname.');
  if(g.players.some(x=>x.id!==id&&normalize(x.name)===normalize(name)))fail('That game nickname is already in use in this room.');
  const previous=p.name;if(previous===name)return g;
  p.name=name;
  if(g.kind==='impostor')for(const opt of g.options||[])if(opt.owner===id)opt.text=name;
  for(const r of g.results||[])if(r.id===id)r.name=name;
  for(const h of g.history||[])for(const r of h.results||[])if(r.name===previous)r.name=name;
  return g;
 }
 if(a.type==='end'){if(!host)fail('Host only.');g.phase='ended';return g;}
 if(a.type==='settings'){
  if(!host)fail('Host only.');
  const newConfig=settings(g.kind,{...g.config,...a.config});
  if(newConfig.limit<g.players.length)fail('The player limit is below the current number of players.');
  if(g.kind==='wavelength'&&!newConfig.categories.length)fail('Choose at least one category.');
  if(newConfig.format==='team'&&newConfig.limit<4)fail('Team play needs a limit of at least four.');
  if(newConfig.format!==g.config.format&&g.phase!=='lobby')fail('Choose the team format before starting.');
  if(g.kind==='impostor'&&newConfig.mode!==g.config.mode&&['write','vote','escape'].includes(g.phase))fail('Change the clue style between rounds.');
  if(newConfig.mode!==g.config.mode&&['clue','guess'].includes(g.phase)){if(Object.keys(g.entries).length)fail('Change the clue mode after this round.');g.phase=newConfig.mode==='person'?'guess':'clue';g.clue='';}
  g.config=newConfig;return g;
 }
 if(a.type==='team'){if(!host||g.phase!=='lobby'||g.config.format!=='team')fail('Teams can be assigned in the waiting room.');const other=player(g,a.id);if(!other)fail('Unknown player.');other.team=1-other.team;return g;}
 if(a.type==='start'){if(!host||g.phase!=='lobby')fail('The host starts the game.');begin(g);return g;}
 if(a.type==='next'){
  if(!host||g.phase!=='result')fail('Wait for the reveal.');
  if(g.config.roundLimit&&g.round>=g.config.roundLimit){g.phase='complete';return g;}
  if(!ready(g)){g.phase='lobby';g.roundPlayers=[];g.entries={};g.votes={};g.results=[];g.options=[];return g;}
  begin(g);return g;
 }
 if(a.type==='skip'){
  if(!host||!['write','vote','escape','clue','guess'].includes(g.phase))fail('Cannot skip now.');
  g.results=[];finish(g);return g;
 }
 if(g.kind==='wavelength'&&['clue','guess','reroll'].includes(a.type)&&a.promptKey!==undefined&&a.promptKey!==g.prompt?.key)fail('The prompt changed. Try the new prompt.');
 if(a.type==='reroll'){
  if(!canReroll(g,id))fail('Only the hint giver or host can skip a prompt before any guesses are locked.');
  newWavePrompt(g);return g;
 }
 if(!g.roundPlayers.includes(id))fail('You will join the next round.');
 if(g.kind==='wavelength'){
  if(a.type==='clue'&&id===g.giver&&g.phase==='clue'){g.clue=entry(a.value);g.phase='guess';return g;}
  if(a.type==='guess'&&g.phase==='guess'&&id!==g.giver&&!has(g.entries,id)){
   if(!Number.isInteger(a.value)||a.value<0||a.value>100)fail('Choose a number between 0 and 100.');
   g.entries[id]=a.value;if(guessers(g).every(x=>has(g.entries,x)))finishWave(g);return g;
  }
 }else{
  if(a.type==='startVote'&&g.kind==='impostor'){
   if(!spokenOdd(g)||g.phase!=='write'||!host)fail('The host starts voting after everyone has spoken.');
   makeOptions(g);return g;
  }
  if(a.type==='write'&&g.phase==='write'&&!has(g.entries,id)){
   if(spokenOdd(g))fail('Say your clue aloud. The host will start voting.');
   const v=entry(a.value);
   if(g.kind==='bluff'&&(normalize(v)===normalize(g.answer)||Object.values(g.entries).some(x=>normalize(x)===normalize(v))))fail('Try a different fake answer.');
   if(g.kind==='impostor'&&id!==g.odd&&normalize(v)===normalize(g.answer))fail('Give a hint, not the secret word.');
   g.entries[id]=v;if(g.roundPlayers.every(x=>has(g.entries,x)))makeOptions(g);return g;
  }
  if(a.type==='vote'&&g.phase==='vote'&&!has(g.votes,id)){
   const opt=g.options.find(o=>o.id===a.value);
   if(!opt||opt.owner===id)fail('Choose someone else’s answer.');
   g.votes[id]=opt.id;if(g.roundPlayers.every(x=>has(g.votes,x)))votesDone(g);return g;
  }
  if(a.type==='judgeEscape'&&spokenOdd(g)&&g.phase==='escape'){
   if(id!==oddJudge(g))fail('Only the assigned judge can confirm the spoken guess.');
   if(!['correct','incorrect'].includes(a.value))fail('Choose whether the spoken guess was correct.');
   g.escaped=a.value==='correct';g.finalGuess='';scoreOdd(g);return g;
  }
  if(a.type==='escape'&&g.kind==='impostor'&&g.phase==='escape'&&id===g.odd&&!spokenOdd(g)){g.finalGuess=entry(a.value);g.escaped=normalize(g.finalGuess)===normalize(g.answer);scoreOdd(g);return g;}
 }
 fail('That action is not available right now.');
}

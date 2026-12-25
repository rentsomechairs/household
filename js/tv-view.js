import {games} from './game-content.js?v=party6';
const clean=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const count=x=>Object.keys(x||{}).length;
const score=n=>Number(n||0).toLocaleString('en-US',{maximumFractionDigits:2});
const titleFor={lobby:'Waiting for players',clue:'Clue giver is thinking',guess:'Guesses are coming in',write:'Answers are coming in',vote:'Vote now',escape:'One last chance',result:'Round results',complete:'Final standings',ended:'Game ended'};
// This deliberately excludes private game IDs, answers, targets, authors and
// roles until the applicable reveal stage; TV viewers never receive the room.
export function projectTV(g){
 const name=id=>g.players.find(p=>p.id===id)?.name||'Player';
 const reveal=['result','complete','ended'].includes(g.phase)&&g.results.length>0;
 const view={kind:g.kind,phase:g.phase,round:g.round,roundLimit:g.config.roundLimit,limit:g.config.limit,format:g.config.format,mode:g.config.mode,players:g.players.map(p=>({name:p.name,team:p.team,score:p.score})),teamScores:[...g.teamScores],teamPoints:g.teamPoints,turnTeam:g.turnTeam,progress:{done:0,total:0},prompt:null,clue:'',options:[],results:[],reveal:null};
 if(g.kind==='wavelength'&&['clue','guess','result'].includes(g.phase))view.clueGiver=name(g.giver);
 if(g.prompt&&g.phase!=='lobby'){
  view.prompt=g.kind==='wavelength'?{category:g.prompt.category,context:g.prompt.context,left:g.prompt.left,right:g.prompt.right}:{text:g.prompt.text};
 }
 if(g.phase==='guess'){view.progress={done:count(g.entries),total:g.roundPlayers.length-1};view.clue=g.clue||'';}
 if(g.kind==='impostor'){
  view.mode=g.oddClueMode||'online';
  if(g.phase==='write'&&view.mode==='person')view.speakingOrder=g.roundPlayers.map(name);
  if(g.phase==='escape')view.caughtName=name(g.odd);
 }
 if(g.phase==='write'&&!(g.kind==='impostor'&&view.mode==='person'))view.progress={done:count(g.entries),total:g.roundPlayers.length};
 if(g.phase==='vote'){
  view.progress={done:count(g.votes),total:g.roundPlayers.length};
  view.options=g.kind==='impostor'?g.roundPlayers.map(id=>view.mode==='person'?{text:name(id)}:{text:g.entries[id]||'',name:name(id)}):g.options.map(o=>({text:o.text}));
 }
 if(reveal){
  view.results=g.results.map(r=>({name:r.name||name(r.id),points:r.points,votes:r.votes||0,guess:r.guess??null,entry:g.kind==='wavelength'?'':g.entries[r.id]||''}));
  if(g.kind==='wavelength')view.reveal={target:g.target,clue:g.clue};
  if(g.kind==='bluff')view.reveal={answer:g.answer,explanation:g.explanation};
  if(g.kind==='comedy')view.reveal={};
  if(g.kind==='impostor')view.reveal={answer:g.answer,outsider:g.results.find(r=>r.id===g.odd)?.name||name(g.odd),found:!!g.found,escaped:!!g.escaped,finalGuess:g.finalGuess||''};
 }
 return view;
}
export function renderTV(v,{animate=false,preview=false}={}){
 if(!v||!games[v.kind])return '<div class="tv-message"><h1>Waiting for game data…</h1></div>';
 const game=games[v.kind],final=v.phase==='complete',reveal=!!v.reveal;
 const ranks=[...v.players].sort((a,b)=>b.score-a.score);
 const leaders=ranks.filter(p=>p.score===ranks[0]?.score).map(p=>p.name);
 const team=v.format==='team',winning=team?(v.teamScores[0]===v.teamScores[1]?'Tie game':v.teamScores[0]>v.teamScores[1]?'Blue team':'Coral team'):leaders.join(' & ');
 const progress=v.progress.total>0?'<div class="tv-progress"><span>'+v.progress.done+' of '+v.progress.total+' ready</span><div><i style="width:'+Math.min(100,100*v.progress.done/v.progress.total)+'%"></i></div></div>':'';
 let stage='';
 if(v.phase==='lobby')stage='<div class="tv-lobby"><div class="tv-symbol">'+game.icon+'</div><h2>'+v.players.length+'/'+v.limit+' players</h2><p>Join on a phone. The host starts when everyone is ready.</p></div>';
 else if(final)stage='<div class="tv-finale"><span>✦</span><p>'+ (team?'Winning team':'Top score')+'</p><h2>'+clean(winning)+'</h2><p>'+v.round+' rounds played</p></div>';
 else if(v.phase==='ended')stage='<div class="tv-lobby"><h2>Thanks for playing!</h2><p>The host closed the room.</p></div>';
 else if(v.kind==='wavelength'&&v.prompt){
  const result=v.reveal;
  stage=(v.clueGiver?'<div class="tv-prompt-label">Hint giver: <strong>'+clean(v.clueGiver)+'</strong></div>':'')+'<div class="tv-prompt-label">'+clean(v.prompt.category)+' · '+clean(v.prompt.context)+'</div><div class="tv-spectrum-ends"><span>'+clean(v.prompt.left)+'</span><span>'+clean(v.prompt.right)+'</span></div><div class="tv-line">'+(result?.target!=null?'<i class="tv-target" style="left:'+result.target+'%"><b>'+result.target+'</b></i>':'')+(reveal?v.results.filter(r=>r.guess!==null).map((r,i)=>'<i class="tv-guess" style="left:'+r.guess+'%;--lane:'+(i%3)+'"><b>'+clean(r.name)+'</b></i>').join(''):'')+'</div><div class="tv-ticks"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>';
  if(v.clue||result?.clue)stage+='<div class="tv-clue">“'+clean(v.clue||result.clue)+'”</div>';
  if(!reveal)stage+='<p class="tv-hint">'+(v.phase==='clue'?'The target is hidden until the reveal.':v.mode==='person'?'Listen for the clue, then lock your guess on your phone.':'Submit your guess on your phone.')+'</p>';
 }else if(v.prompt){
  stage='<div class="tv-question">'+clean(v.prompt.text)+'</div>';
  if(reveal&&v.kind==='bluff')stage+='<div class="tv-truth"><small>THE REAL ANSWER</small><h2>'+clean(v.reveal.answer)+'</h2><p>'+clean(v.reveal.explanation)+'</p></div>';
  if(reveal&&v.kind==='impostor')stage+='<div class="tv-truth"><small>THE OUTSIDER</small><h2>'+clean(v.reveal.outsider)+'</h2><p>Secret word: '+clean(v.reveal.answer)+'</p><p>'+(!v.reveal.found?'Got away!':v.reveal.escaped?'Caught, but guessed the word!':'Caught!')+'</p></div>';
  if(v.kind==='impostor'&&v.mode==='person'&&v.phase==='write'){
   stage+='<p class="tv-hint">Say one clue out loud in this order. Keep your word or hint private.</p><div class="tv-speaking-order">'+(v.speakingOrder||[]).map((n,i)=>'<div><b>'+(i+1)+'</b><span>'+clean(n)+'</span></div>').join('')+'</div><p class="tv-hint">The host will open voting after the clues.</p>';
  }
  if(v.phase==='escape')stage+='<p class="tv-hint">'+clean(v.caughtName||'The outsider')+' has one chance to '+(v.mode==='person'?'say the secret word out loud.':'guess the secret word.')+'</p>';
  if(v.options.length&&!(v.kind==='impostor'&&v.mode==='person'&&v.phase!=='vote'))stage+='<div class="tv-options">'+v.options.map(o=>'<div>'+ (o.name?'<small>'+clean(o.name)+'</small>':'')+clean(o.text)+'</div>').join('')+'</div>';
 }
 if(v.phase==='result'){
  if(v.results.length)stage+='<div class="tv-round-results '+(v.results.length>6?'dense':'')+'">'+[...v.results].sort((a,b)=>b.points-a.points).map((r,i)=>'<div style="--delay:'+Math.min(i,12)*65+'ms"><span><strong>'+clean(r.name)+'</strong><small>'+clean(r.guess!=null?'Guess '+r.guess:r.entry||'')+'</small></span><b>+'+score(r.points)+'</b></div>').join('')+'</div>';
  else stage+='<p class="tv-hint">Round skipped. Waiting for the host.</p>';
 }
 return '<section class="tv-screen '+game.theme+(animate?' tv-animate':'')+(preview?' tv-preview':'')+'"><header class="tv-head"><div><span class="tv-mark">'+game.icon+'</span><h1>'+clean(game.title)+'</h1></div><div class="tv-head-right"><span>'+(v.round?'Round '+v.round+(v.roundLimit?' / '+v.roundLimit:''):'Lobby')+'</span><span class="tv-live"><i></i> LIVE</span></div></header><main class="tv-layout"><article class="tv-main"><div class="tv-stage-head"><span>'+clean(v.kind==='impostor'&&v.mode==='person'&&v.phase==='write'?'Give clues out loud':titleFor[v.phase]||'Game night')+'</span>'+(team&&v.round&&!final?'<b>'+(v.turnTeam?'Coral':'Blue')+' team turn</b>':'')+'</div>'+stage+progress+'</article><aside class="tv-board '+(ranks.length>8?'dense':'')+'"><h2>'+ (team?'Team scores':'Standings')+'</h2>'+(team?'<div class="tv-teams"><div>Blue <b>'+score(v.teamScores[0])+'</b></div><div>Coral <b>'+score(v.teamScores[1])+'</b></div></div>':v.kind==='wavelength'?'<div class="tv-combined">Combined score <b>'+score(v.teamPoints)+'</b></div>':'')+'<div class="tv-ranks">'+ranks.map((p,i)=>'<div class="tv-rank" style="--delay:'+i*65+'ms"><span>'+ (i+1)+'</span><strong>'+clean(p.name)+'</strong><b>'+score(p.score)+'</b></div>').join('')+'</div></aside></main><footer class="tv-footer">Household Hub · Game night <span>'+(preview?'Test preview':'Play on your phone · Watch here')+'</span></footer></section>';
}

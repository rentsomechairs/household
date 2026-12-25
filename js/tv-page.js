import {FIREBASE_SETTINGS} from './firebase-config.js';
import {makeRoomStore,validRoom,newScreenId} from './game-store.js?v=party6';
import {renderTV} from './tv-view.js?v=party6';
const root=document.getElementById('tvRoot'),id=new URLSearchParams(location.search).get('display');
const message=(title,detail)=>{root.replaceChildren();const section=document.createElement('div');section.className='tv-message';const h=document.createElement('h1');h.textContent=title;const p=document.createElement('p');p.textContent=detail;section.append(h,p);root.append(section);};
document.getElementById('tvFullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();}catch{}};
document.addEventListener('fullscreenchange',()=>{document.getElementById('tvFullscreen').textContent=document.fullscreenElement?'Exit fullscreen':'Fullscreen ⛶';});
async function start(){
 try{
  const [app,fs]=await Promise.all([import('https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js'),import('https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js')]);
  const db=fs.getFirestore(app.initializeApp(FIREBASE_SETTINGS.config,'party-tv'));
  const store=makeRoomStore(fs,db,null,null);
  let stopDisplay=null,lastPhase='',lastData='',expiresAt=0,currentDisplay='',screenId='',name='Living room TV',registered=false,screenVersion=0,editing=false,assigned='';
  const toolbar=document.getElementById('tvToolbar');
  function standby(){
   root.innerHTML='<section class="tv-standby"><div class="tv-orbit"><span>✦</span><i></i><b></b></div><div class="tv-standby-copy"><span class="tv-standby-label">HOUSEHOLD HUB</span><h1>Ready for<br>game night.</h1><p>Open a game on your phone and select <strong>Connect TV</strong>.</p><div class="tv-online"><i></i><span id="tvOnlineLabel"></span></div><form id="tvNameForm"><label for="tvName">Screen name</label><div><input id="tvName" maxlength="40" placeholder="Living room TV"><button type="submit">Save name</button></div></form><p class="tv-sub">Keep this page open so players can find this screen.</p></div></section>';
   document.getElementById('tvName').value=name;
   document.getElementById('tvOnlineLabel').textContent=registered?'Available · '+name:'Connecting…';
   document.getElementById('tvNameForm').onsubmit=async e=>{
    e.preventDefault();name=document.getElementById('tvName').value.trim()||'TV screen';
    try{localStorage.setItem('hh-party-tv-name',name);}catch{}
    try{await store.registerScreen(screenId,name);registered=true;editing=false;if(assigned){currentDisplay='';connect(assigned);}else standby();}catch{message('Screen registration failed','Check the connection and publish the updated Firestore rules.');}
   };
  }
  function connect(display){
   if(display===currentDisplay)return;
   currentDisplay=display;const ver=++screenVersion;stopDisplay?.();stopDisplay=null;lastPhase='';lastData='';expiresAt=0;
   if(!validRoom(display)){if(screenId)standby();else message('Choose a game','Open the TV screen from Household Hub.');return;}
   message('Connecting to game night…','');
   stopDisplay=store.watchDisplay(display,doc=>{
    if(ver!==screenVersion)return;
    if(!doc||doc.expiresAt<=Date.now()){message('Game display expired','Select another game from your phone.');return;}
    expiresAt=doc.expiresAt;const v=doc.view,json=JSON.stringify(v),key=v.round+':'+v.phase;
    if(lastData===json)return;
    root.innerHTML=renderTV(v,{animate:lastPhase!==key});lastPhase=key;lastData=json;
   },()=>{if(ver===screenVersion)message('TV display unavailable','Choose another game or check your connection.');});
  }
  if(validRoom(id)){connect(id);}
  else{
   try{screenId=localStorage.getItem('hh-party-tv-id')||'';name=localStorage.getItem('hh-party-tv-name')||name;}catch{}
   if(!validRoom(screenId)){screenId=newScreenId();try{localStorage.setItem('hh-party-tv-id',screenId);}catch{}}
   standby();
   const beat=async()=>{try{await store.registerScreen(screenId,name);if(!registered){registered=true;if(!currentDisplay)standby();}}catch(e){if(!registered)message('TV screen unavailable','Check the internet connection and updated Firestore rules. '+e.message);}};
   await beat();
   store.watchScreen(screenId,doc=>{if(doc){assigned=doc.displayId||'';if(!editing)connect(assigned);}},()=>message('TV screen unavailable','Please reload this page.'));
   const reset=document.createElement('button');reset.type='button';reset.textContent='Screen settings';reset.onclick=()=>{if(editing){editing=false;currentDisplay='';if(assigned)connect(assigned);else standby();return;}editing=true;currentDisplay='';screenVersion++;stopDisplay?.();stopDisplay=null;standby();};toolbar?.append(reset);
   setInterval(beat,60000);
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)beat();});
  }
  setInterval(()=>{if(expiresAt&&expiresAt<=Date.now()){expiresAt=0;message('Game display expired','Select another game from your phone.');}},30000);
 }catch(e){message('Could not connect','Check your internet connection and reload the TV page.');}
}
start();

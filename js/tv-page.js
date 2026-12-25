import {FIREBASE_SETTINGS} from './firebase-config.js';
import {makeRoomStore,validRoom} from './game-store.js?v=party3';
import {renderTV} from './tv-view.js?v=party3';
const root=document.getElementById('tvRoot'),id=new URLSearchParams(location.search).get('display');
const message=(title,detail)=>{root.replaceChildren();const section=document.createElement('div');section.className='tv-message';const h=document.createElement('h1');h.textContent=title;const p=document.createElement('p');p.textContent=detail;section.append(h,p);root.append(section);};
document.getElementById('tvFullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();}catch{}};
document.addEventListener('fullscreenchange',()=>{document.getElementById('tvFullscreen').textContent=document.fullscreenElement?'Exit fullscreen':'Fullscreen ⛶';});
async function start(){
 if(!validRoom(id)){message('TV display link needed','Open a game on Household Hub and choose Open TV or Copy TV link.');return;}
 try{
  const [app,fs]=await Promise.all([import('https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js'),import('https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js')]);
  const db=fs.getFirestore(app.initializeApp(FIREBASE_SETTINGS.config,'party-tv'));
  let lastPhase='',lastData='',expiresAt=0;
  makeRoomStore(fs,db,null,null).watchDisplay(id,doc=>{
   if(!doc||doc.expiresAt<=Date.now()){message('Game display expired','Ask the host for a new display link.');return;}
   expiresAt=doc.expiresAt;const v=doc.view,json=JSON.stringify(v),key=v.round+':'+v.phase;
   if(lastData===json)return;
   root.innerHTML=renderTV(v,{animate:lastPhase!==key});lastPhase=key;lastData=json;
  },()=>message('TV display unavailable','Check your internet connection, the link, and the game host’s Firestore rules.'));
  setInterval(()=>{if(expiresAt&&expiresAt<=Date.now())message('Game display expired','Ask the host for a new display link.');},30000);
 }catch(e){message('Could not connect','Check the internet connection and open the TV link again.');}
}
start();

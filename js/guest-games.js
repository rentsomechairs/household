import {FIREBASE_SETTINGS} from './firebase-config.js';
import {PartyUI} from './game-ui.js?v=party3';
import {makeRoomStore,validRoom} from './game-store.js?v=party3';
const root=document.getElementById('partyRoot'),id=new URLSearchParams(location.search).get('room');
async function start(){
 if(!validRoom(id)){root.innerHTML='<div class="gp-panel"><h2>Game invite needed</h2><p>Ask the host to send the full invitation link from Household Hub.</p></div>';return;}
 root.textContent='Connecting to the party…';
 try{
  // This page deliberately does not load Firebase Auth or the household data service.
  const [app,fs]=await Promise.all([import('https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js'),import('https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js')]);
  const db=fs.getFirestore(app.initializeApp(FIREBASE_SETTINGS.config,'party-guest'));
  let actor=null;try{actor=JSON.parse(sessionStorage.getItem('hh-party-'+id)||'null');}catch{}
  new PartyUI(root,{store:makeRoomStore(fs,db,null,null),actor,guest:true,roomId:id});
 }catch(e){root.textContent='Unable to connect. Check your connection and reopen the invitation. '+e.message;}
}
start();

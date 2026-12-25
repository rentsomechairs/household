import {FIREBASE_SETTINGS} from './firebase-config.js';
import {PartyUI} from './game-ui.js?v=party7';
import {makeRoomStore,validRoom} from './game-store.js?v=party7';
const root=document.getElementById('partyRoot'),id=new URLSearchParams(location.search).get('room');
async function start(){
 root.textContent='Connecting to the party lobby…';
 try{
  const [app,fs]=await Promise.all([import('https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js'),import('https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js')]);
  const db=fs.getFirestore(app.initializeApp(FIREBASE_SETTINGS.config,'party-guest'));
  new PartyUI(root,{store:makeRoomStore(fs,db,null,null),guest:true,roomId:validRoom(id)?id:null});
 }catch(e){root.textContent='Unable to connect. Check your connection and reopen the lobby. '+e.message;}
}
start();

import {openGames,stopGames,loadGameNickname,saveGameNickname} from './hub-games.js?v=party7';
import { dataService } from './data-service.js?v=party7';

let state={settings:{},events:[],lists:[],tasks:[],completions:{}};
let currentMonth=new Date();currentMonth.setDate(1);
let selectedDate=new Date();
let dashboardDays=1;
let taskFilter='all';
let creatingRoutine=false;
const DEFAULT_HOME_PREFS={order:['calendar','tasks','routine','quick'],hidden:[],display:{calendar:'comfortable',tasks:'comfortable',routine:'comfortable',quick:'comfortable'},sort:{tasks:'time',routine:'time'}};
let activeListId=null;
let activeUser=null;
let profilesEditing=false;
let pendingAuthProfile=null;
let pendingNickname="";
let phoneAuthUnsubscribe=null;
let phoneAuthCode="";
let editingEventId=null;
let pendingCustomPhotoURL=undefined;
let draggedProfileUid=null;
let touchDropTarget=null;
let touchDropAfter=false;
let chatUnsubscribe=null;
let chatMessages=[];
let deferredInstallPrompt=null;

const $=s=>document.querySelector(s);const $$=s=>[...document.querySelectorAll(s)];
const iso=d=>{const local=new Date(d.getTime()-d.getTimezoneOffset()*60000);return local.toISOString().slice(0,10)};
const parseDate=s=>new Date(`${s}T12:00:00`);
const uid=p=>`${p}-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
const escapeHtml=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));

function openDialog(dialog){
  if(!dialog)return;
  try{if(typeof dialog.showModal==='function'){if(!dialog.open)dialog.showModal();return;}}catch(error){console.warn('Native dialog failed; using fallback',error);}
  dialog.setAttribute('open','');dialog.classList.add('dialog-fallback-open');document.body.classList.add('modal-open');
}
function closeDialog(dialog){
  if(!dialog)return;
  try{if(typeof dialog.close==='function'&&dialog.open)dialog.close();}catch{}
  dialog.removeAttribute('open');dialog.classList.remove('dialog-fallback-open');
  if(!document.querySelector('dialog[open]'))document.body.classList.remove('modal-open');
}


function initials(name='Household'){return name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'HH';}
function showProfileGate(message='Select a profile to continue'){
  stopGames();
  $('#profileGateMessage').textContent=message;
  $('#profileGate').hidden=false;
  $('#app').classList.add('app-locked');
  $('#app').setAttribute('aria-hidden','true');
  renderProfileChooser();
}
function enterApp(){
  $('#profileGate').hidden=true;
  $('#app').classList.remove('app-locked');
  $('#app').setAttribute('aria-hidden','false');
}
function profileCard(profile,current=false){
  const displayName=profile.nickname||profile.name||profile.email||'Google user';
  const authorized=dataService.isProfileAuthorized(profile.uid);
  const photoURL=dataService.getProfilePhoto(profile);
  const photo=photoURL?`<img src="${escapeHtml(photoURL)}" alt="" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span hidden>${initials(displayName)}</span>`:`<span>${initials(displayName)}</span>`;
  const profileStyle=profile.profileColor?` style="--profile-color:${escapeHtml(profile.profileColor)}"`:'';
  return `<div class="profile-choice-wrap" data-profile-wrap="${escapeHtml(profile.uid)}" draggable="${profilesEditing?'true':'false'}"${profileStyle}>${profilesEditing?'<button type="button" class="profile-drag-handle" aria-label="Drag to reorder">☰</button>':''}<button type="button" class="profile-choice ${current?'current':''} ${authorized?'authorized':''}" data-profile-uid="${escapeHtml(profile.uid)}" data-profile-email="${escapeHtml(profile.email||'')}"><span class="profile-avatar">${photo}</span><strong>${escapeHtml(displayName)}</strong><small>${authorized?'Ready on this device':'Tap to sign in'}</small></button>${profilesEditing?`<button type="button" class="profile-remove" data-remove-profile="${escapeHtml(profile.uid)}" aria-label="Remove household profile">×</button>`:''}</div>`;
}
function renderProfileChooser(){
  const chooser=$('#profileChooser');
  const profiles=dataService.getKnownProfiles();
  const current=dataService.getCurrentUser();
  let html=profiles.map(p=>profileCard(p,current?.uid===p.uid)).join('');
  html+=`<button type="button" class="profile-choice add-profile-choice" id="addGoogleProfile"><span class="profile-avatar"><span class="plus-mark">+</span></span><strong>Add profile</strong><small>Sign in with Google</small></button>`;
  chooser.innerHTML=html;
  $('#continueDemoButton').hidden=dataService.isFirebaseEnabled();
  $('#manageProfilesButton').textContent=profilesEditing?'Done deleting / arranging':'Delete profiles';
  $('#setEchoDeviceButton').hidden=dataService.isEchoDevice();
}
async function loadSignedInHousehold(user){
  activeUser=user;
  dataService.setHousehold();
  showLoading('Loading household…');
  try{state=await dataService.getAll();}finally{hideLoading();}
  const label=user.nickname||user.name||user.displayName||user.email||'Household profile';
  $('#profileInitials').textContent=initials(label);
  const profileRecord=dataService.getKnownProfiles().find(p=>p.uid===user.uid)||user;
  const profilePhotoURL=dataService.getProfilePhoto(profileRecord);
  $('#profileInitials').hidden=Boolean(profilePhotoURL);
  $('#profilePhoto').hidden=!profilePhotoURL;
  if(profilePhotoURL)$('#profilePhoto').src=profilePhotoURL;
  $('#signInButton').hidden=true;
  $('#editProfileButton').hidden=false;
  $('#signOutButton').hidden=true;
  $('#authStatus').textContent=`Using ${label} · Shared household: ${dataService.getHouseholdId()}`;
  renderAll();
  startChat();
  if($('#gamesView').classList.contains('active'))openGames(activeUser);
  if($('#settingsView').classList.contains('active'))refreshGameNicknameSettings();
  updateInstallUI();
}


function showToast(message){const t=$('#toast');t.textContent=message;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2200)}
let loadingDepth=0;
function showLoading(message='Syncing with Firebase…'){loadingDepth++;$('#loadingMessage').textContent=message;$('#loadingOverlay').hidden=false;}
function hideLoading(){loadingDepth=Math.max(0,loadingDepth-1);if(!loadingDepth)$('#loadingOverlay').hidden=true;}
async function withLoading(message,work){showLoading(message);try{return await work();}catch(error){console.error(error);showToast(error.message||'Firebase request failed');throw error;}finally{hideLoading();}}
function formatTime(time){if(!time)return 'All day';const [h,m]=time.split(':');return new Date(2000,0,1,+h,+m).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});}
function dateLabel(d,opts={}){return d.toLocaleDateString([],{weekday:'short',month:'short',day:'numeric',...opts});}

function updateGreeting(){const now=new Date();const hour=now.getHours();$('#greeting').textContent=`Good ${hour<12?'morning':hour<17?'afternoon':'evening'}`;$('#todayLabel').textContent=now.toLocaleDateString([],{weekday:'long',month:'long',day:'numeric'});document.title=state.settings.homeTitle||'Household Hub';}
function switchView(id){$$('.view').forEach(v=>v.classList.toggle('active',v.id===id));$$('[data-view-target]').forEach(b=>b.classList.toggle('active',b.dataset.viewTarget===id && b.closest('.bottom-nav')));if(id==='calendarView')renderCalendar();if(id==='chatView')startChat();if(id==='gamesView')openGames(activeUser);else stopGames();if(id==='settingsView')refreshGameNicknameSettings();window.scrollTo({top:0,behavior:'smooth'});}

function renderUpcoming(){const todayIso=iso(new Date());const items=state.events.filter(e=>e.date>=todayIso).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).slice(0,4);$('#upcomingEvents').innerHTML=items.length?items.map(eventRow).join(''):'<p class="muted">Nothing scheduled yet.</p>';}
function eventRow(e){const d=parseDate(e.date);return `<div class="event-row" data-event-row="${escapeHtml(e.id)}"><div class="event-date"><span>${d.toLocaleDateString([],{month:'short'})}</span>${d.getDate()}</div><div><h4>${escapeHtml(e.title)}</h4><p>${formatTime(e.time)}${e.notes?` · ${escapeHtml(e.notes)}`:''}</p></div><div class="event-menu-wrap"><button class="icon-button event-menu-button" data-event-menu="${escapeHtml(e.id)}" aria-label="Event options">⋯</button><div class="event-menu" hidden><button type="button" data-edit-event="${escapeHtml(e.id)}">Edit</button><button type="button" class="danger-text" data-delete-event="${escapeHtml(e.id)}">Delete</button></div></div></div>`;}

function taskOccurs(task,date){
  if(task.frequency==='daily')return true;
  if(task.frequency==='weekly')return (task.days||[]).includes(date.getDay());
  if(task.frequency==='monthly'){
    if(task.monthlyMode==='ordinalWeekday'){
      if(date.getDay()!==Number(task.monthWeekday))return false;
      const ordinal=Number(task.monthOrdinal||1);
      if(ordinal===-1){const nextWeek=new Date(date);nextWeek.setDate(date.getDate()+7);return nextWeek.getMonth()!==date.getMonth();}
      return Math.ceil(date.getDate()/7)===ordinal;
    }
    return date.getDate()===Number(task.monthDay||1);
  }
  return task.date===iso(date);
}
function activeProfile(){const user=activeUser||dataService.getCurrentUser();return dataService.getKnownProfiles().find(p=>p.uid===user?.uid)||null;}
function taskVisibleToCurrentUser(task){const assigned=task.assigneeUid||'everyone';return assigned==='everyone'||assigned===activeUser?.uid||assigned===dataService.getCurrentUser()?.uid;}
function taskAssigneeLabel(task){if(!task.assigneeUid||task.assigneeUid==='everyone')return 'Everyone';return task.assigneeName||dataService.getKnownProfiles().find(p=>p.uid===task.assigneeUid)?.name||'Assigned profile';}
function completionKey(taskId,date){return `${taskId}__${iso(date)}`;}
function taskTimeSort(a,b){return String(a.time||'23:59').localeCompare(String(b.time||'23:59'))||String(a.title||'').localeCompare(String(b.title||''));}
function renderDashboardTasks(){let html='';for(let i=0;i<dashboardDays;i++){const d=new Date();d.setDate(d.getDate()+i);const tasks=state.tasks.filter(t=>!t.isRoutine&&taskVisibleToCurrentUser(t)&&taskOccurs(t,d)).sort(taskTimeSort);html+=`<div class="task-day"><h3>${i===0?'Today':dateLabel(d)}</h3>${tasks.length?tasks.map(t=>taskRow(t,d)).join(''):'<p class="muted">No tasks scheduled.</p>'}</div>`;}$('#dashboardTasks').innerHTML=html;}
function renderDashboardRoutine(){const d=new Date();const tasks=state.tasks.filter(t=>t.isRoutine&&taskVisibleToCurrentUser(t)&&taskOccurs(t,d)).sort(taskTimeSort);$('#dashboardRoutine').innerHTML=tasks.length?tasks.map(t=>taskRow(t,d)).join(''):'<p class="muted">Nothing in your routine today.</p>';}
function taskRow(t,d){const done=Boolean(state.completions[completionKey(t.id,d)]);return `<div class="task-row"><button class="task-check ${done?'done':''}" data-task-id="${t.id}" data-date="${iso(d)}">${done?'✓':''}</button><div class="task-copy"><h4>${escapeHtml(t.title)}</h4><p>${t.time?formatTime(t.time)+' · ':''}${escapeHtml(taskAssigneeLabel(t))}</p></div></div>`;}

function renderCalendar(){const y=currentMonth.getFullYear(),m=currentMonth.getMonth();$('#calendarMonthLabel').textContent=currentMonth.toLocaleDateString([],{month:'long',year:'numeric'});const first=new Date(y,m,1);const start=new Date(y,m,1-first.getDay());let cells='';for(let i=0;i<42;i++){const d=new Date(start);d.setDate(start.getDate()+i);const dayEvents=state.events.filter(e=>e.date===iso(d));const eventMarkers=dayEvents.length?`<span class="mobile-event-markers" aria-label="${dayEvents.length} event${dayEvents.length===1?'':'s'}">${dayEvents.slice(0,3).map(()=>'<i></i>').join('')}</span>`:'';cells+=`<button class="calendar-day ${d.getMonth()!==m?'outside':''} ${iso(d)===iso(new Date())?'today':''} ${iso(d)===iso(selectedDate)?'selected':''} ${dayEvents.length?'has-events':''}" data-date="${iso(d)}"><span class="day-number">${d.getDate()}</span>${dayEvents.slice(0,2).map(e=>`<span class="event-dot">${escapeHtml(e.title)}</span>`).join('')}${eventMarkers}</button>`;}$('#calendarGrid').innerHTML=cells;renderSelectedDay();}
function renderSelectedDay(){const events=state.events.filter(e=>e.date===iso(selectedDate)).sort((a,b)=>a.time.localeCompare(b.time));$('#selectedDateLabel').textContent=selectedDate.toLocaleDateString([],{weekday:'long',month:'long',day:'numeric'});$('#selectedDayEvents').innerHTML=events.length?events.map(eventRow).join(''):'<p class="muted">No events for this day.</p>';}

function renderLists(){$('#listsGrid').innerHTML=state.lists.length?state.lists.map(l=>{const done=l.items.filter(i=>i.done).length,total=l.items.length,pct=total?Math.round(done/total*100):0;return `<article class="card list-card" data-list-id="${l.id}"><div class="list-card-header"><div><p class="section-kicker">${l.type}</p><h3>${escapeHtml(l.name)}</h3></div><span class="badge">${done}/${total}</span></div><div class="progress-track"><div class="progress-bar" style="width:${pct}%"></div></div></article>`}).join(''):'<div class="card"><p class="muted">Create your first household list.</p></div>';}
function openList(id){activeListId=id;const list=state.lists.find(l=>l.id===id);if(!list)return;$('#listDetailTitle').textContent=list.name;$('#clearListChecksButton').hidden=list.type!=='repeating';renderListItems();openDialog($('#listDetailDialog'));}
function renderListItems(){const list=state.lists.find(l=>l.id===activeListId);$('#listDetailItems').innerHTML=list.items.length?list.items.map(i=>`<div class="detail-item ${i.done?'done':''}"><button type="button" class="task-check list-item-check ${i.done?'done':''}" data-id="${i.id}">${i.done?'✓':''}</button><span>${escapeHtml(i.text)}</span><button type="button" class="icon-button delete-list-item" data-id="${i.id}">×</button></div>`).join(''):'<p class="muted">No items yet.</p>';}

function renderTaskManager(){const filtered=state.tasks.filter(t=>taskVisibleToCurrentUser(t)&&(taskFilter==='all'||(taskFilter==='routine'?t.isRoutine:t.frequency===taskFilter&&!t.isRoutine))).sort((a,b)=>{if(a.frequency==='once'&&b.frequency==='once')return String(a.date||'').localeCompare(String(b.date||''))||taskTimeSort(a,b);return 0;});$('#taskManagerList').innerHTML=filtered.length?filtered.map(t=>`<article class="card manager-card"><div><p class="section-kicker">${t.isRoutine?'routine':t.frequency}</p><h3>${escapeHtml(t.title)}</h3><p class="muted">${taskScheduleText(t)}${t.time?' · '+formatTime(t.time):''} · ${escapeHtml(taskAssigneeLabel(t))}</p></div><div class="manager-actions"><button class="danger-button delete-task" data-id="${t.id}">Delete</button></div></article>`).join(''):'<div class="card"><p class="muted">No tasks in this category.</p></div>';}
function taskScheduleText(t){
  if(t.frequency==='daily')return'Every day';
  if(t.frequency==='once')return t.date?parseDate(t.date).toLocaleDateString():'No date';
  const names=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  if(t.frequency==='weekly')return (t.days||[]).map(d=>names[d]).join(', ')||'No days selected';
  if(t.frequency==='monthly'){
    if(t.monthlyMode==='ordinalWeekday'){
      const ordinals={'1':'First','2':'Second','3':'Third','4':'Fourth','5':'Fifth','-1':'Last'};
      const fullNames=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
      return `${ordinals[String(t.monthOrdinal)]||'First'} ${fullNames[Number(t.monthWeekday)||0]} of each month`;
    }
    const day=Number(t.monthDay||1);const suffix=(day%10===1&&day%100!==11)?'st':(day%10===2&&day%100!==12)?'nd':(day%10===3&&day%100!==13)?'rd':'th';
    return `Every ${day}${suffix} day of the month`;
  }
  return '';
}
function populateTaskAssignees(){
  const select=$('#taskAssignee');if(!select)return;
  const current=select.value||'everyone';
  const profiles=dataService.getKnownProfiles();
  select.innerHTML='<option value="everyone">Everyone</option>'+profiles.map(p=>`<option value="${escapeHtml(p.uid)}">${escapeHtml(p.name)}</option>`).join('');
  select.value=[...select.options].some(o=>o.value===current)?current:'everyone';
}

function homePrefs(){const p=activeProfile()?.homePreferences||{};return {order:[...(p.order||DEFAULT_HOME_PREFS.order)],hidden:[...(p.hidden||[])],display:{...DEFAULT_HOME_PREFS.display,...(p.display||{})},sort:{...DEFAULT_HOME_PREFS.sort,...(p.sort||{})}};}
function applyHomePreferences(){const prefs=homePrefs(),host=$('#homeModules');prefs.order.forEach(id=>{const el=host.querySelector(`[data-home-module="${id}"]`);if(el)host.appendChild(el);});$$('.home-module').forEach(el=>{const id=el.dataset.homeModule;el.hidden=prefs.hidden.includes(id);el.dataset.display=prefs.display[id]||'comfortable';});}
function renderHomeEditor(){const prefs=homePrefs();const labels={calendar:['Coming up','Upcoming household events'],tasks:['Tasks','Daily, weekly and one-time tasks'],routine:['My routine','Only your repeating routine for today'],quick:['Quick links','Shortcuts to Lists, Tasks and Calendar']};$('#homeEditorModules').innerHTML=prefs.order.map((id,i)=>`<div class="home-editor-item" draggable="true" data-editor-module="${id}"><span class="drag-grip">☰</span><label class="home-module-toggle"><input type="checkbox" ${prefs.hidden.includes(id)?'':'checked'}><span><strong>${labels[id][0]}</strong><small>${labels[id][1]}</small></span></label><select aria-label="Display style"><option value="comfortable" ${prefs.display[id]==='comfortable'?'selected':''}>Comfortable</option><option value="compact" ${prefs.display[id]==='compact'?'selected':''}>Compact</option><option value="minimal" ${prefs.display[id]==='minimal'?'selected':''}>Minimal</option></select><div class="editor-move"><button type="button" data-move="up">↑</button><button type="button" data-move="down">↓</button></div></div>`).join('');}

function populateChatRecipients(){const select=$('#chatRecipient');if(!select)return;const current=activeUser?.uid||dataService.getCurrentUser()?.uid;select.innerHTML='<option value="everyone">Everyone</option>'+dataService.getKnownProfiles().filter(p=>p.uid!==current).map(p=>`<option value="${escapeHtml(p.uid)}">${escapeHtml(p.nickname||p.name||'Household member')}</option>`).join('');}
function renderChat(){const host=$('#chatMessages');if(!host)return;const me=activeUser?.uid||dataService.getCurrentUser()?.uid;const visible=chatMessages.filter(m=>m.recipientUid==='everyone'||m.senderUid===me||m.recipientUid===me);host.innerHTML=visible.length?visible.map(m=>{const mine=m.senderUid===me;const when=m.createdAtMs?new Date(m.createdAtMs).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'';const recipient=m.recipientUid&&m.recipientUid!=='everyone'?` · to ${escapeHtml(m.recipientName||'member')}`:'';return `<div class="chat-line ${mine?'mine':''}"><div class="chat-bubble"><strong>${mine?'You':escapeHtml(m.senderName||'Household member')}</strong><p>${escapeHtml(m.text)}</p><small>${escapeHtml(when)}${recipient}</small></div></div>`;}).join(''):'<div class="chat-empty"><strong>No messages yet.</strong><span>Send the first household message.</span></div>';host.scrollTop=host.scrollHeight;}
function startChat(){if(chatUnsubscribe||!dataService.isFirebaseEnabled()||!dataService.getCurrentUser())return;populateChatRecipients();try{chatUnsubscribe=dataService.watchMessages(messages=>{chatMessages=messages;renderChat();},err=>{console.error(err);showToast('Chat could not sync');});}catch(err){console.error(err);}}
async function enableNotifications(){const uid=activeUser?.uid||dataService.getCurrentUser()?.uid;if(!uid){showToast('Choose a profile first');return;}try{await withLoading('Enabling notifications…',()=>dataService.enablePush(uid));$('#installStatus').textContent='Push notifications are enabled on this device.';showToast('Notifications enabled');}catch(err){showToast(err.message||'Could not enable notifications');}}
function updateInstallUI(){const status=$('#installStatus'),button=$('#installAppButton');if(!status||!button)return;const standalone=window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true;if(standalone){status.textContent='Household Hub is installed on this device.';button.hidden=true;}else if(deferredInstallPrompt){status.textContent='Household Hub can be installed like an app.';button.hidden=false;}else if(/iPhone|iPad|iPod/i.test(navigator.userAgent)){status.textContent='On iPhone/iPad: Share → Add to Home Screen. Open the installed app to enable push notifications.';button.hidden=true;}else{status.textContent='You can keep using Household Hub in the browser. Install support appears here when your browser offers it.';button.hidden=true;}}

let gameSettingsEpoch=0;
async function refreshGameNicknameSettings(){
 const epoch=++gameSettingsEpoch,profile=activeUser,input=$('#gameNicknameInput'),save=$('#saveGameNicknameButton'),status=$('#gameNicknameStatus');
 input.value='';input.disabled=true;save.disabled=true;
 if(!profile?.uid){status.textContent='Select a household profile to set your game nickname.';return;}
 status.textContent='Loading game nickname…';
 try{const name=await loadGameNickname(profile);if(epoch!==gameSettingsEpoch||activeUser?.uid!==profile.uid)return;input.value=name;input.disabled=false;save.disabled=false;status.textContent='Separate from your household profile. Used for all games.';}
 catch(e){if(epoch===gameSettingsEpoch)status.textContent='Could not load your game nickname. Reopen Settings to retry.';}
}
function renderSettings(){ $('#householdNameInput').value=state.settings.householdName||'Our Home';$('#homeTitleInput').value=state.settings.homeTitle||'Household Hub';$('#authStatus').textContent=dataService.isFirebaseEnabled()?'Firebase is connected. Sign in to sync this household.':'Demo mode is active. Data is stored only in this browser.';$('#signInButton').hidden=!dataService.isFirebaseEnabled();}
function renderAll(){updateGreeting();renderUpcoming();renderDashboardTasks();renderDashboardRoutine();applyHomePreferences();renderCalendar();renderLists();renderTaskManager();renderSettings();}

function openEventDialog(event=null){const form=$('#eventForm');form.reset();editingEventId=event?.id||null;$('#eventDialogTitle').textContent=event?'Edit event':'Add an event';$('#saveEventButton').textContent=event?'Save changes':'Save event';form.elements.title.value=event?.title||'';form.elements.date.value=event?.date||iso(selectedDate||new Date());form.elements.time.value=event?.time||'';form.elements.notes.value=event?.notes||'';openDialog($('#eventDialog'));}
function bindEvents(){
  document.addEventListener('click',e=>{const close=e.target.closest('.dialog-close');if(close){e.preventDefault();const dialog=close.closest('dialog');if(dialog)dialog.close();}});
  $$('[data-view-target]').forEach(b=>b.addEventListener('click',()=>switchView(b.dataset.viewTarget)));
  $('#chatForm').addEventListener('submit',async e=>{e.preventDefault();const input=$('#chatInput'),text=input.value.trim();if(!text)return;const me=activeProfile()||activeUser||{};const recipientUid=$('#chatRecipient').value||'everyone';const recipient=dataService.getKnownProfiles().find(p=>p.uid===recipientUid);input.value='';try{await dataService.sendMessage({id:uid('msg'),text,senderUid:activeUser?.uid||dataService.getCurrentUser()?.uid,senderName:me.nickname||me.name||me.displayName||'Household member',recipientUid,recipientName:recipientUid==='everyone'?'Everyone':(recipient?.nickname||recipient?.name||'Household member')});}catch(err){input.value=text;showToast(err.message||'Message failed');}});
  $('#enableNotificationsButton').addEventListener('click',enableNotifications);$('#chatNotifyButton').addEventListener('click',enableNotifications);
  $('#installAppButton').addEventListener('click',async()=>{if(!deferredInstallPrompt)return;deferredInstallPrompt.prompt();await deferredInstallPrompt.userChoice;deferredInstallPrompt=null;updateInstallUI();});
  $('#profileButton').addEventListener('click',()=>openProfileEditor());
  $('#profileBackButton').addEventListener('click',()=>{activeUser=null;showProfileGate('Choose a profile to continue');});
  $('#refreshButton').addEventListener('click',async()=>{await withLoading('Refreshing household…',async()=>{state=await dataService.getAll();renderAll();});showToast('Refreshed')});
  $('#quickAddEventButton').addEventListener('click',openEventDialog);$('#addEventButton').addEventListener('click',openEventDialog);
  $('#eventForm').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target);const values={title:f.get('title').trim(),date:f.get('date'),time:f.get('time'),notes:f.get('notes').trim()};closeDialog($('#eventDialog'));if(editingEventId){const id=editingEventId;await withLoading('Updating event…',()=>dataService.updateEvent(id,values));const existing=state.events.find(x=>x.id===id);if(existing)Object.assign(existing,values);showToast('Event updated');}else{const event={id:uid('event'),...values};await withLoading('Saving event…',()=>dataService.createEvent(event));state.events.push(event);showToast('Event added');}editingEventId=null;renderAll();});
  document.addEventListener('click',async e=>{
    const menuButton=e.target.closest('[data-event-menu]');
    if(menuButton){e.stopPropagation();document.querySelectorAll('.event-menu').forEach(m=>{if(m!==menuButton.nextElementSibling)m.hidden=true;});menuButton.nextElementSibling.hidden=!menuButton.nextElementSibling.hidden;return;}
    const edit=e.target.closest('[data-edit-event]');if(edit){const event=state.events.find(x=>x.id===edit.dataset.editEvent);document.querySelectorAll('.event-menu').forEach(m=>m.hidden=true);if(event)openEventDialog(event);return;}
    const del=e.target.closest('[data-delete-event]');if(del){document.querySelectorAll('.event-menu').forEach(m=>m.hidden=true);const event=state.events.find(x=>x.id===del.dataset.deleteEvent);if(!confirm(`Delete “${event?.title||'this event'}”?`))return;await withLoading('Removing event…',()=>dataService.deleteEvent(del.dataset.deleteEvent));state.events=state.events.filter(x=>x.id!==del.dataset.deleteEvent);renderAll();showToast('Event removed');return;}
    if(!e.target.closest('.event-menu-wrap'))document.querySelectorAll('.event-menu').forEach(m=>m.hidden=true);
  });
  $('#taskRangeControl').addEventListener('click',e=>{const b=e.target.closest('button[data-days]');if(!b)return;dashboardDays=+b.dataset.days;$$('#taskRangeControl button').forEach(x=>x.classList.toggle('active',x===b));renderDashboardTasks();});
  document.addEventListener('click',async e=>{const b=e.target.closest('.task-check[data-task-id]');if(!b)return;const key=`${b.dataset.taskId}__${b.dataset.date}`;const done=!state.completions[key];state.completions[key]=done;renderDashboardTasks();try{await dataService.setCompletion(key,done);}catch(error){state.completions[key]=!done;renderDashboardTasks();showToast('Could not save completion');}});
  $('#prevMonth').addEventListener('click',()=>{currentMonth.setMonth(currentMonth.getMonth()-1);renderCalendar()});$('#nextMonth').addEventListener('click',()=>{currentMonth.setMonth(currentMonth.getMonth()+1);renderCalendar()});
  let calendarTouchStartX=0,calendarTouchStartY=0;const calendarCard=$('.calendar-month-card');calendarCard.addEventListener('touchstart',e=>{const t=e.changedTouches[0];calendarTouchStartX=t.clientX;calendarTouchStartY=t.clientY;},{passive:true});calendarCard.addEventListener('touchend',e=>{const t=e.changedTouches[0],dx=t.clientX-calendarTouchStartX,dy=t.clientY-calendarTouchStartY;if(Math.abs(dx)<55||Math.abs(dx)<Math.abs(dy)*1.25)return;currentMonth.setMonth(currentMonth.getMonth()+(dx<0?1:-1));selectedDate=new Date(currentMonth.getFullYear(),currentMonth.getMonth(),1);renderCalendar();},{passive:true});
  $('#calendarGrid').addEventListener('click',e=>{const b=e.target.closest('[data-date]');if(!b)return;selectedDate=parseDate(b.dataset.date);currentMonth=new Date(selectedDate.getFullYear(),selectedDate.getMonth(),1);renderCalendar();});
  $('#addListButton').addEventListener('click',()=>{$('#listForm').reset();openDialog($('#listDialog'))});
  $('#listForm').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target);const list={id:uid('list'),name:f.get('name').trim(),type:f.get('type'),resetOnComplete:f.get('resetOnComplete')==='on',items:[]};$('#listDialog').close();await withLoading('Creating list…',()=>dataService.createList(list));state.lists.push(list);renderAll();showToast('List created');});
  $('#listsGrid').addEventListener('click',e=>{const card=e.target.closest('[data-list-id]');if(card)openList(card.dataset.listId)});
  $('#addListItemButton').addEventListener('click',async()=>{const input=$('#newListItemInput');const text=input.value.trim();if(!text)return;const list=state.lists.find(l=>l.id===activeListId);const previousItems=structuredClone(list.items);list.items.push({id:uid('item'),text,done:false});input.value='';renderListItems();renderLists();try{await withLoading('Saving list…',()=>dataService.updateListItems(list.id,list.items));}catch(error){list.items=previousItems;renderListItems();renderLists();}});
  $('#listDetailItems').addEventListener('click',async e=>{
    const list=state.lists.find(l=>l.id===activeListId);if(!list)return;
    const check=e.target.closest('.list-item-check');const del=e.target.closest('.delete-list-item');if(!check&&!del)return;
    const previousItems=structuredClone(list.items);
    if(check){const item=list.items.find(i=>i.id===check.dataset.id);if(item)item.done=!item.done;}
    if(del)list.items=list.items.filter(i=>i.id!==del.dataset.id);
    const temporaryComplete=Boolean(check&&list.type==='temporary'&&list.items.length&&list.items.every(item=>item.done));
    renderListItems();renderLists();
    if(temporaryComplete){
      try{
        $('#listDetailDialog').close();
        await withLoading('Completing temporary list…',()=>dataService.deleteList(list.id));
        state.lists=state.lists.filter(item=>item.id!==list.id);activeListId=null;renderAll();showToast('Temporary list completed and removed');
      }catch(error){list.items=previousItems;renderListItems();renderLists();openDialog($('#listDetailDialog'));}
      return;
    }
    try{await withLoading('Saving list…',()=>dataService.updateListItems(list.id,list.items));}catch(error){list.items=previousItems;renderListItems();renderLists();}
  });
  $('#clearListChecksButton').addEventListener('click',async()=>{
    const list=state.lists.find(l=>l.id===activeListId);if(!list||list.type!=='repeating')return;
    if(!list.items.some(item=>item.done)){showToast('No checkmarks to clear');return;}
    const previousItems=structuredClone(list.items);list.items=list.items.map(item=>({...item,done:false}));renderListItems();renderLists();
    try{await withLoading('Clearing checkmarks…',()=>dataService.updateListItems(list.id,list.items));showToast('All checkmarks cleared');}
    catch(error){list.items=previousItems;renderListItems();renderLists();}
  });
  $('#deleteListButton').addEventListener('click',async()=>{const id=activeListId;$('#listDetailDialog').close();await withLoading('Deleting list…',()=>dataService.deleteList(id));state.lists=state.lists.filter(l=>l.id!==id);renderAll();showToast('List deleted')});
  const openTaskCreator=(routine=false)=>{creatingRoutine=routine;$('#taskForm').reset();populateTaskAssignees();if(routine){$('#taskFrequency').value='weekly';$('#taskDialog').querySelector('h3').textContent='Create a routine';}else $('#taskDialog').querySelector('h3').textContent='Create a task';updateTaskForm();openDialog($('#taskDialog'));};
  $('#addTaskButton').addEventListener('click',()=>openTaskCreator(false));$('#addRoutineButton').addEventListener('click',()=>openTaskCreator(true));$('#addRoutineHomeButton').addEventListener('click',()=>openTaskCreator(true));$('#taskFrequency').addEventListener('change',updateTaskForm);$('#monthlyMode').addEventListener('change',updateMonthlyForm);
  $('#weekdayQuickOptions').addEventListener('click',e=>{const button=e.target.closest('[data-day-preset]');if(!button)return;const preset=button.dataset.dayPreset;const selected=preset==='weekdays'?[1,2,3,4,5]:preset==='weekend'?[0,6]:preset==='everyday'?[0,1,2,3,4,5,6]:[];$$('#weeklyDays input').forEach(input=>{input.checked=selected.includes(Number(input.value));});});
  $('#taskForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const f=new FormData(e.target),freq=f.get('frequency');
    const days=$$('#weeklyDays input:checked').map(i=>+i.value);
    if(freq==='weekly'&&!days.length){showToast('Choose at least one day');return;}
    const assigneeUid=f.get('assigneeUid')||'everyone';
    const assigneeProfile=dataService.getKnownProfiles().find(p=>p.uid===assigneeUid);
    const task={
      id:uid('task'),title:f.get('title').trim(),frequency:freq,isRoutine:creatingRoutine,time:f.get('time')||'',
      days:freq==='weekly'?days:[],date:freq==='once'?(f.get('date')||''):'',
      monthlyMode:freq==='monthly'?(f.get('monthlyMode')||'dayOfMonth'):'',
      monthDay:freq==='monthly'?Math.max(1,Math.min(31,Number(f.get('monthDay')||1))):null,
      monthOrdinal:freq==='monthly'?Number(f.get('monthOrdinal')||1):null,
      monthWeekday:freq==='monthly'?Number(f.get('monthWeekday')||0):null,
      assigneeUid,assigneeName:assigneeUid==='everyone'?'Everyone':(assigneeProfile?.nickname||assigneeProfile?.name||'Assigned profile')
    };
    $('#taskDialog').close();creatingRoutine=false;await withLoading('Saving task…',()=>dataService.createTask(task));state.tasks.push(task);renderAll();showToast('Task created');
  });
  $('.filter-row').addEventListener('click',e=>{const b=e.target.closest('[data-task-filter]');if(!b)return;taskFilter=b.dataset.taskFilter;$$('[data-task-filter]').forEach(x=>x.classList.toggle('active',x===b));renderTaskManager();});
  $('#taskManagerList').addEventListener('click',async e=>{const b=e.target.closest('.delete-task');if(!b)return;await withLoading('Deleting task…',()=>dataService.deleteTask(b.dataset.id));state.tasks=state.tasks.filter(t=>t.id!==b.dataset.id);renderAll();showToast('Task deleted')});
  $('#saveSettingsButton').addEventListener('click',async()=>{state.settings.householdName=$('#householdNameInput').value.trim();state.settings.homeTitle=$('#homeTitleInput').value.trim();await withLoading('Saving settings…',()=>dataService.saveSettings(state.settings));renderAll();showToast('Settings saved')});
  $('#saveGameNicknameButton').addEventListener('click',async()=>{
    const name=$('#gameNicknameInput').value.trim();if(!name){showToast('Enter a game nickname');return;}
    try{const result=await withLoading('Saving game nickname…',()=>saveGameNickname(activeUser,name));$('#gameNicknameInput').value=result.name;$('#gameNicknameStatus').textContent=result.failures?.length?'Saved. Some existing rooms could not be renamed; new games use your nickname.':'Saved. This name will be used in games.';showToast('Game nickname saved');}catch{}
  });
  $('#editHomeButton').addEventListener('click',()=>{renderHomeEditor();openDialog($('#homeEditorDialog'));});
  $('#resetHomeButton').addEventListener('click',()=>{$('#homeEditorModules').innerHTML=DEFAULT_HOME_PREFS.order.map(id=>{const labels={calendar:['Coming up','Upcoming household events'],tasks:['Tasks','Daily, weekly and one-time tasks'],routine:['My routine','Only your repeating routine for today'],quick:['Quick links','Shortcuts to Lists, Tasks and Calendar']};return `<div class="home-editor-item" draggable="true" data-editor-module="${id}"><span class="drag-grip">☰</span><label class="home-module-toggle"><input type="checkbox" checked><span><strong>${labels[id][0]}</strong><small>${labels[id][1]}</small></span></label><select><option value="comfortable">Comfortable</option><option value="compact">Compact</option><option value="minimal">Minimal</option></select><div class="editor-move"><button type="button" data-move="up">↑</button><button type="button" data-move="down">↓</button></div></div>`;}).join('');});
  $('#homeEditorModules').addEventListener('click',e=>{const b=e.target.closest('[data-move]');if(!b)return;const item=b.closest('.home-editor-item'),other=b.dataset.move==='up'?item.previousElementSibling:item.nextElementSibling;if(other)item.parentNode.insertBefore(b.dataset.move==='up'?item:other,b.dataset.move==='up'?other:item);});
  let draggedHomeItem=null;$('#homeEditorModules').addEventListener('dragstart',e=>{draggedHomeItem=e.target.closest('.home-editor-item');if(draggedHomeItem)draggedHomeItem.classList.add('dragging');});$('#homeEditorModules').addEventListener('dragover',e=>{e.preventDefault();const over=e.target.closest('.home-editor-item');if(!draggedHomeItem||!over||over===draggedHomeItem)return;const r=over.getBoundingClientRect();over.parentNode.insertBefore(draggedHomeItem,e.clientY<r.top+r.height/2?over:over.nextSibling);});$('#homeEditorModules').addEventListener('dragend',()=>{draggedHomeItem?.classList.remove('dragging');draggedHomeItem=null;});
  $('#homeEditorForm').addEventListener('submit',async e=>{e.preventDefault();const items=$$('#homeEditorModules .home-editor-item');const prefs={order:items.map(x=>x.dataset.editorModule),hidden:items.filter(x=>!x.querySelector('input').checked).map(x=>x.dataset.editorModule),display:Object.fromEntries(items.map(x=>[x.dataset.editorModule,x.querySelector('select').value])),sort:{tasks:'time',routine:'time'}};const profile=activeProfile();if(profile)profile.homePreferences=prefs;await withLoading('Saving home…',()=>dataService.updateHomePreferences(activeUser?.uid||dataService.getCurrentUser()?.uid,prefs));closeDialog($('#homeEditorDialog'));applyHomePreferences();showToast('Home updated');});
  $('#editProfileButton').addEventListener('click',openProfileEditor);
  $('#editProfileImageInput').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{pendingCustomPhotoURL=await resizeProfileImage(file);showEditProfilePreview(pendingCustomPhotoURL);}catch(err){showToast(err.message||'Could not use that image');}});
  $('#removeCustomProfileImageButton').addEventListener('click',()=>{pendingCustomPhotoURL='';const profile=activeProfile();showEditProfilePreview(profile?.photoURL||'');});
  $('#editProfileForm').addEventListener('submit',async e=>{e.preventDefault();const changes={nickname:$('#editProfileNickname').value,profileColor:$('#editProfileColor').value};if(pendingCustomPhotoURL!==undefined)changes.customPhotoURL=pendingCustomPhotoURL;const updated=await withLoading('Saving profile…',()=>dataService.updateProfile(activeUser?.uid||dataService.getCurrentUser()?.uid,changes));activeUser={...activeUser,...updated};closeDialog($('#editProfileDialog'));await dataService.loadProfiles();renderProfileChooser();await loadSignedInHousehold(updated);showToast('Profile updated');});
  $('#signInButton').addEventListener('click',()=>showProfileGate('Choose or add a Google profile'));$('#signOutButton').hidden=true;
  $('#setEchoDeviceButton').addEventListener('click',()=>{dataService.setEchoDevice();$('#setEchoDeviceButton').hidden=true;showToast('This device will always start on the profile screen');});
  $('#resetEchoDeviceButton').addEventListener('click',()=>{dataService.resetEchoDevice();$('#setEchoDeviceButton').hidden=false;showToast('Echo Show setting reset');});
  $('#profileChooser').addEventListener('click',async e=>{
    const remove=e.target.closest('[data-remove-profile]');
    if(remove){
      e.stopPropagation();
      const uid=remove.dataset.removeProfile;
      const profile=dataService.getKnownProfiles().find(p=>p.uid===uid);
      if(!confirm(`Delete ${profile?.nickname||profile?.name||'this profile'} from Household Hub?`))return;
      const current=dataService.getCurrentUser();
      await withLoading('Removing profile…',()=>dataService.forgetProfile(uid));
      if(current?.uid===uid)activeUser=null;
      renderProfileChooser();
      showToast('Profile removed from the household');
      return;
    }
    const add=e.target.closest('#addGoogleProfile');
    const profileButton=e.target.closest('[data-profile-uid]');
    try{
      if(add){pendingAuthProfile=null;pendingNickname='';$('#nicknameForm').reset();openDialog($('#nicknameDialog'));setTimeout(()=>$('#profileNicknameInput').focus(),50);return;}
      if(profileButton){
        const profile=dataService.getKnownProfiles().find(p=>p.uid===profileButton.dataset.profileUid);
        if(!profile)return;
        if(dataService.isProfileAuthorized(profile.uid)){await loadSignedInHousehold(profile);enterApp();return;}
        pendingAuthProfile=profile;pendingNickname='';$('#signInChoiceTitle').textContent=`Sign in as ${profile.nickname||profile.name||'this profile'}`;openDialog($('#signInChoiceDialog'));
      }
    }catch(err){showToast(err.message||'Google sign-in failed');}
  });
  $('#profileChooser').addEventListener('dragstart',e=>{const wrap=e.target.closest('[data-profile-wrap]');if(!profilesEditing||!wrap)return;draggedProfileUid=wrap.dataset.profileWrap;wrap.classList.add('dragging');e.dataTransfer.effectAllowed='move';});
  $('#profileChooser').addEventListener('dragover',e=>{if(!draggedProfileUid)return;e.preventDefault();const target=e.target.closest('[data-profile-wrap]');document.querySelectorAll('[data-profile-wrap]').forEach(x=>x.classList.remove('drop-before','drop-after'));if(!target||target.dataset.profileWrap===draggedProfileUid)return;const after=e.clientY>target.getBoundingClientRect().top+target.offsetHeight/2;target.classList.add(after?'drop-after':'drop-before');});
  $('#profileChooser').addEventListener('drop',async e=>{e.preventDefault();const target=e.target.closest('[data-profile-wrap]');if(!target||!draggedProfileUid)return;const wraps=[...document.querySelectorAll('[data-profile-wrap]')];const ids=wraps.map(x=>x.dataset.profileWrap).filter(x=>x!==draggedProfileUid);let index=ids.indexOf(target.dataset.profileWrap);if(target.classList.contains('drop-after'))index++;ids.splice(Math.max(0,index),0,draggedProfileUid);await withLoading('Saving profile order…',()=>dataService.reorderProfiles(ids));draggedProfileUid=null;renderProfileChooser();});
  $('#profileChooser').addEventListener('dragend',()=>{draggedProfileUid=null;document.querySelectorAll('[data-profile-wrap]').forEach(x=>x.classList.remove('dragging','drop-before','drop-after'));});
  $('#profileChooser').addEventListener('pointerdown',e=>{const handle=e.target.closest('.profile-drag-handle');if(!handle||e.pointerType==='mouse')return;const wrap=handle.closest('[data-profile-wrap]');draggedProfileUid=wrap?.dataset.profileWrap||null;if(!draggedProfileUid)return;handle.setPointerCapture?.(e.pointerId);wrap.classList.add('dragging');e.preventDefault();});
  $('#profileChooser').addEventListener('pointermove',e=>{if(!draggedProfileUid||e.pointerType==='mouse')return;const target=document.elementFromPoint(e.clientX,e.clientY)?.closest?.('[data-profile-wrap]');document.querySelectorAll('[data-profile-wrap]').forEach(x=>x.classList.remove('drop-before','drop-after'));if(!target||target.dataset.profileWrap===draggedProfileUid)return;touchDropTarget=target;touchDropAfter=e.clientY>target.getBoundingClientRect().top+target.offsetHeight/2;target.classList.add(touchDropAfter?'drop-after':'drop-before');e.preventDefault();});
  $('#profileChooser').addEventListener('pointerup',async e=>{if(!draggedProfileUid||e.pointerType==='mouse')return;const moving=draggedProfileUid;draggedProfileUid=null;if(touchDropTarget){const ids=[...document.querySelectorAll('[data-profile-wrap]')].map(x=>x.dataset.profileWrap).filter(x=>x!==moving);let index=ids.indexOf(touchDropTarget.dataset.profileWrap);if(touchDropAfter)index++;ids.splice(Math.max(0,index),0,moving);await withLoading('Saving profile order…',()=>dataService.reorderProfiles(ids));}touchDropTarget=null;document.querySelectorAll('[data-profile-wrap]').forEach(x=>x.classList.remove('dragging','drop-before','drop-after'));renderProfileChooser();});
  $('#nicknameForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const nickname=$('#profileNicknameInput').value.trim();
    if(!nickname)return;
    closeDialog($('#nicknameDialog'));
    pendingNickname=nickname;pendingAuthProfile=null;
    $('#signInChoiceTitle').textContent=`Add ${nickname}`;
    openDialog($('#signInChoiceDialog'));
  });
  $$('.nickname-cancel').forEach(button=>button.addEventListener('click',()=>closeDialog($('#nicknameDialog'))));
  $('#signInOnDeviceButton').addEventListener('click',async()=>{
    closeDialog($('#signInChoiceDialog'));
    try{
      const result=await dataService.signIn(pendingAuthProfile?.email||'',pendingNickname,pendingAuthProfile?.uid||'');
      if(result?.redirecting){showToast('Opening Google sign-in…');return;}
      await dataService.loadProfiles();
      const uid=pendingAuthProfile?.uid||result.user.uid;dataService.authorizeProfileOnDevice(uid);
      const profile=dataService.getKnownProfiles().find(p=>p.uid===uid)||{uid,nickname:pendingNickname,name:result.user.displayName,email:result.user.email,photoURL:result.user.photoURL};
      await loadSignedInHousehold(profile);enterApp();
    }catch(err){if(err?.code!=='auth/popup-closed-by-user')showToast(err.message||'Google sign-in failed');}
  });
  $('#signInWithPhoneButton').addEventListener('click',async()=>{
    closeDialog($('#signInChoiceDialog'));
    const dialog=$('#phoneSignInDialog');
    const canvas=$('#phoneSignInQr');
    const link=$('#phoneSignInLink');
    $('#phoneSignInCode').textContent='';
    $('#phoneSignInStatus').textContent='Preparing secure sign-in…';
    link.hidden=true;
    const context=canvas.getContext('2d');
    context.clearRect(0,0,canvas.width,canvas.height);
    openDialog(dialog);
    try{
      const request=await dataService.createPhoneAuthRequest({profileUid:pendingAuthProfile?.uid||'',nickname:pendingNickname});
      phoneAuthCode=request.code;
      $('#phoneSignInCode').textContent=request.code.match(/.{1,4}/g).join(' ');
      link.href=request.url;link.textContent='Open approval page on this device';link.hidden=false;
      if(window.HouseholdQR?.toCanvas){
        await window.HouseholdQR.toCanvas(canvas,request.url,{width:240,margin:4});
        $('#phoneSignInStatus').textContent='Scan the QR code with your phone. Waiting for approval…';
      }else{
        $('#phoneSignInStatus').textContent='QR generator unavailable. Use the approval address below on your phone.';
      }
      if(phoneAuthUnsubscribe)phoneAuthUnsubscribe();
      phoneAuthUnsubscribe=dataService.watchPhoneAuthRequest(request.code,async data=>{
        if(data?.status!=='approved')return;
        phoneAuthUnsubscribe?.();phoneAuthUnsubscribe=null;
        dataService.authorizeProfileOnDevice(data.approvedUid);
        await dataService.loadProfiles();
        const profile=dataService.getKnownProfiles().find(p=>p.uid===data.approvedUid);
        $('#phoneSignInStatus').textContent='Approved! Opening the household…';
        setTimeout(async()=>{
          closeDialog(dialog);
          await dataService.deletePhoneAuthRequest(request.code);
          phoneAuthCode='';
          if(profile){await loadSignedInHousehold(profile);enterApp();}
        },450);
      },error=>{
        console.error(error);
        $('#phoneSignInStatus').textContent=`Firebase listener failed: ${error.message||'Unknown error'}`;
      });
    }catch(err){
      console.error(err);
      $('#phoneSignInStatus').textContent=err?.code==='auth/operation-not-allowed'
        ?'Anonymous sign-in is not enabled in Firebase Authentication.'
        :(err.message||'Could not start phone sign-in.');
      showToast(err.message||'Could not start phone sign-in');
    }
  });
  $$('.phone-signin-cancel').forEach(button=>button.addEventListener('click',async()=>{phoneAuthUnsubscribe?.();phoneAuthUnsubscribe=null;closeDialog($('#phoneSignInDialog'));if(phoneAuthCode)await dataService.deletePhoneAuthRequest(phoneAuthCode);phoneAuthCode='';}));
  $('#approveWithGoogleButton').addEventListener('click',async()=>{const code=new URLSearchParams(location.search).get('approve');if(!code)return;try{const result=await dataService.signInForApproval(code);if(result?.redirecting)return;$('#approveWithGoogleButton').hidden=true;$('#finishPhoneApprovalButton').hidden=false;$('#phoneApprovalMessage').textContent='Google sign-in complete. Approve the waiting device.';}catch(err){showToast(err.message||'Google sign-in failed');}});
  $('#finishPhoneApprovalButton').addEventListener('click',async()=>{const code=new URLSearchParams(location.search).get('approve');try{await withLoading('Approving device…',()=>dataService.approvePhoneAuthRequest(code));$('#phoneApprovalMessage').textContent='Approved. You can return to the other device.';$('#finishPhoneApprovalButton').hidden=true;}catch(err){showToast(err.message||'Approval failed');}});
  $('#manageProfilesButton').addEventListener('click',()=>{profilesEditing=!profilesEditing;renderProfileChooser();});
  $('#continueDemoButton').addEventListener('click',async()=>{state=await dataService.getAll();activeUser={displayName:'Demo Home',email:'',photoURL:''};$('#profileInitials').textContent='DH';$('#profileInitials').hidden=false;$('#profilePhoto').hidden=true;renderAll();enterApp();});
}
function showEditProfilePreview(url){const img=$('#editProfilePhoto'),fallback=$('#editProfileFallback');img.hidden=!url;fallback.hidden=Boolean(url);if(url)img.src=url;}
function openProfileEditor(){const profile=activeProfile();if(!profile)return;pendingCustomPhotoURL=undefined;$('#editProfileImageInput').value='';$('#editProfileNickname').value=profile.nickname||profile.name||'';$('#editProfileColor').value=profile.profileColor||'#4f6f66';$('#editProfileGoogleName').textContent=profile.name||profile.displayName||'';$('#editProfileEmail').textContent=profile.email||'';$('#editProfileFallback').textContent=initials(profile.nickname||profile.name||'HH');showEditProfilePreview(dataService.getProfilePhoto(profile));openDialog($('#editProfileDialog'));}
async function resizeProfileImage(file){if(!file.type.startsWith('image/'))throw new Error('Choose an image file.');if(file.size>12*1024*1024)throw new Error('Choose an image under 12 MB.');let source,width,height,cleanup=()=>{};if('createImageBitmap'in window){source=await createImageBitmap(file);width=source.width;height=source.height;cleanup=()=>source.close?.();}else{const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});source=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=data;});width=source.naturalWidth;height=source.naturalHeight;}const size=256,canvas=document.createElement('canvas');canvas.width=size;canvas.height=size;const ctx=canvas.getContext('2d');const scale=Math.max(size/width,size/height);const w=width*scale,h=height*scale;ctx.drawImage(source,(size-w)/2,(size-h)/2,w,h);cleanup();return canvas.toDataURL('image/jpeg',0.78);}

function updateTaskForm(){
  const f=$('#taskFrequency').value;
  $('#weeklySchedule').hidden=f!=='weekly';
  $('#monthlySchedule').hidden=f!=='monthly';
  $('#taskDateField').hidden=f!=='once';
  $('#taskDateField input').required=f==='once';
  if(f==='once'&&!$('#taskDateField input').value)$('#taskDateField input').value=iso(new Date());
  updateMonthlyForm();
}
function updateMonthlyForm(){
  const ordinal=$('#monthlyMode').value==='ordinalWeekday';
  $('#monthDayField').hidden=ordinal;
  $('#ordinalWeekdayFields').hidden=!ordinal;
}


async function init(){
  bindEvents();
  if('serviceWorker' in navigator){try{await navigator.serviceWorker.register('./firebase-messaging-sw.js');}catch(err){console.warn('Service worker registration failed',err);}}
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstallPrompt=e;updateInstallUI();});
  window.addEventListener('appinstalled',()=>{deferredInstallPrompt=null;updateInstallUI();});
  navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='OPEN_CHAT')switchView('chatView');});
  const firebaseStarted=await dataService.init();
  if(firebaseStarted)dataService.onForegroundMessage(payload=>{const title=payload?.notification?.title||payload?.data?.title||'New household message';const body=payload?.notification?.body||payload?.data?.body||'Open Chat to read it.';showToast(`${title}: ${body}`);});
  if(!dataService.isFirebaseEnabled()){
    renderAll();
    showProfileGate(dataService.getStartupWarning()||'Firebase could not start on this device. Reload once, then check the Firebase configuration.');
    return;
  }
  try{
    await dataService.loadProfiles();
  }catch(error){
    console.error(error);
    renderProfileChooser();renderAll();
    showProfileGate(error?.code==='permission-denied'
      ?'This device cannot read profiles yet. Publish the included Firestore rules, then reload.'
      :(error?.message||'Profiles could not be loaded.'));
    return;
  }
  renderProfileChooser();renderAll();
  const startupWarning=dataService.getStartupWarning();
  if(startupWarning)showToast(startupWarning);
  const approvalCode=new URLSearchParams(location.search).get('approve');
  if(approvalCode){
    showProfileGate('Approve the sign-in request from your phone');openDialog($('#phoneApprovalDialog'));
    if(dataService.isGoogleSignedIn()){$('#approveWithGoogleButton').hidden=true;$('#finishPhoneApprovalButton').hidden=false;$('#phoneApprovalMessage').textContent='Google sign-in complete. Approve the waiting device.';}
    return;
  }
  dataService.onAuthChanged(async()=>{try{await dataService.loadProfiles();renderProfileChooser();}catch(err){console.error(err);}});
  const current=dataService.getCurrentUser();
  if(current&&!current.isAnonymous&&dataService.isGoogleSignedIn()&&!dataService.isEchoDevice()){const profile=dataService.getKnownProfiles().find(p=>p.uid===current.uid);if(profile){await loadSignedInHousehold(profile);enterApp();if(new URLSearchParams(location.search).get('open')==='chat')switchView('chatView');return;}}
  showProfileGate(dataService.isEchoDevice()?'Choose a profile':'Select a profile to continue');
}

init();


importScripts('https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.5/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyDQLmk3jwe9zXSS9945ffEAXq520gbrG1w',
  authDomain: 'household-2c5e2.firebaseapp.com',
  projectId: 'household-2c5e2',
  storageBucket: 'household-2c5e2.firebasestorage.app',
  messagingSenderId: '343358683223',
  appId: '1:343358683223:web:b8ac552e658d26a3828b12'
});
const messaging=firebase.messaging();
messaging.onBackgroundMessage(payload=>{
  // Notification payloads are displayed by FCM automatically. Data-only
  // messages fall back to this handler.
  if(payload.notification)return;
  self.registration.showNotification(payload.data?.title||'Household Hub',{
    body:payload.data?.body||'You have a new household message.',
    icon:'./icons/icon-192.png',badge:'./icons/icon-192.png',data:{url:'./?open=chat'}
  });
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
    for(const client of list){if('focus'in client){client.postMessage({type:'OPEN_CHAT'});return client.focus();}}
    return clients.openWindow('./?open=chat');
  }));
});

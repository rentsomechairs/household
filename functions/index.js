const {onDocumentCreated}=require('firebase-functions/v2/firestore');
const admin=require('firebase-admin');
admin.initializeApp();
exports.pushChatMessage=onDocumentCreated('households/{householdId}/messages/{messageId}',async event=>{
  const msg=event.data?.data();if(!msg?.toUid||!msg?.text)return;
  const db=admin.firestore();const devices=await db.collection(`households/${event.params.householdId}/pushDevices`).where('uid','==',msg.toUid).get();
  if(devices.empty)return;
  const refs=[],tokens=[];devices.forEach(d=>{const token=d.data().token;if(token){tokens.push(token);refs.push(d.ref);}});if(!tokens.length)return;
  const body=msg.text.length>140?msg.text.slice(0,137)+'…':msg.text;
  const result=await admin.messaging().sendEachForMulticast({tokens,notification:{title:msg.fromName||'Household Hub',body},data:{url:'./?open=chat',fromUid:msg.fromUid||''},webpush:{fcmOptions:{link:'./?open=chat'}}});
  const batch=db.batch();let changed=false;result.responses.forEach((r,i)=>{if(!r.success&&['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(r.error?.code)){batch.delete(refs[i]);changed=true;}});if(changed)await batch.commit();
});

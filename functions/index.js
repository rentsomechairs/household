const {onDocumentCreated}=require('firebase-functions/v2/firestore');
const {initializeApp}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
const {getMessaging}=require('firebase-admin/messaging');
initializeApp();

exports.notifyHouseholdMessage=onDocumentCreated('households/{householdId}/messages/{messageId}',async event=>{
  const message=event.data?.data();
  if(!message)return;
  const {householdId}=event.params;
  const db=getFirestore();
  const tokensSnap=await db.collection('households').doc(householdId).collection('pushTokens').get();
  const recipients=tokensSnap.docs.map(d=>d.data()).filter(x=>x.token&&x.profileUid!==message.senderUid&&(message.recipientUid==='everyone'||x.profileUid===message.recipientUid));
  if(!recipients.length)return;
  const title=`${message.senderName||'Household member'} sent a message`;
  const body=String(message.text||'').slice(0,180);
  const result=await getMessaging().sendEachForMulticast({
    tokens:recipients.map(x=>x.token),
    data:{type:'chat',messageId:event.params.messageId,title,body},
    webpush:{headers:{Urgency:'high'}}
  });
  const invalid=[];
  result.responses.forEach((r,i)=>{if(!r.success&&['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(r.error?.code))invalid.push(recipients[i].token);});
  if(invalid.length){const batch=db.batch();tokensSnap.docs.forEach(doc=>{if(invalid.includes(doc.data().token))batch.delete(doc.ref);});await batch.commit();}
});
exports.wavelengthAction=require('./wavelength').wavelengthAction;

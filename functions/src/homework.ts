import { randomUUID } from 'node:crypto';
import { getStorage } from 'firebase-admin/storage';
import { getFirestore, type DocumentData } from 'firebase-admin/firestore';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { catalog, jpeg, safeId, validCatalog, validDraft, type Course } from '../../src/homework/model';

const lifetime=30*86400000;
const refuse=()=>new HttpsError('permission-denied','You do not have access to this homework.');
const changed=()=>new HttpsError('aborted','The library changed. Refresh before continuing.');
const invalid=()=>new HttpsError('invalid-argument','Check the homework fields and image sizes.');
// Accept browser-generated JPEG frames only. Bound decoded memory as well as upload size.
function checkImage(data:string,limit:number){
  const bytes=Buffer.from(data.slice(data.indexOf(',')+1),'base64');
  if(bytes.length<20||bytes.readUInt16BE(0)!==0xffd8||bytes.readUInt16BE(bytes.length-2)!==0xffd9)throw invalid();
  let frame=false;
  for(let i=2;i+9<bytes.length;){
    const marker=bytes.readUInt16BE(i),size=bytes.readUInt16BE(i+2);
    if(marker<0xff00||size<2||i+size+2>=bytes.length)throw invalid();
    if(marker===0xffc0||marker===0xffc2){
      const h=bytes.readUInt16BE(i+5),w=bytes.readUInt16BE(i+7);
      if(frame||size<8||!w||!h||Math.max(w,h)>limit)throw invalid();
      frame=true;
    }
    if(marker===0xffda&&frame)return;
    i+=size+2;
  }
  throw invalid();
}
function file(version:string){
  if(!safeId(version))throw invalid();
  if(process.env.FUNCTIONS_EMULATOR==='true'){
    if(process.env.GCLOUD_PROJECT!=='demo-code-orbit')throw refuse();
    process.env.STORAGE_EMULATOR_HOST='http://127.0.0.1:9199';
    return getStorage().bucket('demo-code-orbit.firebasestorage.app').file('homework/'+version+'.json');
  }
  return getStorage().bucket().file('homework/'+version+'.json');
}
function courses(d:DocumentData|undefined):Course[]{
  if(!d)return catalog;
  if(!validCatalog(d.courses))throw changed();
  return d.courses;
}
export async function homeworkRequest(req:CallableRequest<unknown>){
  const a=req.auth;
  const provider=a?.token.firebase.sign_in_provider;
  if(!a||a.token.email_verified!==true||(provider!=='google.com'&&provider!=='password'))throw refuse();
  const db=getFirestore(), library=db.collection('homework'), config=db.doc('homeworkSettings/library');
  const [teacher,owner,removed,settings]=await db.getAll(db.doc('teachers/'+a.uid),db.doc('owners/'+a.uid),db.doc('removedTeachers/'+a.uid),config);
  const admin=!!owner?.exists&&provider==='google.com';
  if(removed?.exists||(!teacher?.exists&&!admin))throw refuse();
  const input=req.data as Record<string,unknown>;
  if(!input||typeof input!=='object')throw invalid();
  const {action,id,version}=input;
  const current=courses(settings?.data());
  if(action==='list'){
    const docs=await library.select('title','course','lesson','author','uid','deleted','version').get();
    const items=docs.docs.flatMap(doc=>{
      const {uid,...r}=doc.data();
      const mine=uid===a.uid;
      if(r.deleted&&(!mine&&!admin||Date.now()-r.deleted>=lifetime))return [];
      return [{...r,id:doc.id,mine}];
    });
    return {courses:current,revision:settings?.get('revision')??'',items};
  }
  if(action==='catalog'){
    if(!admin)throw refuse();
    const next=input.courses;
    if(!validCatalog(next)||JSON.stringify(next).length>200000)throw invalid();
    return db.runTransaction(async tx=>{
      const state=await tx.get(config);
      if((state.get('revision')??'')!==input.revision)throw changed();
      const docs=await tx.get(library.select('course','lesson'));
      for(const doc of docs.docs){
        if(!next.find(c=>c.id===doc.get('course'))?.lessons.includes(doc.get('lesson')))
          throw new HttpsError('failed-precondition','This lesson still has homework in the library or recycle bin.');
      }
      tx.set(config,{courses:next.map(({id,name,group,lessons})=>({id,name,group,lessons})),revision:randomUUID()});
      return true;
    });
  }
  if(id!==undefined&&!safeId(id))throw invalid();
  const ref=id?library.doc(id):library.doc();
  const previous=(await ref.get()).data();
  if(id&&(!previous||previous.version!==version))throw changed();
  if(previous?.deleted&&(!admin&&previous.uid!==a.uid||Date.now()-previous.deleted>=lifetime))throw refuse();
  if(previous&&(action==='load'||action==='thumbnail')){
    if(action==='thumbnail')return previous.thumb;
    if(!previous.content){
      // Read local assignments created before images were separated.
      const [data]=await file(previous.version).download();
      return JSON.parse(data.toString()) as unknown;
    }
    const draft:unknown=JSON.parse(previous.content);
    if(!draft||typeof draft!=='object'||!('blocks' in draft)||!Array.isArray(draft.blocks))throw changed();
    if(previous.hasImages){
      const [data]=await file(previous.version).download();
      const images:unknown=JSON.parse(data.toString());
      if(!Array.isArray(images))throw changed();
      for(const block of draft.blocks)if(block.kind==='Picture')block.image=images.shift();
    }
    if(!validDraft(draft,current))throw changed();
    return draft;
  }
  if(previous&&!admin&&previous.uid!==a.uid)throw refuse();
  if(previous&&(action==='trash'||action==='restore')){
    if(!!previous.deleted!==(action==='restore'))throw changed();
    await db.runTransaction(async tx=>{
      const row=await tx.get(ref);
      if(row.get('version')!==version||row.get('deleted')!==previous.deleted)throw changed();
      tx.update(ref,{deleted:action==='trash'?Date.now():0});
    });
    return true;
  }
  const {draft,thumb}=input;
  if(action!=='save'||previous?.deleted||!validDraft(draft,current)||!jpeg(thumb)||thumb.length>60000)throw invalid();
  const data=JSON.stringify(draft);
  if(Buffer.byteLength(data)>5500000)throw invalid();
  checkImage(thumb,400);
  for(const block of draft.blocks)if(block.image)checkImage(block.image,3200);
  const next=randomUUID();
  const author=String(teacher?.get('name')||a.token.name||'Trainer').slice(0,100);
  // Keep a durable cleanup record for interrupted uploads and superseded versions.
  const garbage=db.collection('homeworkCleanup');
  const images=draft.blocks.filter(b=>b.kind==='Picture').map(b=>b.image);
  const content=JSON.stringify(draft,(key,value:unknown)=>key==='image'?undefined:value);
  if(Buffer.byteLength(content)>900000)throw invalid();
  if(images.length){
    await garbage.doc(next).set({after:Date.now()+86400000});
    await file(next).save(JSON.stringify(images),{resumable:false,contentType:'application/json',metadata:{cacheControl:'private, no-store'}});
  }
  await db.runTransaction(async tx=>{
    const row=await tx.get(ref);
    const state=await tx.get(config);
    if(row.exists!==!!previous||row.get('version')!==version||row.get('deleted')||state.get('revision')!==settings?.get('revision'))throw changed();
    tx.set(ref,{content,hasImages:images.length>0,title:draft.title,course:draft.course,lesson:draft.lesson,thumb,version:next,deleted:0,
      uid:previous?.uid??a.uid,author:previous?.author??author});
    tx.delete(garbage.doc(next));
    if(previous)tx.set(garbage.doc(previous.version),{after:Date.now()});
  });
  return ref.id;
}

export async function cleanHomework(){
  const db=getFirestore(), garbage=db.collection('homeworkCleanup');
  const cutoff=Date.now()-lifetime;
  const expired=await db.collection('homework').where('deleted','>',0).where('deleted','<=',cutoff).limit(250).get();
  for(const doc of expired.docs)await db.runTransaction(async tx=>{
    const row=await tx.get(doc.ref);
    if(row.get('deleted')>0&&row.get('deleted')<=cutoff){
      tx.set(garbage.doc(row.get('version')),{after:Date.now()});
      tx.delete(row.ref);
    }
  });
  const stale=await garbage.where('after','<=',Date.now()).limit(500).get();
  for(const doc of stale.docs){
    await file(doc.id).delete({ignoreNotFound:true});
    await doc.ref.delete();
  }
}

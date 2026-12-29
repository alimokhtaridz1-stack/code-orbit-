import { randomInt,createHash } from 'node:crypto';
import { getFirestore,FieldValue,type Transaction,type DocumentData } from 'firebase-admin/firestore';
import { HttpsError,type CallableRequest } from 'firebase-functions/v2/https';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { cleanNickname } from '../../src/quiz/nickname';
import { rankOrder,type RankEntry } from '../../src/quiz/stars';
import { QUIZ_ID_PATTERN } from '../../src/quiz/quizId';
import { decodeContent,contentSummary } from '../../src/quiz/content';
import type { Branch,Group } from '../../src/quiz/classes';

const defaults:Branch[]=['Cityland','Oasis','Sharjah','Mirdif'].map(name=>({id:name.toLowerCase(),name,semester:1,round:1}));
const db=()=>getFirestore();
const config=()=>db().doc('classConfig/branches');
const group=(id:string)=>db().doc('classes/'+id);
const scores=(branch:string)=>db().doc('branchScores/'+branch);
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
function requireValid(valid:unknown):asserts valid {
  if(!valid)throw new HttpsError('failed-precondition','Check the class details and try again.');
}
function field(v:unknown,max=80){
  requireValid(typeof v==='string'&&v.trim()&&v.length<=max&&!/[\x00-\x1f]/.test(v));
  return v.trim();
}
function id(v:unknown){
  const s=field(v);
  requireValid(/^[a-zA-Z0-9_-]+$/.test(s));
  return s;
}
function username(v:unknown){
  const s=field(v,40).toLowerCase();
  requireValid(/^[\p{L}\p{N}._-]+$/u.test(s));
  return s;
}
function code(){
  const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s='';
  do{s=Array.from({length:6},()=>chars[randomInt(chars.length)]).join('')}while(!/[A-Z]/.test(s)||!/[0-9]/.test(s));
  return s;
}
type Stored=Group & {uid:string};
function view(g:Stored,b:Branch):Group{
  const {uid:_,...safe}=g;
  return {...safe,archived:g.archived||g.semester!==b.semester};
}
async function branches(tx:Transaction):Promise<Branch[]>{
  return (await tx.get(config())).get('items')??defaults;
}
function branchOf(all:Branch[],key:string){
  const b=all.find(item=>item.id===key);
  requireValid(b);
  return b;
}
async function trainer(req:CallableRequest){
  const a=req.auth;
  const provider=a?.token.firebase.sign_in_provider;
  requireValid(a&&a.token.email_verified===true&&(provider==='password'||provider==='google.com'));
  const [t,o,r]=await db().getAll(...['teachers','owners','removedTeachers'].map(k=>db().doc(k+'/'+a.uid)));
  const owner=!!o?.exists&&provider==='google.com';
  requireValid(!r?.exists&&(t?.exists||owner));
  return {uid:a.uid,owner};
}
export async function classroomRequest(req:CallableRequest<unknown>){
  const d=req.data as Record<string,unknown>;
  requireValid(d&&typeof d==='object');
  const op=d.action;
  const user=op==='lookup'||op==='join'?null:await trainer(req);
  return db().runTransaction(async tx=>{
    const all=await branches(tx);
    const classes=db().collection('classes');
    if(user&&op==='list'){
      const docs=await tx.get(classes.where('uid','==',user.uid));
      return {branches:all,groups:docs.docs.map(doc=>{
        const g=doc.data() as Stored;
        return view(g,branchOf(all,g.branch));
      })};
    }
    if(user?.owner&&op==='branch'){
      const name=field(d.name,40);
      requireValid(!all.some(b=>b.id!==d.branch&&b.name.toLowerCase()===name.toLowerCase()));
      const items=d.branch?all.map(b=>b.id===d.branch?{...b,name}:b):
        [...all,{id:classes.doc().id,name,semester:1,round:1}];
      tx.set(config(),{items});
      return true;
    }
    if(user?.owner&&(op==='semester'||op==='reset')){
      const b=branchOf(all,id(d.branch));
      requireValid(b.round===d.round);
      const items=all.map(x=>x.id===b.id?{...x,round:x.round+1,semester:x.semester+Number(op==='semester')}:x);
      tx.set(config(),{items});
      tx.delete(scores(b.id));
      return true;
    }
    if(user&&op==='create'){
      const b=branchOf(all,id(d.branch)),course=id(d.course);
      const savedCourse=await tx.get(db().doc('courses/'+course));
      requireValid(savedCourse.exists?savedCourse.get('active')===true:STARTER_COURSES.some(c=>c.id===course&&c.active));
      const ref=classes.doc(),key=code();
      const g:Stored={id:ref.id,uid:user.uid,name:field(d.name),branch:b.id,semester:b.semester,
        course,day:field(d.day,12),time:field(d.time,8),code:key,count:0,archived:false};
      tx.create(db().doc('classCodes/'+key),{id:ref.id});
      tx.create(ref,g);
      return ref.id;
    }
    const key=user?'':id(d.code).toUpperCase();
    if(!user)requireValid(/^[A-Z0-9]{6}$/.test(key));
    const ref=group(user?id(d.id):id((await tx.get(db().doc('classCodes/'+key))).get('id')));
    const g=(await tx.get(ref)).data() as Stored|undefined;
    requireValid(g&&(user?user.uid===g.uid:g.code===key));
    const b=branchOf(all,g.branch);
    const safe=view(g,b);
    if(!user)requireValid(!safe.archived);
    if(op==='lookup')return {group:safe,branch:b};
    if(user&&op==='rename'){
      tx.update(ref,{name:field(d.name)});
      return true;
    }
    if(user&&op==='archive'){
      if(safe.archived)return true;
      tx.update(ref,{archived:true,archivedAt:FieldValue.serverTimestamp()});
      return true;
    }
    if(user&&op==='rotate'&&!safe.archived){
      const next=code();
      tx.create(db().doc('classCodes/'+next),{id:g.id});
      tx.update(ref,{code:next});
      return true;
    }
    if(user&&op==='publish'&&!safe.archived){
      const qid=id(d.quizId);
      requireValid(QUIZ_ID_PATTERN.test(qid));
      const contentJson=field(d.contentJson,900000);
      const content=decodeContent(contentJson),summary=contentSummary(content);
      const minutes=Number(d.minutes),count=Number(d.count);
      requireValid(content.courseId===g.course&&Number.isInteger(count)&&count>=1&&count<=summary.questionCount
        &&minutes>=5&&minutes<=120&&minutes%5===0);
      const quiz=db().doc('quizzes/'+qid);
      const prior=await tx.get(quiz);
      if(prior.exists){requireValid(prior.get('classId')===g.id);return true}
      tx.create(quiz,{teacherId:user.uid,classId:g.id,label:qid.slice(0,-17),name:field(d.name,120),status:'open',
        createdAt:FieldValue.serverTimestamp(),contentVersion:1,courseName:content.courseName,
        sectionTitles:content.sections.map(s=>s.title),...summary,questionsPerTry:count,
        practiceMode:d.practice===true,ranking:false,timeLimitMinutes:minutes,opensAt:null,closesAt:null,
        tryLimit:0,shuffle:d.shuffle===true,showAnswers:d.showAnswers===true});
      tx.create(quiz.collection('private').doc('content'),{contentVersion:1,contentJson});
      return true;
    }
    if(user&&op==='toggle'&&!safe.archived){
      const q=db().doc('quizzes/'+id(d.quizId));
      requireValid((await tx.get(q)).get('classId')===g.id);
      tx.update(q,{status:d.open===true?'open':'closed'});
      return true;
    }
    requireValid(op==='detail'||op==='join');
    const members=ref.collection('members');
    const quizzes=(await tx.get(db().collection('quizzes').where('classId','==',g.id))).docs
      .filter(q=>user||q.get('status')==='open').sort((a,c)=>c.get('createdAt').toMillis()-a.get('createdAt').toMillis())
      .map(q=>({id:q.id,name:q.get('name'),open:q.get('status')==='open',practice:q.get('practiceMode'),count:q.get('questionsPerTry')}));
    const rows=rankOrder((await tx.get(scores(b.id))).get('entries')??[]).map(({nickname,stars})=>({nickname,stars}));
    const result={group:safe,branch:b,rows,quizzes};
    if(user)return {...result,students:(await tx.get(members)).docs.map(m=>m.data())};
    const name=username(d.username),member=members.doc(hash(name));
    const profile=db().doc('branchProfiles/'+b.id+'/names/'+hash(name));
    const saved=(await tx.get(profile)).get('nickname');
    if(!saved&&!d.nickname)return {group:safe,branch:b};
    const nick=cleanNickname(saved||field(d.nickname,16));
    requireValid(nick.ok);
    const exists=(await tx.get(member)).exists;
    if(!saved){
      const claim=db().doc('branchProfiles/'+b.id+'/claims/'+hash(nick.key));
      if((await tx.get(claim)).exists)return {taken:true};
      tx.create(claim,{taken:true});
      tx.create(profile,{nickname:nick.nickname});
    }
    if(!exists){
      tx.create(member,{username:name,nickname:nick.nickname});
      tx.update(ref,{count:FieldValue.increment(1)});
    }
    return {...result,nickname:nick.nickname};
  });
}

export async function classStart(tx:Transaction,q:DocumentData,code:unknown,name:unknown,nickname:string){
  const ref=group(q.classId);
  const g=(await tx.get(ref)).data() as Stored;
  requireValid(g&&g.code===code&&!g.archived&&g.uid===q.teacherId&&q.status==='open');
  const b=branchOf(await branches(tx),g.branch);
  requireValid(g.semester===b.semester&&(await tx.get(ref.collection('members').doc(hash(username(name))))).get('nickname')===nickname);
  return {branch:b.id,round:b.round,classNickname:nickname};
}

// Called only by the first successful finish transaction, independently of attempt retention.
export async function awardBranch(tx:Transaction,a:DocumentData,stars:number){
  if(!a.branch||!stars)return;
  const b=branchOf(await branches(tx),a.branch);
  if(b.round!==a.round)return;
  const ref=scores(b.id);
  const entries:RankEntry[]=(await tx.get(ref)).get('entries')??[];
  const key=String(a.classNickname).toLowerCase();
  const previous=entries.find(e=>e.key===key)?.stars??0;
  const reachedAt=Math.max(Date.now(),(entries.at(-1)?.reachedAt??0)+1);
  tx.set(ref,{entries:[...entries.filter(e=>e.key!==key),{key,nickname:a.classNickname,stars:previous+stars,reachedAt}]});
}

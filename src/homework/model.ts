export const groups = ['Digital Intelligence','Blox Programming','Mix Programming','Text Programming',
  'Software Engineering and Project Management','Creative Technology'];
export type Course = { id:string; name:string; group:number; lessons:number[] };
export const numbers = (n:number) => Array.from({length:n},(_,i)=>i+1);
export const lessonName = (n:number) => 'Lesson '+String(n).padStart(2,'0');
function course(group:number,name:string,count=17):Course {
  return {group,name,id:group+'-'+name.split(' ')[0],lessons:numbers(count)};
}
export const catalog:Course[] = [
  ...[110,101,102,111,112,113,114,161,171,211].map(n=>course(0,n+' – Digital Intelligence')),
  course(1,'161 – Blox Basic normal 1',21), course(1,'162 – Blox Basic normal 2',20),
  course(1,'171 – Blox Basic fast',19), course(1,'212 – Blox Advanced normal 2'),
  course(1,'213 – Blox Master'), course(1,'221 – Blox Advanced fast'), course(1,'291 – Game Design'),
  course(2,'301 – Mix Intro (fast)',10),course(2,'311 – Mix Basic'),course(2,'312 – Mix Advanced'),
  ...['401 – Master Class Basic','402 – Master Class Advanced','403 – Basics of AI and Data Science Python',
    '405 – LEGO Spike Prime with Python','411 – Godot Basic','412 – Godot Advanced','421 – Unity Basic',
    '422 – Unity Advanced','423 – Unity Master','431 – Python Basic','432 – Python Advanced','433 – Python Master',
    '434 – AI and Data Science with Python 1','435 – AI and Data Science with Python 2'].map(n=>course(3,n,n.startsWith('433')?27:17)),
  course(4,'491 – Developer Master Class Python'),
  ...['Creative Design & 3D','Creative Production','Digital Art & AI','Digital Illustration & AI','LEGO SPIKE Essential',
    'Video Creation & AI','3D Design course','App Creation course','Generative AI course','Minecraft Mod Masters course']
    .map((n,i)=>({...course(5,n,i===6?6:i>6?10:17),id:'creative-'+i})),
];
export const kinds=['Task','Text','Picture','Extra challenge','Link','Code','Hint','Important note','Expected result'] as const;
export type Kind=typeof kinds[number];
export type Block={kind:Kind;text:string;title?:string;image?:string;printSize?:number};
export type Draft={title:string;course:string;lesson:number;blocks:Block[]};
export type Summary=Omit<Draft,'blocks'>&{id:string;author:string;mine:boolean;version:string;deleted:number};
export type Library={courses:Course[];revision:string;items:Summary[]};
export function filename(c:Course,n:number,title:string){
  const prefix=c.name.match(/^\d{3}\b/)?.[0]??c.name;
  return [prefix,lessonName(n),title].join(' ').replace(/[^a-zA-Z0-9]+/g,'_').replace(/_+$/,'')+'.pdf';
}
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const str=(x:unknown,n:number):x is string=>typeof x==='string'&&x.length<=n;
export const safeId=(x:unknown):x is string=>str(x,80)&&/^[a-zA-Z0-9_-]+$/.test(x);
export const jpeg=(x:unknown):x is string=>str(x,1800000)&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(x);
const num=(x:unknown):x is number=>typeof x==='number'&&Number.isInteger(x)&&x>0&&x<=999;
export function validCatalog(x:unknown):x is Course[]{
  return Array.isArray(x)&&x.length<=200&&x.every((c:unknown)=>obj(c)&&safeId(c.id)&&str(c.name,90)&&c.name.trim()&&
    typeof c.group==='number'&&Number.isInteger(c.group)&&!!groups[c.group]&&Array.isArray(c.lessons)&&
    c.lessons.every(num)&&new Set(c.lessons).size===c.lessons.length)&&new Set(x.map(c=>c.id)).size===x.length;
}
export function validDraft(d:unknown,courses:Course[]):d is Draft{
  if(!obj(d)||!str(d.title,85)||!d.title.trim()||!num(d.lesson)||!courses.find(c=>c.id===d.course)?.lessons.includes(d.lesson)
    ||!Array.isArray(d.blocks)||!d.blocks.length||d.blocks.length>60)return false;
  if(Object.keys(d).some(k=>!['title','course','lesson','blocks'].includes(k)))return false;
  return d.blocks.every((b:unknown)=>{
    if(!obj(b)||!kinds.some(k=>k===b.kind)||!str(b.text,3500)||(b.title!==undefined&&!str(b.title,110)))return false;
    if(Object.keys(b).some(k=>!['kind','text','title','image','printSize'].includes(k)))return false;
    if(b.printSize!==undefined&&(b.kind!=='Picture'||!num(b.printSize)||![50,75,100].includes(b.printSize)))return false;
    if(b.kind==='Picture')return jpeg(b.image);
    if(b.image!==undefined)return false;
    if(!b.text.trim())return false;
    if(b.kind==='Link'){
      try{return /^https?:$/.test(new URL(b.text).protocol)&&/^https?:\/\/\S+$/i.test(b.text)&&b.text.length<=1024}
      catch{return false}
    }
    return true;
  });
}
export function validLibrary(v:unknown):v is Library{
  return obj(v)&&validCatalog(v.courses)&&str(v.revision,80)&&Array.isArray(v.items)&&v.items.every((r:unknown)=>
    obj(r)&&safeId(r.id)&&safeId(r.version)&&safeId(r.course)&&num(r.lesson)&&str(r.author,100)&&str(r.title,85)&&
    typeof r.mine==='boolean'&&typeof r.deleted==='number');
}

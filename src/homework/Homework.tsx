import {useEffect,useLayoutEffect,useState,useRef} from 'preact/hooks';
import {teacherCall} from '../data/teacherCode';
import type {TeacherPageProps} from '../teacher/access';
import {useReportDirty} from '../teacher/dirty';
import {groups,numbers,lessonName,kinds,filename,jpeg,validDraft,validLibrary,type Draft,type Block,type Course,type Summary,type Library} from './model';
import {Picture,Annotate,optimize} from './Pictures';
import {codeColumns,renderPages,makePdf,type Sheet} from './pdf';
import './homework.css';

const call=(action:string,args:Record<string,unknown>={})=>teacherCall('homework',{action,...args});
const ref=(item:Summary)=>({id:item.id,version:item.version});
const blank=(course:string,lesson:number):Draft=>({course,lesson,title:'',blocks:[
  {kind:'Text',text:''},{kind:'Task',title:'',text:''},{kind:'Extra challenge',text:''}
]});
type Editing={draft:Draft;original?:Summary;copy?:boolean};
function download(sheets:Sheet[],name:string){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(makePdf(sheets));a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function Thumbnail({item}:{item:Summary}){
  const [data,set]=useState('');
  const holder=useRef<HTMLSpanElement>(null);
  useEffect(()=>{let alive=true;
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(e=>e.isIntersecting))return;
      observer.disconnect();
      void call('thumbnail',ref(item)).then(v=>{if(alive)set(jpeg(v)?v:'error')}).catch(()=>{if(alive)set('error')});
    },{rootMargin:'200px'});
    observer.observe(holder.current!);
    return ()=>{alive=false;observer.disconnect()};
  },[item.version]);
  return <span ref={holder}>{data&&data!=='error'?<Picture src={data} label={item.title+' first page'}/>:data?'Preview unavailable':'Loading…'}</span>;
}
export function Homework({access,person}:TeacherPageProps){
  const filters=history.state?.homework;
  const restored=filters?.uid===person.uid?filters:undefined;
  const [saved,setSaved]=useState(false);
  useEffect(()=>{
    if(!saved)return;
    const timer=setTimeout(()=>setSaved(false),5000);
    return ()=>clearTimeout(timer);
  },[saved]);
  const admin=access==='owner';
  const [library,L]=useState<Library>(),[search,S]=useState<string>(typeof restored?.search==='string'?restored.search.slice(0,200):''),[bin,B]=useState(false);
  const [edit,D]=useState<Editing>(),[dirty,mark]=useState(false),[busy,W]=useState(false),[error,E]=useState('');
  const [preview,P]=useState<{sheets:Sheet[];name:string}>();
  const [zoom,setZoom]=useState(false);
  const [manage,M]=useState(false);
  const [selected,select]=useState<string>(typeof restored?.course==='string'?restored.course:'');
  const [lesson,filterLesson]=useState<number>(Number.isInteger(restored?.lesson)?restored.lesson:0);
  // Persist the filters in this history entry before an immediate reload.
  useLayoutEffect(()=>{
    if(!library||bin||manage||location.hash!=='#homework')return;
    const current=library.courses.find(c=>c.id===selected)??library.courses[0];
    if(lesson&&!current?.lessons.includes(lesson)){filterLesson(0);return}
    history.replaceState({...history.state,homework:{uid:person.uid,course:current?.id,lesson,search}},'');
  },[library,bin,manage,person.uid,selected,lesson,search]);
  useReportDirty('homework',dirty);
  useEffect(()=>{
    if(!dirty)return;
    const leave=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
    const hash=(event:HashChangeEvent)=>{if(location.hash!=='#homework'&&!confirm('Leave without saving this homework?')){
      event.stopImmediatePropagation();history.replaceState(null,'','#homework');
    }};
    window.addEventListener('beforeunload',leave);
    window.addEventListener('hashchange',hash,true);
    return ()=>{window.removeEventListener('beforeunload',leave);window.removeEventListener('hashchange',hash,true)};
  },[dirty]);
  async function run(fn:()=>Promise<void>){
    if(busy)return;
    W(true);E('');
    try{await fn()}catch(e){E(e instanceof Error?e.message:'Please try again.');window.scrollTo(0,0)}
    finally{W(false)}
  }
  async function refresh(){
    const v=await call('list');
    if(!validLibrary(v))throw Error('Could not read the library.');
    L(v);
  }
  useEffect(()=>{void run(refresh)},[]);
  const courses=library?.courses??[],items=library?.items??[];
  const course=courses.find(c=>c.id===selected)??courses[0];
  const query=search.trim().toLowerCase().replace(/^lesson\s+([1-9])$/, 'lesson 0$1');
  const matches=(s:string)=>s.toLowerCase().includes(query);
  const courseOf=(d:Draft)=>courses.find(c=>c.id===d.course)!;
  function start(draft:Draft,original?:Summary,copy=false){
    setSaved(false);D({draft,original,copy});mark(false);E('');window.scrollTo(0,0);
  }
  function close(){
    if(dirty&&!confirm('Discard unsaved changes?'))return;
    D(undefined);mark(false);E('');
  }
  async function display(d:Draft,saveFile=false){
    const course=courseOf(d);
    const {sheets}=await renderPages(course,d);
    const name=filename(course,d.lesson,d.title);
    if(saveFile)download(sheets,name);
    else{P({sheets,name});window.scrollTo(0,0)}
  }
  function card(item:Summary){
    const open=(mode:string)=>run(async()=>{
      const draft=await call('load',ref(item));
      if(!validDraft(draft,courses))throw Error('Could not read this homework.');
      if(mode==='Edit')start(draft,item);
      else if(mode==='Duplicate')start({...draft,title:'Copy of '+Array.from(draft.title).slice(0,77).join('').slice(0,77).replace(/[\uD800-\uDBFF]$/,'')},undefined,true);
      else await display(draft,mode==='Download PDF');
    });
    return <article key={item.id} class="hw-card">
      <button class="hw-thumb" aria-label={'Preview '+item.title} onClick={()=>open('Preview')}><Thumbnail key={item.version} item={item}/></button>
      <div class="hw-tag">{lessonName(item.lesson)}</div>
      <h4>{item.title}</h4><small>By {item.author}</small>
      <div class="row">
        {bin?<><small>Removed {new Date(item.deleted).toLocaleDateString()}</small>
          <button onClick={()=>run(async()=>{await call('restore',ref(item));await refresh()})}>Restore</button></>:
          <>
            {['Preview','Download PDF','Duplicate',...((admin||item.mine)?['Edit']:[])].map(m=>
              <button class={m==='Download PDF'?'hw-primary':''} onClick={()=>open(m)}>{m}</button>)}
            {(admin||item.mine)&&<button onClick={()=>{if(confirm('Move this homework to the recycle bin for 30 days?'))
              void run(async()=>{await call('trash',ref(item));await refresh()})}}>Delete</button>}
          </>}
      </div>
    </article>
  }
  const cards=items.filter(h=>h.course===course?.id&&!!h.deleted===bin&&(!lesson||h.lesson===lesson)
    &&(matches(h.title)||matches(lessonName(h.lesson))||matches(course.name)))
    .sort((a,b)=>a.lesson-b.lesson||a.title.localeCompare(b.title));
  function choose(id:string){select(id);filterLesson(0);S('')}
  function changeCourse(lessons:number[],name=course?.name){
    if(!course||!name)return;
    updateCourses(courses.map(x=>x.id===course.id?{...course,name,lessons}:x));
  }
  function updateCourses(next:Course[]){
    void run(async()=>{await call('catalog',{courses:next,revision:library?.revision});filterLesson(0);await refresh()})
  }
  return <div class="hw stack">
    {error&&<p role="alert">{error} <button onClick={()=>run(refresh)}>Refresh</button></p>}
    {(busy||(!library&&!error))&&<p role="status">{library?'Working…':'Loading homework…'}</p>}
    {saved&&!edit&&!preview&&<p role="status" class="hw-saved">Homework saved.</p>}
    <fieldset disabled={busy} class="stack">
      {preview?<><div class="row between">
        <button onClick={()=>{P(undefined);setZoom(false)}}>Back to {edit?'editor':'library'}</button>
        <button class="hw-primary" onClick={()=>download(preview.sheets,preview.name)}>Download PDF</button>
        <button aria-pressed={zoom} onClick={()=>setZoom(!zoom)}>{zoom?'Fit page':'Zoom in'}</button>
      </div><div class={zoom?'hw-preview hw-zoom':'hw-preview'}>{preview.sheets.map((p,i)=><Picture src={p.image} label={'Page '+(i+1)}/>)}</div></>:null}
      {edit?<div hidden={!!preview}><Editor edit={edit} courses={courses} change={draft=>{D({...edit,draft});mark(true)}} close={close}
        run={run} display={display} save={async draft=>{
          const {thumb}=await renderPages(courseOf(draft),draft);
          await call('save',{draft,thumb,...(edit.original?ref(edit.original):{})});
          L(undefined);
          D(undefined);mark(false);setSaved(true);
          select(draft.course);
          if(lesson)filterLesson(draft.lesson);
          window.scrollTo(0,0);
          await refresh();
        }}/></div>:
      !preview&&library?<><div class="row between"><h2>{bin?'Recycle bin':'Homework library'}</h2>
        <div class="row">
          {admin&&!bin&&<button onClick={()=>{M(!manage);S('');filterLesson(0)}}>{manage?'Done':'Manage courses'}</button>}
          <button onClick={()=>{B(!bin);M(false);S('');filterLesson(0)}}>{bin?'Back to library':'Recycle bin'}</button>
        </div></div>
        {bin&&<p>Deleted homework stays here for 30 days.</p>}
        <div class="hw-filters">
          <label>Choose a course
            <select aria-label="Choose a course" value={course?.id} onChange={e=>choose(e.currentTarget.value)}>
              {groups.map((group,i)=><optgroup label={group}>
                {courses.filter(c=>c.group===i).map(c=><option value={c.id}>{c.name}</option>)}
              </optgroup>)}
            </select>
          </label>
          {!manage&&<label>Lesson<select aria-label="Lesson" value={String(lesson)} onChange={e=>filterLesson(Number(e.currentTarget.value))}>
            <option value="0">All lessons</option>
            {course?.lessons.map(n=><option value={String(n)}>{lessonName(n)}</option>)}
          </select></label>}
          {!manage&&<label>Search homework<input type="search" value={search} placeholder="Title or lesson" onInput={e=>S(e.currentTarget.value)}/></label>}
        </div>
        {manage&&admin?<div class="stack panel">
          <h3>Manage courses</h3>
          <form class="row" onSubmit={e=>{
            e.preventDefault();
            const data=new FormData(e.currentTarget);
            const name=String(data.get('name')).trim(),count=Number(data.get('count'));
            if(name&&Number.isInteger(count)&&count>0&&count<=999){
              updateCourses([...courses,{id:crypto.randomUUID(),group:Number(data.get('group')),name,lessons:numbers(count)}]);
              e.currentTarget.reset();
            }
          }}>
            <label>Category<select name="group">{groups.map((g,i)=><option value={String(i)}>{g}</option>)}</select></label>
            <label>New course<input required name="name" maxLength={90}/></label>
            <label>Lesson count<input required name="count" type="number" min="1" max="999"/></label>
            <button>Add course</button>
          </form>
          {course&&<>
            <h3>{course.name}</h3>
            <div class="row">
              <button onClick={()=>{const name=prompt('Course name',course.name)?.trim();if(name)changeCourse(course.lessons,name)}}>Rename course</button>
              <button onClick={()=>{const n=Number(prompt('Lesson number',String((course.lessons.at(-1)??0)+1)));
                if(n&&!course.lessons.includes(n))changeCourse([...course.lessons,n].sort((a,b)=>a-b))}}>Add lesson</button>
              <button onClick={()=>{if(confirm('Remove '+course.name+'?'))updateCourses(courses.filter(x=>x.id!==course.id))}}>Remove course</button>
            </div>
            {course.lessons.map(n=><div class="row between">
              <strong>{lessonName(n)}</strong>
              <div class="row">
                <button onClick={()=>{const num=Number(prompt('New lesson number',String(n)));if(num&&!course.lessons.includes(num))
                  changeCourse(course.lessons.map(m=>m===n?num:m).sort((a,b)=>a-b))}}>Renumber</button>
                <button onClick={()=>{if(confirm('Remove '+lessonName(n)+'?'))changeCourse(course.lessons.filter(m=>m!==n))}}>Remove</button>
              </div>
            </div>)}
          </>}
        </div>:<>
          <div class="row between">
            <div><h3>{course?.name}</h3><small>{cards.length} {cards.length===1?'assignment':'assignments'}</small></div>
            {!bin&&course&&course.lessons.length>0&&<button class="hw-primary" onClick={()=>start(blank(course.id,lesson||course.lessons[0]!))}>+ Add homework</button>}
          </div>
          {cards.length?<div class="hw-grid">{cards.map(card)}</div>:<div class="hw-empty">
            <h3>{query?'No matching homework':bin?'No deleted homework':'No homework yet'}</h3>
            {query?<><p>Try a different title or lesson in this course.</p><button onClick={()=>S('')}>Clear search</button></>:!bin&&<p>Add the first assignment for {lesson?lessonName(lesson):'this course'}.</p>}
          </div>}
        </>}
      </>:null}
    </fieldset>
  </div>
}

type EditorProps={edit:Editing;courses:Course[];change:(draft:Draft)=>void;close:()=>void;run:(fn:()=>Promise<void>)=>Promise<void>;
  display:(d:Draft,saveFile?:boolean)=>Promise<void>;save:(d:Draft)=>Promise<void>};
function Editor({edit,courses,change,close,run,display,save}:EditorProps){
  const d=edit.draft,c=courses.find(x=>x.id===d.course);
  const pictureKeys=useRef(new WeakMap<Block,string>()).current;
  function key(b:Block){
    if(!pictureKeys.has(b))pictureKeys.set(b,crypto.randomUUID());
    return pictureKeys.get(b)!;
  }
  const update=(patch:Partial<Draft>)=>change({...d,...patch});
  const blocks=d.blocks;
  const [removed,setRemoved]=useState<{block:Block;index:number}[]>([]);
  const put=(i:number,patch:Partial<Block>,replace=false)=>update({blocks:blocks.map((b,j)=>{
    if(i!==j)return b;
    const next={...b,...patch};
    if(!replace)pictureKeys.set(next,key(b));
    return next;
  })});
  const move=(i:number,j:number)=>{const next=blocks.slice();next.splice(j,0,...next.splice(i,1));update({blocks:next})};
  function insert(block:Block,index?:number){
    const next=blocks.slice();
    const closing=blocks.findIndex(b=>
      (block.kind!=='Expected result'&&b.kind==='Expected result')||
      (block.kind==='Task'&&b.kind==='Extra challenge'));
    next.splice(index??(closing<0?blocks.length:closing),0,block);
    update({blocks:next});
  }
  const image=(f:File,i?:number)=>run(async()=>{
    const data=await optimize(f);
    i??=blocks.findIndex(b=>b.kind==='Picture'&&!b.image);
    if(i<0)insert({kind:'Picture',image:data,text:''});
    else put(i,{image:data},true);
  });
  const root=useRef<HTMLDivElement>(null);
  const [issue,report]=useState<{selector:string;message:string}>();
  function invalid(selector:string,message:string){
    const field=root.current!.querySelector<HTMLElement>(selector)!;
    report({selector,message});
    requestAnimationFrame(()=>{field.focus();field.scrollIntoView({block:'center'})});
  }
  const action=(mode:string)=>run(async()=>{
    report(undefined);
    if(!d.title.trim())return invalid('[data-title]','Enter a homework title.');
    if(!c?.lessons.includes(d.lesson))return invalid('[aria-label="Course"]','Choose a course and lesson.');
    for(const [i,b] of blocks.entries()){
      const selector='[data-block="'+i+'"] ';
      if(b.kind==='Picture'&&!b.image)return invalid(selector+'input','Upload a picture or remove this block.');
      if(b.kind==='Task'&&!b.text.trim())return invalid(selector+'textarea','Enter instructions or remove this task.');
      if(b.kind==='Link'&&!validDraft({...d,blocks:[b]},courses))
        return invalid(selector+'textarea','Enter a complete http:// or https:// link without spaces.');
    }
    const draft={...d,title:d.title.trim(),blocks:blocks.filter(b=>b.image||b.text.trim()||b.title?.trim())};
    if(!draft.blocks.length)throw Error('Add some homework content.');
    if(!validDraft(draft,courses))throw Error('Check picture sizes and use at most 60 blocks.');
    if(new Blob([JSON.stringify(draft)]).size>5500000)throw Error('Please resize pictures or split this homework into two files.');
    if(mode==='Save')await save(draft);else await display(draft,mode==='Download');
  });
  return <div ref={root} class="stack" onInput={()=>report(undefined)} onDragOver={e=>e.preventDefault()} onDrop={e=>{
    e.preventDefault();const f=e.dataTransfer?.files[0];if(f)void image(f);
  }} onPaste={e=>{const f=e.clipboardData?.files[0];if(f){e.preventDefault();void image(f)}}}>
    <div class="row between"><h2>{edit.original?'Edit homework':edit.copy?'Duplicate homework':'New homework'}</h2><button onClick={close}>Cancel</button></div>
    <div class="row">
      <label>Course<select aria-label="Course" value={c?.id??''} onChange={e=>{
        const next=courses.find(x=>x.id===e.currentTarget.value)!;update({course:next.id,lesson:next.lessons[0]!});
      }}>{!c&&<option value="" disabled>Choose another course</option>}{courses.filter(x=>x.lessons.length).map(x=><option value={x.id}>{x.name}</option>)}</select></label>
      <label>Lesson<select aria-label="Lesson" value={String(d.lesson)} onChange={e=>update({lesson:Number(e.currentTarget.value)})}>
        {!c?.lessons.includes(d.lesson)&&<option disabled value={String(d.lesson)}>Choose another lesson</option>}
        {c?.lessons.map(n=><option value={String(n)}>{lessonName(n)}</option>)}</select></label>
    </div>
    {edit.copy&&<p class="soft">You’re working on a copy. Saving creates a separate assignment.</p>}
    <p>Approved trainers can view, download and duplicate saved homework. Only you and the site owner can edit or delete it. Keep personal details out of text and pictures.</p>
    {issue&&!issue.selector.startsWith('[data-block')&&<p role="alert">{issue.message}</p>}
    <label>Homework title<input data-title="" maxLength={85} value={d.title} onInput={e=>update({title:e.currentTarget.value})}/></label>
    {blocks.map((b,i)=>{
      const name=b.kind==='Task'?'Task '+blocks.slice(0,i+1).filter(v=>v.kind==='Task').length:i===0&&b.kind==='Text'?'Introduction':b.kind;
      return <section data-block={i} class="panel stack tight" key={key(b)}>
        <div class="row between"><h3>{name}</h3><div class="row">
          <button disabled={!i} aria-label={'Move '+name+' up'} onClick={()=>move(i,i-1)}>↑</button>
          <button disabled={i===blocks.length-1} aria-label={'Move '+name+' down'} onClick={()=>move(i,i+1)}>↓</button>
          <button onClick={()=>{
            setRemoved([...removed.slice(-9),{block:b,index:i}]);
            update({blocks:blocks.filter((_,j)=>j!==i)});
          }}>Remove</button>
        </div></div>
        {b.kind==='Task'&&<label>Task title<input maxLength={110} value={b.title??''} onInput={e=>put(i,{title:e.currentTarget.value})}/></label>}
        {b.kind==='Picture'&&<>
          <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload picture" onChange={e=>{
            const f=e.currentTarget.files?.[0];if(f)void image(f,i);
          }}/>
          {b.image&&<label>Print size<select value={String(b.printSize??100)} onChange={e=>put(i,{printSize:Number(e.currentTarget.value)})}>
            {[100,75,50].map(size=><option value={size}>{size}%</option>)}
          </select></label>}
          {b.image&&<Annotate src={b.image} onChange={s=>put(i,{image:s})}/>}
        </>}
        {issue?.selector.startsWith('[data-block="'+i+'"]')&&<p role="alert">{issue.message}</p>}
        <textarea aria-label={b.kind==='Picture'?'Caption':name+' text'} value={b.text} rows={b.kind==='Code'?6:2} maxLength={3500}
          class={b.kind==='Code'?'hw-code':''} placeholder={b.kind==='Picture'?'Caption (optional)':b.kind==='Link'?'https://…':b.kind==='Task'?'Instructions':name+' (optional)'}
          onInput={e=>put(i,{text:e.currentTarget.value})}/>
        {b.kind==='Code'&&b.text.split('\n').some(line=>Array.from(line).length>codeColumns)&&
          <p role="status">Long lines wrap in the PDF. Keep each line within {codeColumns} characters so students can copy the code correctly.</p>}
        <select class="hw-insert" aria-label={'Insert after '+name} value="" onChange={e=>{
          const kind=kinds.find(k=>k===e.currentTarget.value);
          e.currentTarget.value='';
          if(kind)insert({kind,text:''},i+1);
        }}>
          <option value="">+ Insert below</option>
          {kinds.map(kind=><option key={kind}>{kind}</option>)}
        </select>
      </section>
    })}
    <h3>Add a block</h3>
    <div class="row">{kinds.map(kind=><button onClick={()=>insert({kind,text:''})}>+ {kind}</button>)}</div>
    <small>Drop or paste a screenshot anywhere in the editor. Use the arrows to move it between tasks.</small>
    <div class="hw-actions row">
      {removed.length>0&&<button onClick={()=>{
        const last=removed.at(-1)!;
        const next=blocks.slice();
        next.splice(last.index,0,last.block);
        update({blocks:next});
        setRemoved(removed.slice(0,-1));
      }}>Undo removal</button>}
      <button onClick={()=>action('Preview')}>Preview PDF</button><button onClick={()=>action('Download')}>Download PDF</button>
      <button class="hw-primary" onClick={()=>action('Save')}>{edit.original?'Save changes':'Save homework'}</button>
    </div>
  </div>
}

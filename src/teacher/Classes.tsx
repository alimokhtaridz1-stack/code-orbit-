import {useEffect,useState} from 'preact/hooks';
import {classes,classLink,type Library,type ClassInfo,type Group,type Branch} from '../data/classes';
import {listCourses} from '../data/teacher';
import type {Course} from '../quiz/courses';
import type {TeacherPageProps} from './access';
import {CreateQuiz} from './CreateQuiz';
import {Results} from './Results';
import {Board} from '../ui/Board';

export function Classes(props:TeacherPageProps){
  const [library,setLibrary]=useState<Library>({groups:[],branches:[]});
  const [courses,setCourses]=useState<Course[]>([]);
  const [detail,setDetail]=useState<ClassInfo>();
  const [busy,setBusy]=useState(false),[note,setNote]=useState('');
  const [screen,show]=useState('list'),[result,review]=useState('');
  const [branch,B]=useState(''),[course,C]=useState(''),[search,S]=useState('');
  const [archive,A]=useState(false);
  const [day,D]=useState('Saturday'),[time,T]=useState('10:00'),[custom,N]=useState('');
  const {groups,branches}=library;
  const chosen=branches.find(b=>b.id===branch)??branches[0];
  const level=courses.find(c=>c.id===course)??courses[0];
  const auto=[chosen?.name,level?.id,day,time].join(' · ');
  const refresh=async()=>setLibrary(await classes<Library>('list'));
  const open=async(id:string)=>{
    setDetail(await classes<ClassInfo>('detail',{id}));
    show('detail');
  };
  const run=async(fn:()=>Promise<void>)=>{
    if(busy)return;
    setBusy(true);setNote('');
    try{await fn()}catch{setNote('Could not complete this action. Refresh and try again.')}
    finally{setBusy(false)}
  };
  useEffect(()=>{void run(async()=>{
    await refresh();
    setCourses((await listCourses()).filter(c=>c.active));
  })},[]);
  const back=()=>{show('list');setNote('');void run(refresh)};
  const g=detail?.group;
  const mutate=(action:string,fields:Record<string,unknown>={})=>run(async()=>{
    if(!g)return;
    await classes(action,{id:g.id,...fields});
    await open(g.id);
  });
  const manage=(action:string,b?:Branch)=>{
    const name=action==='branch'?prompt('Branch name',b?.name??'')?.trim():undefined;
    if(action==='branch'&&!name)return;
    if(action!=='branch'&&!confirm((action==='semester'?'Archive all classes, retire codes and permanently delete the ranking for ':'Permanently delete all ranking stars for ')+b?.name+'?'))return;
    void run(async()=>{await classes(action,{branch:b?.id,round:b?.round,name});await refresh()});
  };
  const share=(item:Group)=><div class="row">
    <strong data-testid="class-code">{item.code}</strong>
    <button onClick={async()=>{
      try{await navigator.clipboard.writeText(classLink(item.code));setNote('Class link copied.')}
      catch{prompt('Copy class link',classLink(item.code))}
    }}>Copy link</button>
  </div>;
  const filtered=groups.filter(c=>c.archived===archive&&(!branch||c.branch===branch)&&(!course||c.course===course)&&
    c.name.toLowerCase().includes(search.trim().toLowerCase()));
  const filters=<div class="hw-filters">
    <label>Branch<select value={branch} onChange={e=>B(e.currentTarget.value)}>
      {screen==='list'&&<option value="">All branches</option>}
      {branches.map(b=><option value={b.id}>{b.name}</option>)}
    </select></label>
    <label>Course<select value={course} onChange={e=>C(e.currentTarget.value)}>
      {screen==='list'&&<option value="">All courses</option>}
      {courses.map(c=><option value={c.id}>{c.name}</option>)}
    </select></label>
    {screen==='list'&&<label>Search classes<input type="search" value={search} onInput={e=>S(e.currentTarget.value)}/></label>}
  </div>;
  if(screen==='quiz'&&g)return <div class="stack"><button class="btn alt" onClick={()=>show('detail')}>Back to class</button>
    <CreateQuiz {...props} group={g} published={()=>{show('detail');void run(()=>open(g.id))}}/></div>;
  if(screen==='results')return <div class="stack"><button class="btn alt" onClick={()=>show('detail')}>Back to class</button>
    <Results {...props} classQuiz={result}/></div>;
  return <div class="hw stack">
    {note&&<p role="status">{note}</p>}
    {busy&&<p role="status">Loading…</p>}
    <fieldset class="stack" disabled={busy}>
      {screen!=='list'&&<div><button onClick={back}>Back to My classes</button></div>}
      {screen==='list'&&<>
        <div class="row between"><h2>{archive?'Archived classes':'My classes'}</h2><div class="row">
          {props.access==='owner'&&<button onClick={()=>show('admin')}>Manage branches</button>}
          <button onClick={()=>A(!archive)}>{archive?'Active classes':'Archived classes'}</button>
        </div></div>
        {filters}
        <div class="row between"><strong>{filtered.length} {filtered.length===1?'class':'classes'}</strong>
          {!archive&&<button class="hw-primary" disabled={!level} onClick={()=>{N('');show('new')}}>+ Add class</button>}
        </div>
        <div class="hw-grid">{filtered.map(c=><article class="hw-card" key={c.id}>
          <div class="hw-tag">{branches.find(b=>b.id===c.branch)?.name} · {c.course}</div>
          <h3>{c.name}</h3><p>{c.day} · {c.time} · {c.count} {c.count===1?'student':'students'}</p>
          {!archive&&share(c)}
          <button class="hw-primary" onClick={()=>run(()=>open(c.id))}>Open class</button>
        </article>)}</div>
        {!filtered.length&&!busy&&<div class="hw-empty">{branch||course||search?<><p>No matching classes</p>
          <button onClick={()=>{B('');C('');S('')}}>Clear filters</button></>:<h3>No {archive?'archived ':''}classes yet</h3>}</div>}
      </>}
      {screen==='admin'&&props.access==='owner'&&<>
        <h2>Branches and semesters</h2>
        <button onClick={()=>manage('branch')}>Add branch</button>
        {branches.map(b=><article class="panel stack"><h3>{b.name} · Semester {b.semester}</h3>
          <div class="row"><button onClick={()=>manage('branch',b)}>Rename</button>
          <button onClick={()=>manage('reset',b)}>Reset ranking</button>
          <button onClick={()=>manage('semester',b)}>Start new semester</button></div></article>)}
      </>}
      {screen==='new'&&chosen&&level&&<>
        <h2>New class</h2>{filters}
        <div class="hw-filters"><label>Day<select value={day} onChange={e=>D(e.currentTarget.value)}>
          {['Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday','Friday'].map(d=><option>{d}</option>)}
        </select></label>
        <label>Time<input type="time" value={time} onInput={e=>T(e.currentTarget.value)}/></label>
        <label>Class name<input maxLength={80} value={custom||auto} onInput={e=>N(e.currentTarget.value)}/></label></div>
        <button class="hw-primary" disabled={!time||!(custom||auto).trim()} onClick={()=>run(async()=>{
          const id=await classes<string>('create',{branch:chosen.id,course:level.id,day,time,name:custom||auto});
          S('');await open(id);
        })}>Create class</button>
      </>}
      {screen==='detail'&&detail&&g&&<>
        <div class="row between"><h2>{g.name}</h2>{!g.archived&&share(g)}</div>
        <p>{detail.branch.name} · {g.course} · {g.day} {g.time} · Semester {g.semester}</p>
        <div class="row">
          <button onClick={()=>run(()=>open(g.id))}>Refresh</button>
          {!g.archived&&<>
            <button class="hw-primary" onClick={()=>show('quiz')}>+ Add quiz</button>
            <button onClick={()=>{const name=prompt('Class name',g.name)?.trim();if(name)void mutate('rename',{name})}}>Rename</button>
            <button onClick={()=>confirm('Replace the class code and link? Students can finish their current quiz.')&&mutate('rotate')}>Regenerate code</button>
            <button onClick={()=>confirm('Archive this class and retire its code?')&&mutate('archive')}>Archive</button>
          </>}
        </div>
        {[false,true].map(practice=><section class="stack"><h3>{practice?'Practice':'Quizzes'}</h3>
          {detail.quizzes.filter(q=>q.practice===practice).map(q=><article class="panel row between">
            <strong>{q.name} · {q.count} {q.count===1?'question':'questions'}{!q.open||g.archived?' · Closed':''}</strong>
            <div class="row"><button onClick={()=>{review(q.id);show('results')}}>Results</button>
            {!g.archived&&<button onClick={()=>mutate('toggle',{quizId:q.id,open:!q.open})}>{q.open?'Close quiz':'Reopen quiz'}</button>}</div>
          </article>)}
          {!detail.quizzes.some(q=>q.practice===practice)&&<p>None yet</p>}
        </section>)}
        <details><summary>Students ({g.count})</summary>{detail.students?.map(s=><p>{s.username} · {s.nickname}</p>)}</details>
        {!g.archived&&<Board rows={detail.rows}/>}
      </>}
    </fieldset>
  </div>
}

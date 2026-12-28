import {useState,useEffect,useRef} from 'preact/hooks';
import type {ClassInfo} from '../quiz/classes';
import {classes} from '../data/student';
import {cleanNickname} from '../quiz/nickname';
import {Layout} from '../ui/Layout';
import {Board} from '../ui/Board';
import {App} from './App';
import {DeviceStore} from './deviceStore';

import {remember,storageKey,tabStore,type Session} from './classSession';
function active(code:string):Session|undefined{
  try{
    const saved=JSON.parse(sessionStorage.getItem(storageKey)??'null') as Session|null;
    const nav=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined;
    if(nav?.type!=='reload'||saved?.code!==code){
      if(typeof saved?.quiz==='string')new DeviceStore(saved.quiz,sessionStorage).forget();
      remember();
      return;
    }
    if(saved&&saved.code===code&&typeof saved.quiz==='string'&&typeof saved.username==='string'
      &&typeof saved.nickname==='string'&&cleanNickname(saved.nickname).ok
      &&new DeviceStore(saved.quiz,sessionStorage).load().current?.nicknameKey===saved.nickname.toLowerCase())return saved;
  }catch{/* Start with an empty join screen. */}
}
export function Classroom(){
  const initial=(new URLSearchParams(location.search).get('class')??'').toUpperCase();
  const [code,C]=useState(initial),[username,U]=useState(''),[nickname,N]=useState('');
  const [info,I]=useState<ClassInfo>(),[ask,A]=useState(false),[error,E]=useState(''),[busy,B]=useState(false);
  const joining=useRef(false);
  const [playing,P]=useState<Session|undefined>(()=>active(initial));
  useEffect(()=>{
    let valid=true;
    if(code.length===6&&!playing)void classes<ClassInfo>('lookup',{code}).then(r=>{if(valid&&!joining.current)I(r)})
      .catch(()=>{if(valid&&!joining.current)E('Check your class code.')});
    return ()=>{valid=false};
  },[code]);
  if(playing)return <App quizId={playing.quiz} classroom={playing}/>;
  const join=async()=>{
    if(busy)return;
    E('');
    if(ask){
      const n=cleanNickname(nickname);
      if(!n.ok){E(n.message);return}
    }
    joining.current=true;B(true);
    try{
      const r=await classes<ClassInfo>('join',{code,username,nickname:ask?nickname:''});
      if(r.taken){E('That nickname is taken. Try another one.');return}
      I(r);A(!r.nickname);
      if(r.nickname)history.replaceState(null,'','/?class='+code);
    }catch{E('Check your class code and username.')}
    finally{B(false)}
  };
  const joined=info?.nickname;
  return <Layout area="plain" title={joined?'My class':'Join a class'}>
    <div class="stack" style={{maxWidth:'46rem',margin:'auto',width:'100%'}}>
      {error&&<p class="message error" role="alert">{error}</p>}
      {joined&&info?<><section class="panel stack">
        <div class="row between"><h2>{info.group.name}</h2><a class="btn alt" href="/?class=">Exit</a></div>
        <p>{joined}</p>
        <div class="row between"><h3>My quizzes</h3><button class="btn alt" disabled={busy} onClick={join}>Refresh</button></div>
        {!info.quizzes.length&&<p>No quizzes available right now</p>}
        {info.quizzes.map(q=><div class="panel row between" key={q.id}>
          <div><strong>{q.name}</strong><p>{q.practice?'Practice':'Quiz'} · {q.count} {q.count===1?'question':'questions'}</p></div>
          <button class="btn" onClick={()=>{new DeviceStore(q.id,tabStore()).forget();P({code,username,nickname:joined,quiz:q.id})}}>Start</button>
        </div>)}
        <small>Your trainer can review your answers after you finish.</small>
      </section><Board rows={info.rows} mine={joined}/></>:
      <form class="panel stack" autoComplete="off" onSubmit={e=>{e.preventDefault();void join()}}>
        <h2>Join a class</h2>
        <label class="stack tight">Class code<input required minLength={6} maxLength={6} value={code} disabled={busy}
          onInput={e=>{joining.current=false;C(e.currentTarget.value.toUpperCase().trim());I(undefined);A(false);E('')}}/></label>
        <label class="stack tight">Logiscool username<input required maxLength={40} value={username} disabled={busy}
          onInput={e=>{U(e.currentTarget.value);A(false);E('')}}/></label>
        {ask&&<><label class="stack tight">Nickname<input required minLength={2} maxLength={16} value={nickname} onInput={e=>N(e.currentTarget.value)}/></label>
          <small>Choose a nickname for the ranking. Don’t use your real name.</small></>}
        <button class="btn" disabled={busy}>Join class</button>
      </form>}
    </div>
  </Layout>
}

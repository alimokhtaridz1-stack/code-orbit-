import {useState} from 'preact/hooks';
import type {Row} from '../quiz/classes';

export function Board({rows,mine}:{rows:Row[];mine?:string}){
  const [all,setAll]=useState(false);
  return <section class="panel stack">
    <h3>Branch ranking</h3>
    {!rows.length&&<p>No stars yet</p>}
    {rows.map((r,i)=>all||i<10||r.nickname===mine?
      <div class="row between" key={r.nickname}>
        <span>{i+1}. {r.nickname}{r.nickname===mine&&<strong> (you)</strong>}</span>
        <strong>{r.stars} ★</strong>
      </div>:null)}
    {rows.length>10&&<button class="btn alt" onClick={()=>setAll(!all)}>{all?'Top 10':'View all'}</button>}
  </section>
}

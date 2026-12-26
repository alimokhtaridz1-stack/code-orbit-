import {useEffect,useRef,useState} from 'preact/hooks';
import {canvas,bitmap} from './pdf';
import {jpeg} from './model';

function encode(el:HTMLCanvasElement){
  for(const q of [.9,.8,.67,.52]){
    const s=el.toDataURL('image/jpeg',q);
    if(jpeg(s))return s;
  }
  throw Error('Choose a smaller picture.');
}
export async function optimize(file:File){
  if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>15000000)throw Error('Choose a PNG, JPEG or WebP under 15 MB.');
  const image=await createImageBitmap(file);
  const scale=Math.min(1,1600/Math.max(image.width,image.height));
  const el=canvas(Math.max(1,image.width*scale),Math.max(1,image.height*scale));
  const g=el.getContext('2d')!;
  g.fillStyle='white';g.fillRect(0,0,el.width,el.height);g.drawImage(image,0,0,el.width,el.height);
  image.close();
  return encode(el);
}

export function Picture({src,label}:{src:string;label:string}){
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    let alive=true;
    void bitmap(src).then(img=>{
      const el=ref.current;
      if(alive&&el){
        el.width=img.width;el.height=img.height;
        el.getContext('2d')!.drawImage(img,0,0);
      }
      img.close();
    }).catch(()=>{if(ref.current)ref.current.setAttribute('aria-label','Image unavailable')});
    return ()=>{alive=false};
  },[src]);
  return <canvas ref={ref} role="img" aria-label={label}/>;
}
export function Annotate({src,onChange}:{src:string;onChange:(s:string)=>void}){
  const [tool,choose]=useState('Arrow');
  const [undo,U]=useState<string[]>([]),[redo,R]=useState<string[]>([]);
  const [error,E]=useState('');
  const from=useRef<[number,number]|null>(null);
  const overlay=useRef<HTMLCanvasElement>(null);
  const point=(el:HTMLCanvasElement,e:PointerEvent)=>{
    const rect=el.getBoundingClientRect();
    return [Math.max(0,Math.min(el.width,(e.clientX-rect.left)*el.width/rect.width)),
      Math.max(0,Math.min(el.height,(e.clientY-rect.top)*el.height/rect.height))] as [number,number];
  };
  function paint(e:PointerEvent){
    const el=overlay.current!;
    if(!from.current)return;
    const [x,y]=from.current,[a,b]=point(el,e);
    const g=el.getContext('2d')!,w=Math.max(2,el.width/220);
    g.clearRect(0,0,el.width,el.height);
    g.strokeStyle=tool==='Crop'?'#009cde':'#d40045';g.lineWidth=w;
    if(tool==='Arrow'){
      const angle=Math.atan2(b-y,a-x);
      g.beginPath();g.moveTo(x,y);g.lineTo(a,b);
      for(const t of [angle-.5,angle+.5]){g.moveTo(a,b);g.lineTo(a-5*w*Math.cos(t),b-5*w*Math.sin(t))}
      g.stroke();
    }else if(tool==='Highlight'){g.fillStyle='rgba(255,218,0,.45)';g.fillRect(x,y,a-x,b-y)}
    else g.strokeRect(x,y,a-x,b-y);
  }
  function commit(el:HTMLCanvasElement){
    try{const data=encode(el);U([...undo.slice(-9),src]);R([]);onChange(data);E('')}
    catch{E('Choose a smaller picture.')}
  }
  return <div class="stack tight">
    <div class="row">{['Arrow','Rectangle','Highlight','Crop'].map(t=><button type="button" aria-pressed={t===tool} onClick={()=>choose(t)}>{t}</button>)}
      <button type="button" disabled={!undo.length} onClick={()=>{R([...redo,src]);onChange(undo.at(-1)!);U(undo.slice(0,-1))}}>Undo</button>
      <button type="button" disabled={!redo.length} onClick={()=>{U([...undo,src]);onChange(redo.at(-1)!);R(redo.slice(0,-1))}}>Redo</button>
      <button type="button" onClick={()=>{
        const img=overlay.current!.previousElementSibling as HTMLCanvasElement;
        const input=prompt('Width in pixels (64–1600)',String(img.width));if(!input)return;
        const width=Number(input),height=Math.round(img.height*width/img.width);
        if(!Number.isInteger(width)||width<64||width>1600||height>3200||!height)return E('Choose a width of 64–1600 pixels and a height up to 3200.');
        const el=canvas(width,height);el.getContext('2d')!.drawImage(img,0,0,width,height);commit(el);
      }}>Resize pixels</button>
    </div>
    <small>Drag on the picture to {tool==='Crop'?'keep the selected area':'add a mark'}.</small>
    <div class="hw-image"><Picture src={src} label="Homework picture"/>
      <canvas ref={overlay} aria-label="Draw on picture" onPointerDown={e=>{
        const el=e.currentTarget,img=el.previousElementSibling as HTMLCanvasElement;
        el.width=img.width;el.height=img.height;el.setPointerCapture(e.pointerId);from.current=point(el,e);
      }} onPointerMove={paint} onPointerCancel={()=>{from.current=null;overlay.current!.width=1}}
        onPointerUp={e=>{
          if(!from.current)return;
          paint(e);
          const el=e.currentTarget,img=el.previousElementSibling as HTMLCanvasElement;
          const [x,y]=from.current,[a,b]=point(el,e);from.current=null;
          const w=Math.abs(a-x),h=Math.abs(b-y);
          if(Math.max(w,h)>5&&(tool!=='Crop'||Math.min(w,h)>5)){
            const crop=tool==='Crop',result=canvas(crop?w:el.width,crop?h:el.height);
            const g=result.getContext('2d')!;
            g.drawImage(img,crop?-Math.min(a,x):0,crop?-Math.min(b,y):0);
            if(!crop)g.drawImage(el,0,0);
            commit(result);
          }
          el.width=1;
        }}/>
    </div>
    {error&&<p role="alert">{error}</p>}
  </div>
}

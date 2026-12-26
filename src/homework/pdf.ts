import { lessonName, type Draft, type Course } from './model';

export type Sheet={image:string;background:string;textLayer:string;links:{url:string;y:number;bottom:number}[]};
export async function bitmap(data:string){
  const raw=atob(data.slice(data.indexOf(',')+1));
  return createImageBitmap(new Blob([Uint8Array.from(raw,c=>c.charCodeAt(0))],{type:'image/jpeg'}));
}
export function canvas(w:number,h:number){
  const el=document.createElement('canvas');
  el.width=w;el.height=h;
  return el;
}
const blue='#00426a',sky='#009cde',berry='#a50050',lime='#c4d600';
// Limit horizontal compression to about 77% for Courier at 27 px.
export const codeColumns=80;
export function codeLines(source:string){
  return source.split(/\r?\n/).flatMap(line=>{
    const chars=Array.from(line),rows:string[]=[];
    for(let i=0;i<chars.length;i+=codeColumns)rows.push(chars.slice(i,i+codeColumns).join(''));
    return rows.length?rows:[''];
  });
}
export async function renderPages(course:Course,d:Draft){
  const logo=new Image();
  logo.src='/logiscool.svg';
  await logo.decode();
  const el=canvas(1240,1754),g=el.getContext('2d')!;
  const sheets:Sheet[]=[];
  let textLayer='';
  const previewText:(()=>void)[]=[];
  let links:Sheet['links']=[],y=0,thumb='',task=0;
  function rect(x:number,y:number,w:number,h:number,color:string){
    g.fillStyle=color;g.fillRect(x,y,w,h);
  }
  function text(s:string,x:number,top:number,font:string,color=blue,w=1060){
    if(!s.trim())return;
    g.font=font;
    const paint=()=>{
      g.fillStyle=color;g.font=font;g.textBaseline='top';g.fillText(s,x,top,w);
    };
    // Standard PDF fonts cover Western text. Keep browser shaping for other
    // scripts and supply the original Unicode string to ActualText readers.
    const latin=s.replace(/–/g,'\x96').replace(/—/g,'\x97').replace(/’/g,'\x92');
    const native=/^[ -~\x92\x96\x97\xa0-\xff]+$/.test(latin);
    if(native)previewText.push(paint);else paint();
    const hex=Array.from({length:s.length},(_,i)=>s.charCodeAt(i).toString(16).padStart(4,'0')).join('');
    const fallback=latin.replace(/[()\\]|[^ -~]/g,c=>c.charCodeAt(0)>126
      ? '\\'+Math.min(255,c.charCodeAt(0)).toString(8).padStart(3,'0') : '\\'+c);
    const size=Number(/(\d+)px/.exec(font)?.[1]??30);
    const face=font.includes('mono')?4:font.startsWith('bold')?2:font.startsWith('italic')?3:1;
    const scale=Math.min(1,w/Math.max(1,face===4?s.length*size*.6:g.measureText(s).width));
    const rgb=[1,3,5].map(i=>(parseInt(color.slice(i,i+2),16)/255).toFixed(3)).join(' ');
    textLayer+='/Span << /ActualText <FEFF'+hex+'> >> BDC BT '+rgb+' rg /F'+face+' '+(size*.48).toFixed(2)+
      ' Tf '+(native?0:3)+' Tr '+(100*scale).toFixed(2)+' Tz '+(x*.48).toFixed(2)+' '+(841.89-(top+.81*size)*.48).toFixed(2)+
      ' Td ('+fallback+') Tj ET EMC\n';
  }
  function header(){
    rect(0,0,1240,1754,'white');
    if(sheets.length){
      rect(82,52,1076,5,sky);
      rect(970,52,188,5,lime);
      y=85;
      return;
    }
    g.drawImage(logo,82,54,252,70);
    text('HOMEWORK',925,64,'bold 34px Arial',sky);
    text(course.name+'   /   '+lessonName(d.lesson),82,156,'bold 27px Arial');
    y=207;
    for(const line of wrap(d.title,'bold 48px Arial',1060)){
      text(line,82,y,'bold 48px Arial');y+=56;
    }
    rect(82,y+17,1076,6,sky);rect(970,y+17,188,6,lime);
    y+=65;
  }
  function finish(){
    rect(82,1640,1076,2,'#d7e8f0');
    text(wrap(d.title,'24px Arial',850).length>1?lessonName(d.lesson):d.title,82,1668,'24px Arial',blue,850);
    text('Page '+(sheets.length+1),1030,1668,'24px Arial');
    const background=el.toDataURL('image/jpeg',.91);
    for(const paint of previewText.splice(0))paint();
    if(!sheets.length){
      const small=canvas(280,396);
      small.getContext('2d')!.drawImage(el,0,0,280,396);
      thumb=small.toDataURL('image/jpeg',.8);
    }
    sheets.push({image:el.toDataURL('image/jpeg',.91),background,links,textLayer});
    textLayer='';
    links=[];
    if(sheets.length>40)throw Error('Please shorten the homework to 40 pages or fewer.');
  }
  function room(h:number){if(y+h>1604){finish();header()}}
  function wrap(value:string,font:string,width:number){
    g.font=font;
    const lines:string[]=[];
    for(const line of value.split('\n')){
      let s='';
      for(const word of line.split(/(\s+)/)){
        if(s&&g.measureText(s+word).width>width){lines.push(s);s=''}
        for(const char of word){
          if(g.measureText(s+char).width>width){lines.push(s);s=''}
          s+=char;
        }
      }
      lines.push(s);
    }
    return lines;
  }
  header();
  for(const b of d.blocks){
    if(b.kind==='Picture'&&b.image){
      const img=await bitmap(b.image);
      const caption=b.text?wrap(b.text,'italic 25px Arial',1040):[];
      const padding=Math.min(caption.length*33,380)+36;
      const maxHeight=Math.min(580,img.height*1050/img.width,img.height*2)*(b.printSize??100)/100;
      const remaining=1604-y-padding;
      const h=remaining>=maxHeight*.8?Math.min(remaining,maxHeight):maxHeight;
      const w=img.width*h/img.height;
      room(h+padding);
      g.drawImage(img,(1240-w)/2,y,w,h);img.close();y+=h+16;
      for(const line of caption){room(34);text(line,92,y,'italic 25px Arial','#515b64');y+=33}
      y+=18;continue;
    }
    const isTask=b.kind==='Task',extra=b.kind==='Extra challenge',code=b.kind==='Code',link=b.kind==='Link';
    const label=isTask?'Task '+(++task)+(b.title?'   '+b.title:''):extra?'★  Extra challenge':b.kind==='Text'?'':b.kind;
    const font=code?'27px monospace':'30px Arial';
    const lines=code?codeLines(b.text):wrap(b.text,font,995);
    const heading=wrap(label,'bold 32px Arial',990);
    const [fill,accent]=b.kind==='Important note'?['#fff1ed','#a33118']:
      b.kind==='Hint'?['#fff8dd','#805300']:
      b.kind==='Expected result'?['#e6f8ef','#08704a']:
      link?['#f3eeff','#5032a1']:extra?['#fff1f7',berry]:
      code?['#f0f3f7','#37455e']:['#eff9ff',sky];
    const color=link?accent:blue;
    while(lines.length){
      const top=label?84+(heading.length-1)*38:20;
      const needed=top+lines.length*42+20;
      room(needed<=1276?needed:top+84);
      const chunk=lines.splice(0,Math.floor((1604-y-top-20)/42));
      const height=top+chunk.length*42+20;
      if(label){
        rect(82,y,1076,height,fill);
        rect(82,y,9,height,accent);
        heading.forEach((line,i)=>text(line,120,y+24+i*38,'bold 32px Arial',isTask?blue:accent,990));
      }
      if(link)links.push({url:b.text,y,bottom:y+height});
      y+=top;
      for(const line of chunk){
        text(line,label?120:82,y,font,color,995);
        if(link)rect(120,y+33,Math.min(995,g.measureText(line).width),2,accent);
        y+=42;
      }
      y+=label?34:12;
    }
  }
  finish();
  return {sheets,thumb};
}

// A4 PDF with one JPEG per page. Byte offsets include binary streams; links remain clickable.
export function makePdf(pages:Sheet[]){
  const parts:BlobPart[]=[],offsets:number[]=[0];
  let length=0;
  const add=(s:string)=>{const bytes=new TextEncoder().encode(s);parts.push(bytes);length+=bytes.length};
  const object=(id:number,body:string)=>{offsets[id]=length;add(id+' 0 obj\n'+body+'\nendobj\n')};
  add('%PDF-1.4\n');
  object(1,'<< /Type /Catalog /Pages 2 0 R >>');
  object(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(i*3+3)+' 0 R').join(' ')+'] >>');
  const fonts=['Helvetica','Helvetica-Bold','Helvetica-Oblique','Courier'].map((name,i)=>
    '/F'+(i+1)+' << /Type /Font /Subtype /Type1 /Encoding /WinAnsiEncoding /BaseFont /'+name+' >>').join(' ');
  pages.forEach(({background,links,textLayer},i)=>{
    const id=i*3+3;
    const ann=links.map(l=>{
      const url=Array.from(new TextEncoder().encode(new URL(l.url).href),b=>b.toString(16).padStart(2,'0')).join('');
      return '<< /Type /Annot /Subtype /Link /Rect [39 '+(842-l.bottom*.48)+' 556 '+(842-l.y*.48)+'] /Border [0 0 0] /A << /S /URI /URI <'+url+'> >> >>';
    });
    object(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Annots ['+ann.join(' ')+'] /Resources << /Font << '+fonts+' >> /XObject << /Im '+(id+2)+' 0 R >> >> /Contents '+(id+1)+' 0 R >>');
    const ops='q 595.28 0 0 841.89 0 0 cm /Im Do Q\n'+textLayer;
    object(id+1,'<< /Length '+ops.length+' >>\nstream\n'+ops+'\nendstream');
    const bytes=Uint8Array.from(atob(background.split(',')[1]!),c=>c.charCodeAt(0));
    offsets[id+2]=length;
    add((id+2)+' 0 obj\n<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream\n');
    parts.push(bytes);length+=bytes.length;add('\nendstream\nendobj\n');
  });
  const start=length;
  add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
  for(const n of offsets.slice(1))add(String(n).padStart(10,'0')+' 00000 n \n');
  add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF');
  return new Blob(parts,{type:'application/pdf'});
}

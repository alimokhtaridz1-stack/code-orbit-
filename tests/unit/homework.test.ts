import { expect, it } from 'vitest';
import { catalog, validDraft, filename, validCatalog } from '../../src/homework/model';
import { codeLines } from '../../src/homework/pdf';

it('preserves Python punctuation and indentation and bounds printed line lengths',()=>{
  const source='    print("C:\\temp")';
  expect(codeLines('if ready:\n'+source)).toEqual(['if ready:',source]);
  const long='X'.repeat(3500);
  const rows=codeLines(long);
  expect(rows.join('')).toBe(long);
  expect(rows.every(row=>row.length<=80)).toBe(true);
});

it('keeps separate courses with the same code and all 745 lessons', () => {
  expect(catalog).toHaveLength(45);
  expect(catalog.reduce((n,c)=>n+c.lessons.length,0)).toBe(745);
  expect(validCatalog(catalog)).toBe(true);
  expect(validCatalog([...catalog,catalog[0]])).toBe(false);
  expect(catalog.filter(c=>c.name.startsWith('161 '))).toHaveLength(2);
});
it('limits links to web addresses and names downloads consistently',()=>{
  const course=catalog.find(c=>c.name.startsWith('312 '))!;
  expect(filename(course,2,'Space Adventure')).toBe('312_Lesson_02_Space_Adventure.pdf');
  const d={title:'Test',course:course.id,lesson:2,blocks:[{kind:'Task',text:'Build it',title:'Game'}]};
  expect(validDraft(d,catalog)).toBe(true);
  const picture={kind:'Picture',text:'',image:'data:image/jpeg;base64,/9j/AAAA'};
  for(const printSize of [50,75,100])expect(validDraft({...d,blocks:[{...picture,printSize}]},catalog)).toBe(true);
  for(const printSize of [-1,0,55,110,'75'])expect(validDraft({...d,blocks:[{...picture,printSize}]},catalog)).toBe(false);
  expect(validDraft({...d,blocks:[{...d.blocks[0],printSize:75}]},catalog)).toBe(false);
  expect(validDraft({...d,lesson:99},catalog)).toBe(false);
  expect(validDraft({...d,blocks:[...d.blocks,{kind:'Link',text:'javascript:alert(1)'}]},catalog)).toBe(false);
});

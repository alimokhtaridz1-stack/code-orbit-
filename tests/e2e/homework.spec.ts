import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { seedTeacher,signInAs } from './helpers';

test('publish, preview, duplicate and restore homework',async({page,browser},info)=>{
  test.setTimeout(300000);
  page.setDefaultTimeout(35000);
  page.on('pageerror',error=>console.log(error.message));
  page.on('dialog',async dialog=>{await dialog.accept()});
  const title='Orbit '+info.project.name+' '+Date.now();
  const button=(name:string,p=page)=>p.getByRole('button',{name,exact:true});
  const enter=async(p:Page,who:string)=>{
    const user=await signInAs(p,{email:who+Date.now()+'@example.com',name:who});
    await seedTeacher({...user,name:who});
    await p.reload();
    await p.getByRole('link',{name:'Homework',exact:true}).click();
    await expect(p.getByRole('searchbox')).toBeVisible({timeout:60000});
    await p.getByLabel('Choose a course').selectOption('2-312');
  };
  await enter(page,'Comet');
  await page.getByRole('combobox',{name:'Lesson',exact:true}).selectOption('2');
  await button('+ Add homework').click();
  await expect(page).toHaveTitle(/Homework/);
  await expect(page.getByText(/Approved trainers/)).toBeVisible();
  await button('Preview PDF').click();
  await expect(page.getByLabel('Homework title')).toBeFocused();
  await page.getByLabel('Homework title').fill(title);
  if(info.project.name==='desktop'){
    for(const [width,height] of [[1920,1080],[1366,768],[1024,600],[768,1024],[390,844],[360,800]] as const){
      await page.setViewportSize({width,height});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await page.screenshot({path:info.outputPath('editor-'+width+'.png')});
    }
    await page.setViewportSize({width:1280,height:900});
  }
  await page.getByLabel('Introduction text').fill('Make your game more fun.');
  await page.getByLabel('Task 1 text').fill('Add a new ball.');
  await page.locator('section').filter({has:page.getByLabel('Task 1 text')}).getByRole('button',{name:'Remove',exact:true}).click();
  await button('Undo removal').click();
  await expect(page.getByLabel('Task 1 text')).toHaveValue('Add a new ball.');
  await button('+ Expected result').click();
  await page.getByLabel('Expected result text').fill('A playable game.');
  await button('+ Task').click();
  await page.getByLabel('Task 2 text').fill('Change its speed.');
  const headings = await page.getByRole('heading',{level:3}).allTextContents();
  expect(headings.indexOf('Task 2')).toBeLessThan(headings.indexOf('Extra challenge'));
  await page.getByLabel('Insert after Task 1').selectOption('Hint');
  await page.getByLabel('Hint text').fill('Try a small number.');
  await button('+ Important note').click();
  await page.getByLabel('Important note text').fill('Save your work.');
  await button('+ Link').click();
  await page.getByLabel('Link text').fill('invalid');
  await button('Preview PDF').click();
  await expect(page.getByLabel('Link text')).toBeFocused();
  await page.getByLabel('Link text').fill('https://www.logiscool.com/');
  await button('+ Code').click();
  await page.getByLabel('Code text').fill([
    'secret = 7', 'guess = int(input("Enter a number: "))', '', 'if guess == secret:',
    '    print("Correct!")', 'elif guess < secret:', '    print("Too low!")', 'else:',
    '    print("Too high!")', '', 'for i in range(5):', '    print(i)', 'print("C:\\temp")',
  ].join('\n'));
  await button('+ Picture').click();
  const png=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=600;c.height=350;
    const g=c.getContext('2d')!;g.fillStyle='#009cde';g.fillRect(0,0,600,350);
    return c.toDataURL().split(',')[1]!;
  });
  await page.getByLabel('Caption').evaluate((el,data)=>{
    const transfer=new DataTransfer();
    transfer.items.add(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'ball.png',{type:'image/png'}));
    el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true}));
  },png);
  await expect(page.getByLabel('Caption')).toHaveCount(1);
  await expect(button('Arrow')).toBeVisible();
  await page.getByLabel('Print size').selectOption('75');
  await page.getByLabel('Caption').fill('The game screen');
  await page.getByLabel('Extra challenge text').fill('Speed up the game. '.repeat(100));
  await button('Preview PDF').click();
  await expect(page.getByRole('img',{name:'Page 2'})).toBeVisible({timeout:60000});
  const wait=page.waitForEvent('download');
  await button('Download PDF').click();
  const download=await wait;
  expect(download.suggestedFilename()).toContain('312_Lesson_02_');
  const pdf=(await readFile(await download.path())).toString('latin1');
  await download.saveAs(info.outputPath('homework.pdf'));
  expect(pdf.match(/\(HOMEWORK\)/g)).toHaveLength(1);
  expect(pdf).toContain('/Subtype /Link');
  expect(pdf).toContain('/ActualText');
  expect(pdf).not.toContain('g.fillText');
  expect(pdf).toContain('    print\\(i\\)');
  expect(pdf).toContain('/Courier');
  expect(pdf).not.toContain('Comet');
  expect(pdf.slice(Number(pdf.split('startxref\n')[1]!.split('\n')[0]),Number(pdf.split('startxref\n')[1]!.split('\n')[0])+4)).toBe('xref');
  await page.screenshot({path:info.outputPath('preview.png'),fullPage:true});
  await button('Back to editor').click();
  await button('Save homework').click();
  await expect(page.getByText('Homework saved.')).toBeVisible({timeout:40000});
  await page.getByRole('searchbox').fill(title);
  await page.reload();
  await expect(page.getByRole('searchbox')).toHaveValue(title,{timeout:40000});
  await expect(page.getByLabel('Choose a course')).toHaveValue('2-312');
  await expect(page.getByRole('combobox',{name:'Lesson',exact:true})).toHaveValue('2');
  await expect(page.getByRole('searchbox')).toBeVisible({timeout:40000});
  await page.getByRole('searchbox').fill('Lesson 2');
  await expect(page.getByText(title,{exact:true})).toBeVisible();
  await page.getByRole('searchbox').fill(title);
  await expect(page.getByText('By Comet')).toBeVisible();
  await expect(page.getByRole('img',{name:title+' first page'})).toBeVisible({timeout:40000});
  await page.screenshot({path:info.outputPath('library.png'),fullPage:true});
  await button('Preview').click();
  await expect(page.getByRole('img',{name:'Page 2'})).toBeVisible({timeout:60000});
  await button('Back to library').click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const ctx=await browser.newContext();
  const other=await ctx.newPage();
  other.setDefaultTimeout(35000);
  other.on('pageerror',error=>console.log(error.message));
  await enter(other,'Moon');
  await other.getByRole('searchbox').fill(title);
  await expect(button('Edit',other)).toHaveCount(0);
  await button('Duplicate',other).click();
  await other.getByLabel('Homework title').waitFor({timeout:60000});
  await expect(other.getByLabel('Homework title')).toHaveValue('Copy of '+title);
  await other.getByLabel('Homework title').fill(title+' copy');
  await other.getByRole('combobox',{name:'Lesson',exact:true}).selectOption('3');
  await button('Save homework',other).click();
  await expect(other.getByRole('searchbox')).toBeVisible({timeout:40000});
  await ctx.close();

  await button('Delete').click();
  await expect(button('Delete')).toHaveCount(0);
  await button('Recycle bin').click();
  await page.getByRole('searchbox').fill('Lesson 2');
  await expect(page.getByText(title,{exact:true})).toBeVisible();
  await page.getByRole('searchbox').fill(title);
  await button('Restore').click();
  await expect(button('Restore')).toHaveCount(0);
  await button('Back to library').click();
  await page.getByRole('searchbox').fill('Lesson 2');
  await expect(page.getByText(title,{exact:true})).toBeVisible();
  await page.getByRole('searchbox').fill(title);
  await expect(page.getByText('By Moon')).toBeVisible();
  await expect(page.getByText('By Comet')).toBeVisible();
});

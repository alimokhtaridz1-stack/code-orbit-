import {test,expect} from '@playwright/test';
import {seedTeacher,signInAs} from './helpers';

test('course cards, image annotation and unsaved changes',async({page},info)=>{
  test.setTimeout(280000);
  const trainer=await signInAs(page,{email:'example-'+Date.now()+'@example.com',name:'Alex'});
  await seedTeacher({...trainer,name:'Alex'});
  await page.reload();
  await page.getByRole('link',{name:'Homework',exact:true}).click();
  const course=page.getByLabel('Choose a course');
  await course.waitFor({timeout:60000});
  await course.selectOption('2-312');
  const btn=(name:string)=>page.getByRole('button',{name,exact:true});
  const examples=[
    ['Space Rescue','Steer a rocket through a field of moving planets.','Set the scene','Choose a space background. Add a rocket on the left and three planets on the right.','Give each planet a different speed. Reset it on the right when it reaches the left edge.','Make the rocket flash when it touches a planet.'],
    ['Moon Bounce','Build a game where the ball falls more slowly on the Moon.','Add gravity','Give the ball a vertical speed. Reduce its speed a little on every tick.','Reverse the vertical speed when the ball reaches the floor. Make each bounce smaller.','Add a key that switches gravity between Earth and the Moon.'],
    ['Meteor Dash','Help a spaceship dodge falling meteors.','Place the spaceship','Put the spaceship near the bottom. Use the arrow keys to move left and right.','Drop three meteors from different starting points. Move each one back to the top when it reaches the bottom.','Award one point for every meteor that passes the ship.'],
  ] as const;
  for(const [i,[title,mission,first,task,next,extra]] of examples.entries()){
    await page.getByLabel('Lesson',{exact:true}).selectOption('2');
    await btn('+ Add homework').click();
    await page.getByLabel('Homework title').fill(title);
    await page.getByLabel('Introduction text').fill(mission);
    await page.getByLabel('Task title').fill(first);
    await page.getByLabel('Task 1 text').fill(task);
    await page.getByLabel('Extra challenge text').fill(extra);
    if(i===0){
      page.once('dialog',dialog=>dialog.dismiss());
      await btn('Cancel').click();
      await expect(page.getByLabel('Homework title')).toHaveValue(title);
      await btn('+ Picture').click();
      const example=await page.evaluate(()=>{
        const c=document.createElement('canvas');c.width=960;c.height=260;
        const g=c.getContext('2d')!;
        g.fillStyle='#132550';g.fillRect(0,0,960,260);
        for(let n=1;n<90;n++){g.fillStyle='#8cd5ff';g.fillRect(n*257%960,n*101%260,3,3)}
        for(const [x,y,r,color] of [[530,80,36,'#ff8960'],[695,181,49,'#42cde2'],[843,62,26,'#fed87c']] as const){
          g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
          g.strokeStyle='#ffffff66';g.lineWidth=4;g.beginPath();g.ellipse(x,y,r*1.36,r*.27,-.36,0,Math.PI*2);g.stroke();
        }
        g.fillStyle='#ff8350';g.fillRect(86,119,55,20);
        g.fillStyle='white';g.beginPath();g.moveTo(121,85);g.lineTo(247,130);g.lineTo(121,175);g.lineTo(150,130);g.fill();
        return c.toDataURL().split(',')[1]!;
      });
      await page.getByLabel('Upload picture').setInputFiles({name:'space.png',mimeType:'image/png',buffer:Buffer.from(example,'base64')});
      await btn('Move Picture up').click();
      const picture=page.getByLabel('Draw on picture');
      await picture.scrollIntoViewIfNeeded();
      await expect(page.getByRole('img',{name:'Homework picture'})).toHaveAttribute('width','960');
      const box=(await picture.boundingBox())!;
      await page.mouse.move(box.x+box.width*.3,box.y+box.height*.5);
      await page.mouse.down();
      await page.mouse.move(box.x+box.width*.45,box.y+box.height*.5);
      await page.mouse.up();
      await btn('Undo').click();
      await btn('Redo').click();
      await page.getByLabel('Caption').fill('Fly between the planets without touching them.');
    }
    await btn('+ Task').click();
    await page.getByLabel('Task title').last().fill('Make it move');
    await page.getByLabel('Task 2 text').fill(next);
    await btn('Move Task 2 up').click();
    if(i===0){
      await btn('Preview PDF').click();
      await expect(btn('Back to editor')).toBeVisible();
      await expect(btn('Undo')).toHaveCount(0);
      const file=page.waitForEvent('download');
      await btn('Download PDF').click();
      const pdf=await file;
      await pdf.saveAs(info.outputPath(pdf.suggestedFilename()));
      await btn('Back to editor').click();
      await expect(btn('Undo')).toBeEnabled();
    }
    await btn('Save homework').click();
    await course.waitFor({timeout:60000});
  }
  await page.getByLabel('Lesson',{exact:true}).selectOption('2');
  for(const [title] of examples){
    await page.getByRole('button',{name:'Preview '+title,exact:true}).first().scrollIntoViewIfNeeded();
    await expect(page.getByRole('img',{name:title+' first page'}).first()).toBeVisible({timeout:30000});
  }
  await page.screenshot({path:info.outputPath('course.png'),fullPage:true});
});

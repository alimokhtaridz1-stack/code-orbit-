import {test,expect} from '@playwright/test';
import {seedOwner,seedTeacher} from './helpers';
import {catalog} from '../../src/homework/model';

test('homework permissions and restore isolation',async({request,page},info)=>{
  test.skip(info.project.name!=='desktop','API permissions are viewport independent');
  test.setTimeout(180000);
  const auth=async(name:string)=>{
    const email=name+Date.now()+'@example.com';
    const profile=JSON.stringify({sub:email,email,email_verified:true,name});
    const res=await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo',{
      data:{postBody:'id_token='+encodeURIComponent(profile)+'&providerId=google.com',requestUri:'http://localhost',returnSecureToken:true}
    });
    const {localId,idToken}=await res.json() as {localId:string;idToken:string};
    return {uid:localId,token:idToken,name,email};
  };
  const call=async(token:string,action:string,args:Record<string,unknown>={})=>{
    const res=await request.post('http://127.0.0.1:5001/demo-code-orbit/europe-west1/homework',{
      data:{data:{action,...args}},headers:token?{Authorization:'Bearer '+token}:{},timeout:60000
    });
    return await res.json() as {result?:unknown;error?:{status:string}};
  };
  const a=await auth('Aster'),b=await auth('Birch'),owner=await auth('Owner');
  expect((await call('','list')).error?.status).toBe('PERMISSION_DENIED');
  expect((await call(a.token,'list')).error?.status).toBe('PERMISSION_DENIED');
  await seedTeacher(a);await seedTeacher(b);await seedOwner(owner.uid);
  const library=async(token:string)=>(await call(token,'list')).result as {revision:string;items:{id:string;version:string}[]};
  const revision=(await library(owner.token)).revision;
  expect((await call(a.token,'catalog',{courses:catalog,revision})).error?.status).toBe('PERMISSION_DENIED');
  const draft={title:'Private test',course:catalog[0]!.id,lesson:1,blocks:[{kind:'Task',text:'Create a game.'}]};
  const thumb=await page.evaluate(()=>document.createElement('canvas').toDataURL('image/jpeg'));
  const id=(await call(a.token,'save',{draft,thumb})).result;
  expect(typeof id).toBe('string');
  const version=(await library(b.token)).items.find(i=>i.id===id)!.version;
  const ref={id,version};
  expect((await call(b.token,'load',ref)).result).toEqual(draft);
  expect((await call(b.token,'save',{...ref,draft,thumb})).error?.status).toBe('PERMISSION_DENIED');
  expect((await call(b.token,'trash',ref)).error?.status).toBe('PERMISSION_DENIED');
  expect((await call(owner.token,'catalog',{courses:catalog.slice(1),revision})).error?.status).toBe('FAILED_PRECONDITION');
  expect((await call(owner.token,'trash',ref)).result).toBe(true);
  expect((await call(b.token,'load',ref)).error?.status).toBe('PERMISSION_DENIED');
  expect((await call(b.token,'restore',ref)).error?.status).toBe('PERMISSION_DENIED');
  expect((await call(a.token,'restore',ref)).result).toBe(true);
  const direct=await request.get('http://127.0.0.1:9199/v0/b/demo-code-orbit.firebasestorage.app/o/homework%2F'+version+'.json?alt=media');
  expect([401,403]).toContain(direct.status());
  expect((await call(a.token,'trash',ref)).result).toBe(true);
});

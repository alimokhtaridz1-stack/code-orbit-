import {teacherCall} from './teacherCode';
export type * from '../quiz/classes';
export async function classes<T>(action:string,fields:Record<string,unknown>={}):Promise<T>{
  return await teacherCall('classroom',{action,...fields}) as T;
}
export function classLink(code:string){return new URL('/?class='+code,location.origin).href}

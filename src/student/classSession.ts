export type Session={code:string;nickname:string;username:string;quiz:string;details?:unknown};
export const storageKey='class-attempt';
export function remember(current?:Session){
  try{
    if(current)sessionStorage.setItem(storageKey,JSON.stringify(current));
    else sessionStorage.removeItem(storageKey);
  }catch{/* A blocked store only disables resume. */}
}
export function tabStore(){try{return window.sessionStorage}catch{return null}}

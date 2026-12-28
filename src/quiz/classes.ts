export type Branch={id:string;name:string;semester:number;round:number};
export type Group={id:string;name:string;branch:string;course:string;day:string;time:string;code:string;semester:number;archived:boolean;count:number};
export type Activity={id:string;name:string;practice:boolean;open:boolean;count:number};
export type Row={nickname:string;stars:number};
export type ClassInfo={group:Group;branch:Branch;quizzes:Activity[];rows:Row[];nickname?:string;students?:{username:string;nickname:string}[];taken?:boolean};
export type Library={branches:Branch[];groups:Group[]};

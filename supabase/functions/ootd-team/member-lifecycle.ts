export type TeamUser={id:string;email?:string;app_metadata?:Record<string,unknown>;email_confirmed_at?:string|null};
export function isRemoved(u:TeamUser){return u.app_metadata?.team_removed===true;}
export function isManagedContributor(u:TeamUser,ownerId:string,ownerEmail:string){
 return u.id!==ownerId&&!!u.email&&u.email.toLowerCase()!==ownerEmail.toLowerCase()&&['admin','disabled_admin'].includes(String(u.app_metadata?.role));
}
export function canRestore(u:TeamUser,ownerId:string,ownerEmail:string){
 return isManagedContributor(u,ownerId,ownerEmail)&&isRemoved(u)&&u.app_metadata?.role==='disabled_admin';
}
export function canResend(u:TeamUser,ownerId:string,ownerEmail:string){
 return isManagedContributor(u,ownerId,ownerEmail)&&!isRemoved(u)&&u.app_metadata?.role==='admin'&&!u.email_confirmed_at;
}
export function isListed(u:TeamUser){return !isRemoved(u)&&['admin','disabled_admin'].includes(String(u.app_metadata?.role));}
export function invitationLink(hash:unknown){
 if(typeof hash!=='string'||!hash.trim()||hash.length>1024)throw Error('Undangan gagal dibuat.');
 return 'https://studio.ootd.web.id/#aktivasi='+encodeURIComponent(hash);
}

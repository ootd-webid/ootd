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

export function canManuallyActivate(u:TeamUser&{banned_until?:string|null;last_sign_in_at?:string|null},ownerId:string,ownerEmail:string,now=Date.now()){
 // Initial activation only, never password reset, restore or unban.
 return canResend(u,ownerId,ownerEmail)&&!u.last_sign_in_at&&(!u.banned_until||Date.parse(u.banned_until)<=now);
}
export function validInitialPassword(value:unknown):value is string{
 return typeof value==='string'&&value.length>=8&&new TextEncoder().encode(value).length<=72&&value.trim().length>=8&&!/[\u0000-\u001f\u007f]/.test(value);
}

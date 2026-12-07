// Only the dedicated first-party callback route may supply a provider authorization code.
// Keep it in module memory; scrub the URL before rendering or making Studio API calls.
type Callback={code:string;state:string}|{cancelled:true};
export function parseSocialCallback(href:string):Callback|null{
 const u=new URL(href);
 if(u.origin!=='https://studio.ootd.web.id'||u.pathname!=='/integrasi/oauth/callback')return null;
 const code=u.searchParams.get('code'),state=u.searchParams.get('state');
 if(u.searchParams.has('error')||u.searchParams.has('error_reason')||u.searchParams.getAll('code').length!==1||u.searchParams.getAll('state').length!==1||!code||code.length>4096||/[\s\x00-\x1f]/.test(code)||!state||!/^[a-f0-9]{64}$/.test(state))return {cancelled:true};
 return {code,state};
}
let pending:Callback|null=null;
if(typeof window!=='undefined'){
 pending=parseSocialCallback(location.href);
 if(pending)history.replaceState(null,'','/?halaman=pengaturan&bagian=integrasi&masuk=1');
}
export function takeSocialCallback(){const result=pending;pending=null;return result;}
export function clearSocialCallback(){pending=null;}

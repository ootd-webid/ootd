import {recordEvent} from '../../../lib/metrics';
export async function POST(req:Request){
  const origin=req.headers.get('origin');
  if(origin!==new URL(req.url).origin&&origin!=='https://ootd.web.id')return new Response(null,{status:403,headers:{'Cache-Control':'no-store'}});
  await recordEvent(req,'visit',null);
  return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
}

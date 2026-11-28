import {recordEvent} from '../../../lib/metrics';
export async function POST(req:Request){
  if(req.headers.get('origin')!==new URL(req.url).origin)return new Response(null,{status:403});
  await recordEvent(req,'visit',null);return new Response(null,{status:204});
}

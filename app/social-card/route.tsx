import {ImageResponse} from 'next/og';
export const dynamic='force-static';
export function GET(){
  return new ImageResponse(<div style={{width:'100%',height:'100%',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',background:'#FBF8F2',color:'#000',border:'18px solid #DDD5C5'}}>
    <div style={{fontSize:112,fontWeight:700,letterSpacing:8}}>OOTD</div>
    <div style={{fontSize:30,color:'#2B2F6B',marginBottom:24}}>Fashion Recommendation</div>
    <div style={{fontSize:34}}>Outfit hari ini, sudah dipilihkan.</div>
    <div style={{fontSize:24,color:'#6B665C',marginTop:38}}>ootd.web.id</div>
  </div>,{width:1200,height:630});
}

import { requireAdmin } from '../../../lib/admin-auth';
export default async function Page() {
  const { sb } = await requireAdmin();
  const results = await Promise.all([
    sb.from('products').select('id,categories!inner(id)',{count:'exact',head:true}).eq('status','active').is('deleted_at',null).eq('categories.is_visible',true),
    sb.from('clicks').select('id',{count:'exact',head:true}).eq('is_bot',false),
    sb.from('outfit_sets').select('id',{count:'exact',head:true}).eq('status','active'),
  ]);
  return <><h1>Ringkasan</h1><p className="admin-subtitle">Fondasi pengelolaan etalase.</p><div className="stats">
    {['Produk tayang','Klik afiliasi','Outfit set tayang'].map((label,i)=><section key={label}><strong>{results[i].error?'—':results[i].count??0}</strong><p>{label}</p></section>)}
  </div></>;
}

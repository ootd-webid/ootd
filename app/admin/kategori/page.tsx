import { CategoryOrder } from './order';
import { requireAdmin } from '../../../lib/admin-auth';
import { saveCategory } from './actions';

type Category = { id: string; name: string; position: number; is_visible: boolean };
function CategoryForm({ category }: { category?: Category }) {
  return <form action={saveCategory} className="category-form">
    <input type="hidden" name="id" value={category?.id ?? ''}/>
    <label>Nama kategori<input name="name" required maxLength={100} defaultValue={category?.name}/></label>
    <label>Urutan<input type="number" name="position" required min={0} max={999999999} defaultValue={category?.position ?? 0}/></label>
    <label><input type="checkbox" name="visible" defaultChecked={category?.is_visible ?? true}/> Tampil di etalase</label>
    <button className="btn">{category ? 'Simpan kategori' : 'Tambah kategori'}</button>
  </form>;
}
export default async function Categories({ searchParams }: { searchParams: Promise<{ hasil?: string }> }) {
  const { sb } = await requireAdmin();
  const { data, error } = await sb.from('categories').select('id,name,position,is_visible').order('position').order('name').order('id');
  const { hasil } = await searchParams;
  return <><h1>Kategori</h1>
    {hasil === 'tersimpan' && <p role="status">Kategori disimpan.</p>}
    {hasil === 'gagal' && <p role="alert">Kategori gagal disimpan. Muat ulang dan coba lagi.</p>}
    {hasil === 'input' && <p role="alert">Isi nama kategori dan urutan berupa bilangan bulat positif atau nol.</p>}
    <section className="panel"><h2>Tambah kategori</h2><CategoryForm/></section>
    <div className="section-head"><h2>Daftar kategori</h2><span>{data?.length??0} kategori</span></div>
    {error ? <p role="alert">Daftar kategori gagal dimuat.</p> : <CategoryOrder ids={data.map(c=>c.id)}>{data.map(category =>
      <details key={category.id}><summary>{category.name} · {category.is_visible ? 'Tayang' : 'Tersembunyi'}</summary>
        <CategoryForm category={category}/></details>)}</CategoryOrder>}
  </>;
}

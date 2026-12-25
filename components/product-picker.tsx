import {useState} from 'react';
import type {Product} from '../lib/catalog-types';
import {Photo,currency} from './product-photo';

type Props = {
  products: Product[];
  label: string;
  onPick: (id: string) => void;
  disabled?: boolean;
  selected?: readonly string[];
  alwaysSearch?: boolean;
};

export function ProductPicker({products,label,onPick,disabled,selected,alwaysSearch}: Props) {
  const [query,setQuery] = useState('');
  const term = query.trim().toLocaleLowerCase('id');
  const matches = products.filter(p => p.name.toLocaleLowerCase('id').includes(term));

  return <section className="visual-picker" aria-label={label}>
    {(alwaysSearch || products.length > 4 || query) && <input type="search" placeholder="Cari produk"
      aria-label={'Cari produk untuk ' + label} value={query}
      onChange={event => setQuery(event.target.value)} />}
    {matches.length ? <div className="picker-grid">
      {matches.map(p => <button key={p.id} type="button" disabled={disabled}
        aria-label={label + ' ' + p.name} aria-pressed={selected?selected.includes(p.id):undefined} onClick={() => {setQuery(''); onPick(p.id);}}>
        <span className="picker-image"><Photo p={p} small />{selected?.includes(p.id)&&<span className="picker-selected" aria-hidden="true">✓</span>}</span>
        <span className="picker-name">{p.name}</span>
        <strong>{p.price > 0 ? currency(p.price) : 'Harga belum tersedia'}</strong>
        {p.status === 'soldout' && <small>Stok habis</small>}
      </button>)}
    </div> : <p role="status">{term ? 'Produk tidak ditemukan.' : 'Belum ada pilihan lain.'}</p>}
  </section>;
}

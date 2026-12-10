-- Only update reviewed marketplace-style titles that have not been edited since the audit.
update public.products as p
set name = edit.new_name
from (values
  ('midi-dress-wanita-rayon-adem-gamis-rayon-adem-bumil-busui-friendly-95093c82', 'MIDI DRESS WANITA RAYON ADEM / GAMIS RAYON ADEM BUMIL BUSUI FRIENDLY', 'Midi Dress Rayon untuk Ibu Hamil dan Menyusui'),
  ('mallvose-celana-pria-formal-bahan-premium-black-slimfit-ebec361c', 'MALLVOSE - Celana Pria Formal Bahan Premium Black Slimfit', 'Celana Formal Pria Mallvose Slim Fit Hitam'),
  ('celana-lavie-pants-kulot-palazzo-highwaist-panjang-wanita-d2747b4d', 'Celana Lavie Pants Kulot Palazzo Highwaist Panjang Wanita', 'Kulot Palazzo Lavie High Waist'),
  ('rok-panjang-wanita-luna-skirt-semi-a-line-79cabad5', 'Rok panjang wanita Luna Skirt semi A-line bahan bangalin', 'Luna Skirt Rok Panjang Semi A-Line Bangalin'),
  ('gamis-wanita-dina-5a6f600e', 'Gamis wanita DINA model dress', 'Gamis Wanita DINA')
) as edit(slug, old_name, new_name)
where p.slug = edit.slug and p.name = edit.old_name
  and p.status in ('active', 'soldout') and p.deleted_at is null;

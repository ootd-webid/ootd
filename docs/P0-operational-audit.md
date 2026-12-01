# P0 operational fixes
- Local keyword classification via existing authenticated/RLS category operations when AI requests fail; hidden categories are not automatically reenabled. Database/network failures still stop writes.
- Product edit, status, optimization, video and marketplace approval compare updated_at read by editor; media updates refresh version in parent. Legacy Next routes are separately addressed in P1.
- Production and Next home consume saved hero settings, retaining current visual text for untouched old defaults. Catalog cache v3 persists settings.
- Optimization menu passes marketplace suggestions to approval popup; retry clears old suggestions. Caption prefetch removed; copy still generates the next unique caption.
- Real admin credentials and marketplace retrieval are required for final acceptance. No RLS or privilege changes.

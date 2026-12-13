SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';
DO $guard$
BEGIN
 IF to_regclass('public.product_images_product_idx') IS NOT NULL THEN
  IF NOT EXISTS (
   SELECT 1 FROM pg_index d JOIN pg_index u ON u.indrelid=d.indrelid
   JOIN pg_class dc ON dc.oid=d.indexrelid JOIN pg_class uc ON uc.oid=u.indexrelid
   WHERE d.indexrelid='public.product_images_product_idx'::regclass
   AND u.indexrelid='public.product_images_unique_slot'::regclass
   AND d.indrelid='public.product_images'::regclass
   AND NOT d.indisunique AND u.indisunique AND d.indisvalid AND u.indisvalid AND d.indisready AND u.indisready
   AND d.indkey=u.indkey AND d.indclass=u.indclass AND d.indcollation=u.indcollation AND d.indoption=u.indoption
   AND d.indnkeyatts=u.indnkeyatts AND d.indnatts=u.indnatts AND dc.relam=uc.relam
   AND d.indpred IS NULL AND u.indpred IS NULL AND d.indexprs IS NULL AND u.indexprs IS NULL
   AND NOT EXISTS(SELECT 1 FROM pg_constraint c WHERE c.conindid=d.indexrelid)
   AND EXISTS(SELECT 1 FROM pg_constraint c WHERE c.conindid=u.indexrelid AND c.contype='u')
  ) THEN RAISE EXCEPTION 'product image index equivalence not verified'; END IF;
  DROP INDEX public.product_images_product_idx;
 END IF;
END $guard$;
CREATE INDEX IF NOT EXISTS ootd_journal_metrics_article_idx ON public.ootd_journal_metrics_daily(article_id);

-- Verify the live index contract without mutating data.
BEGIN READ ONLY;
DO $verify$
BEGIN
 IF to_regclass('public.product_images_product_idx') IS NOT NULL THEN RAISE EXCEPTION 'duplicate image index remains'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_index i ON i.indexrelid=c.conindid
 WHERE c.conrelid='public.product_images'::regclass AND c.contype='u'
 AND i.indexrelid='public.product_images_unique_slot'::regclass AND i.indisvalid AND i.indisready AND i.indisunique) THEN RAISE EXCEPTION 'unique image slot protection missing'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indexrelid='public.ootd_journal_metrics_article_idx'::regclass AND i.indrelid='public.ootd_journal_metrics_daily'::regclass AND i.indisvalid AND i.indisready AND i.indpred IS NULL AND pg_get_indexdef(i.indexrelid,1,true)='article_id') THEN RAISE EXCEPTION 'journal article lookup index missing'; END IF;
END $verify$;
ROLLBACK;

-- Preserve historical receipts; permit a new refresh only for unchanged auto-generated drafts.
ALTER TABLE public.ootd_draft_refresh_jobs ADD COLUMN engine_version text NOT NULL DEFAULT '1.0';
ALTER TABLE public.ootd_draft_refresh_jobs ALTER COLUMN engine_version SET DEFAULT '2.0';
CREATE OR REPLACE FUNCTION ootd_private.refresh_source(k text, target_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare q public.ootd_social_queue%rowtype; t public.ootd_threads_queue%rowtype; a public.ootd_journal_articles%rowtype; p public.products%rowtype; j public.ootd_journal_jobs%rowtype; s text; cat text; category_name text; products jsonb; versions jsonb; snap text; surface text;
begin
 if k in ('commercial','editorial') then
  select * into q from public.ootd_social_queue where id=target_id and state='draft' and archived_at is null and (edited_at is null or (editorial and edited_at=created_at and (revision=0 or exists(select 1 from public.ootd_draft_refresh_jobs x where x.kind='editorial' and x.target=ootd_social_queue.id and x.state='applied' and x.output->>'caption'=ootd_social_queue.caption and (ootd_social_queue.content_kind='text' or x.editorial_path=ootd_social_queue.media_paths[1]))))) and slot>now()+interval '6 hours' and slot<=now()+interval '72 hours';
  if not found or q.editorial is distinct from (k='editorial') or exists(select 1 from public.ootd_social_publications where queue_id=q.id) then return null;end if;
  if k='commercial' then
   if q.platform not in ('facebook_reels','facebook_feed','facebook_text','instagram_reels','instagram_feed') then return null;end if;
   select * into p from public.products where id=q.product_id and status='active' and deleted_at is null and affiliate_url=q.affiliate_url;
   if not found then return null;end if;
   select slug,name into cat,category_name from public.categories where id=p.category_id;
   snap:=md5(jsonb_build_array(q.revision,q.slot,q.platform,q.product_id,q.affiliate_url,q.caption,q.media_paths,p.updated_at)::text);
   return jsonb_build_object('snapshot',snap,'surface',q.platform,'platform',split_part(q.platform,'_',1),'slot',q.slot,'commercial',true,'old',q.caption,'product_id',p.id,'category_slug',cat,'product',jsonb_build_object('nama',p.name,'deskripsi',left(p.note,1600),'ukuran',p.sizes,'warna',p.colors,'kategori',category_name));
  end if;
  if q.platform='instagram_feed' then select style into s from public.ootd_instagram_editorial_jobs where queue_id=q.id and state='ready' and slot=q.slot;
  elsif q.platform in ('facebook_feed','facebook_text') then select style into s from public.ootd_facebook_editorial_jobs where queue_id=q.id and state='ready' and slot=q.slot;
  else return null;end if;
  if s is null then return null;end if;
  snap:=md5(jsonb_build_array(q.revision,q.slot,q.platform,q.caption,q.media_paths,s)::text);
  return jsonb_build_object('snapshot',snap,'surface',split_part(q.platform,'_',1)||'_editorial','platform',split_part(q.platform,'_',1),'slot',q.slot,'commercial',false,'style',s,'old',q.caption);
 elsif k='threads' then
  select * into t from public.ootd_threads_queue where id=target_id and source='auto' and state='queued' and slot>now()+interval '6 hours' and slot<=now()+interval '72 hours' and publish_attempts=0 and video_prepare_attempts=0 and video_container_id is null and remote_id is null and ticket is null;
  if not found then return null;end if;
  if t.product_id is not null then
   select * into p from public.products where id=t.product_id and status='active' and deleted_at is null and affiliate_url=t.affiliate_url;
   if not found then return null;end if;
  end if;
  snap:=md5(jsonb_build_array(t.slot,t.product_id,t.affiliate_url,t.caption,t.topic,t.style,t.content_kind,t.media_paths,p.updated_at)::text);
  return jsonb_build_object('snapshot',snap,'surface','threads','slot',t.slot,'commercial',t.product_id is not null,'style',t.style,'old',t.caption,'affiliate_url',t.affiliate_url,'product',case when t.product_id is not null then jsonb_build_object('name',p.name,'note',left(p.note,1600),'sizes',p.sizes,'colors',p.colors) else null end);
 elsif k='journal' then
  select * into j from public.ootd_journal_jobs where article_id=target_id and state='ready' and slot>now()+interval '6 hours' and slot<=now()+interval '72 hours';
  if not found then return null;end if;
  select * into a from public.ootd_journal_articles where id=target_id and status='draft' and revision=j.article_revision;
  if not found then return null;end if;
  select jsonb_agg(jsonb_build_object('id',pr.id,'name',pr.name,'note',left(pr.note,1600),'category',c.name) order by pr.id),jsonb_agg(jsonb_build_array(pr.id,pr.updated_at) order by pr.id) into products,versions
  from public.products pr join public.categories c on c.id=pr.category_id where pr.id=any(a.product_ids) and pr.status='active' and pr.deleted_at is null and c.is_visible;
  if coalesce(jsonb_array_length(products),0)<>cardinality(a.product_ids) or cardinality(a.product_ids) not between 1 and 5 then return null;end if;
  snap:=md5(jsonb_build_array(a.revision,a.narration_revision,j.slot,a.slug,a.product_ids,versions)::text);
  return jsonb_build_object('snapshot',snap,'surface','journal','slot',j.slot,'commercial',false,'products',products,'old_title',a.title,'old_excerpt',a.excerpt);
 end if;
 return null;
end $function$
;
CREATE OR REPLACE FUNCTION public.ootd_draft_refresh_enqueue()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r record; src jsonb; n integer:=0; added integer;
begin
 perform pg_advisory_xact_lock(704481146::bigint);
 for r in
  select case when editorial then 'editorial' else 'commercial' end as kind,id,slot from public.ootd_social_queue where state='draft' and archived_at is null and (edited_at is null or (editorial and edited_at=created_at and (revision=0 or exists(select 1 from public.ootd_draft_refresh_jobs x where x.kind='editorial' and x.target=ootd_social_queue.id and x.state='applied' and x.output->>'caption'=ootd_social_queue.caption and (ootd_social_queue.content_kind='text' or x.editorial_path=ootd_social_queue.media_paths[1]))))) and slot between now()+interval '6 hours' and now()+interval '72 hours'
  union all select 'threads',id,slot from public.ootd_threads_queue where state='queued' and source='auto' and slot between now()+interval '6 hours' and now()+interval '72 hours'
  union all select 'journal',article_id,slot from public.ootd_journal_jobs where state='ready' and article_id is not null and slot between now()+interval '6 hours' and now()+interval '72 hours'
  order by 3 limit 100
 loop
  if exists(select 1 from public.ootd_draft_refresh_jobs x where x.kind=r.kind and x.target=r.id and (x.state in ('queued','generating','candidate') or (x.state='applied' and x.engine_version='2.0'))) then continue;end if;
  src:=ootd_private.refresh_source(r.kind,r.id);
  if src is null then continue;end if;
  insert into public.ootd_draft_refresh_jobs(kind,target,slot,snapshot) values(r.kind,r.id,r.slot,src->>'snapshot') on conflict do nothing;
  get diagnostics added=row_count;n:=n+added;
 end loop;
 return n;
end $function$
;

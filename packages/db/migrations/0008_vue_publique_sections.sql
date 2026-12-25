-- Lot 4 : la vue publique expose aussi le problème juridique traité et la section E « Droits et obligations ».
-- Migration additive : mêmes colonnes, même filtre, deux colonnes ajoutées à la fin (aucune donnée touchée).
create or replace view content.v_public_versions as
  select v.id, v.content_id, v.language_code, v.version_no, v.translation_of_id, v.status, v.origin, v.title, v.summary,
         v.sections, v.keywords, v.valid_from, v.valid_to, v.verified_at, v.review_due_at, v.author_id, v.validated_by,
         v.validated_at, v.validation_note, v.published_at, v.created_at, v.updated_at, c.country_id, c.category_id, c.slug, c.kind,
         v.legal_issue, v.rights_obligations
    from content.legal_content_versions v
    join content.legal_contents c on c.id = v.content_id
    join content.countries co on co.id = c.country_id
   where v.status = 'published'::content.version_status
     and co.status = 'active'::content.country_status
     and c.archived_at is null
     and v.valid_from <= current_date
     and (v.valid_to is null or v.valid_to > current_date);

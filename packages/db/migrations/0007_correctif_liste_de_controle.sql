-- 0007 · Correctif de sécurité (additif) : une liste de contrôle juridique INCOMPLÈTE était acceptée.
-- Cause : un point absent donnait NULL, et « IF NOT (NULL OR …) » ne déclenche pas l'erreur en SQL.
-- Découvert par les tests du service éditorial avant toute mise en production ; aucune donnée réelle concernée.
-- Remplacement de la fonction uniquement (create or replace), rien n'est supprimé.

create or replace function private.editorial_review_check() returns trigger language plpgsql as $$
declare
  v record;
  k text;
  needed text;
begin
  select ve.id, ve.status::text as status, ve.author_id, ve.translation_of_id, ve.content_id into v
    from content.legal_content_versions ve where ve.id = new.version_id;
  if new.reviewer_id is distinct from content.current_actor() then
    raise exception 'La relecture est enregistrée au nom de la personne connectée uniquement' using errcode = 'insufficient_privilege';
  end if;
  if new.reviewer_id = v.author_id then
    raise exception 'Quatre yeux : l''auteur ne relit ni ne valide sa propre version' using errcode = 'check_violation';
  end if;
  needed := case new.kind when 'legal_validation' then 'content.validate' else 'content.review' end;
  if not private.actor_can_content(new.reviewer_id, needed, v.content_id) then
    raise exception 'Relecture refusée : permission % requise pour ce pays et ces juridictions', needed using errcode = 'insufficient_privilege';
  end if;
  if (new.kind = 'source_check' and v.status <> 'source_check')
     or (new.kind in ('legal_review', 'legal_validation') and v.status <> 'in_review') then
    raise exception 'Relecture « % » impossible au statut %', new.kind, v.status using errcode = 'check_violation';
  end if;
  if new.kind = 'legal_validation' and new.decision = 'approve' then
    foreach k in array private.checklist_keys() loop
      -- coalesce : un point absent vaut « non confirmé » (sans lui, NULL rendrait la condition muette).
      if not (coalesce(new.checklist ->> k, '') = 'ok'
              or (k = 'translation_quality' and v.translation_of_id is null and coalesce(new.checklist ->> k, '') = 'na')) then
        raise exception 'Liste de contrôle incomplète : point « % » non confirmé', k using errcode = 'check_violation';
      end if;
    end loop;
  end if;
  new.fingerprint := content.version_fingerprint(new.version_id);
  new.created_at := now();
  return new;
end $$;

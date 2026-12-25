-- 0005 · Statuts du circuit éditorial et nouveau type de source. Ajouts uniquement.
-- Les nouvelles valeurs d'énumération ne sont utilisées dans aucune instruction de ce lot de migrations
-- (PostgreSQL l'interdit avant validation de la transaction) : seulement dans des corps de fonctions,
-- évalués plus tard.
--
-- Correspondance avec les statuts demandés :
--   draft = Brouillon · writing = En rédaction · source_check = En vérification des sources
--   in_review = En relecture juridique · changes_requested = Corrections demandées · validated = Validé
--   published = Publié · to_revalidate = À réviser (fiche retirée pour contrôle) / À revalider (ancienne fiche importée)
--   archived = Archivé

alter type content.version_status add value if not exists 'writing' after 'draft';
alter type content.version_status add value if not exists 'source_check' after 'writing';
alter type content.version_status add value if not exists 'changes_requested' after 'in_review';

-- Publications officielles (Moniteur belge, Journal officiel, portails de publication des textes).
alter type content.source_kind add value if not exists 'official_publication' after 'case_law';

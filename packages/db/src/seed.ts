import type { TransactionSql } from "postgres";
import type { Sql } from "postgres";

import { PERMISSIONS, ROLES } from "./seeds/rbac.ts";
import { BE_JURISDICTIONS, BE_TERRITORIES, CATEGORIES, COUNTRIES, LANGUAGES } from "./seeds/reference.ts";

/** Insère ou met à jour les données de référence. Ne supprime jamais rien ; ne modifie jamais le statut d'un pays. */
export async function seedReference(sql: Sql): Promise<void> {
  await sql.begin(async (tx) => {
    for (const l of LANGUAGES) {
      await tx`
        insert into content.languages (code, name, native_name, enabled, position)
        values (${l.code}, ${l.name}, ${l.native_name}, ${l.enabled}, ${l.position})
        on conflict (code) do update set name = excluded.name, native_name = excluded.native_name, position = excluded.position`;
    }
    for (const c of COUNTRIES) {
      const [row] = await tx<{ id: string }[]>`
        insert into content.countries (iso2, names, default_language)
        values (${c.iso2}, ${tx.json(c.names)}, ${c.default_language})
        on conflict (iso2) do update set names = excluded.names
        returning id`;
      for (const l of c.languages) {
        await tx`
          insert into content.country_languages (country_id, language_code, is_official, enabled)
          values (${row!.id}, ${l.code}, ${l.official}, ${l.enabled})
          on conflict (country_id, language_code) do update set is_official = excluded.is_official`;
      }
    }
    const [be] = await tx<{ id: string }[]>`select id from content.countries where iso2 = 'BE'`;
    const territoryId = new Map<string, string>();
    for (const t of BE_TERRITORIES) {
      const parent = t.parent ? territoryId.get(t.parent) ?? null : null;
      const [row] = await tx<{ id: string }[]>`
        insert into content.territories (country_id, parent_id, kind, code, names)
        values (${be!.id}, ${parent}, ${t.kind}, ${t.code}, ${tx.json(t.names)})
        on conflict (country_id, code) do update set names = excluded.names, parent_id = excluded.parent_id, kind = excluded.kind
        returning id`;
      territoryId.set(t.code, row!.id);
    }
    for (const j of BE_JURISDICTIONS) {
      const [row] = await tx<{ id: string }[]>`
        insert into content.jurisdictions (country_id, kind, code, names, whole_country)
        values (${be!.id}, ${j.kind}, ${j.code}, ${tx.json(j.names)}, ${j.whole_country ?? false})
        on conflict (country_id, code) do update set names = excluded.names, kind = excluded.kind
        returning id`;
      for (const t of j.territories ?? []) {
        await tx`
          insert into content.jurisdiction_territories (jurisdiction_id, territory_id, note)
          values (${row!.id}, ${territoryId.get(t.code)!}, ${t.note ?? null})
          on conflict (jurisdiction_id, territory_id) do update set note = excluded.note`;
      }
    }
    for (const [i, c] of CATEGORIES.entries()) {
      await tx`
        insert into content.legal_categories (slug, names, icon, position)
        values (${c.slug}, ${tx.json(c.names)}, ${c.icon}, ${i + 1})
        on conflict (slug) do update set names = excluded.names, icon = excluded.icon, position = excluded.position`;
    }
    await syncRbac(tx);
  });
}

/**
 * Aligne le catalogue RBAC de la base sur le code : la matrice rôle → permissions est EXACTEMENT celle du code
 * (une permission retirée d'un rôle dans le code est retirée en base). Les attributions aux personnes ne sont
 * jamais touchées.
 */
export async function syncRbac(tx: Sql | TransactionSql): Promise<void> {
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await tx`insert into private.permissions (key, description) values (${key}, ${description})
      on conflict (key) do update set description = excluded.description`;
  }
  for (const r of ROLES) {
    await tx`insert into private.roles (key, scope, internal, requires_mfa, assignable, rank, requires_verified_profile)
      values (${r.key}, ${r.scope}, ${r.internal}, ${r.requiresMfa}, ${r.assignable}, ${r.rank}, ${r.requiresVerifiedProfile ?? false})
      on conflict (key) do update set scope = excluded.scope, internal = excluded.internal,
        requires_mfa = excluded.requires_mfa, assignable = excluded.assignable, rank = excluded.rank,
        requires_verified_profile = excluded.requires_verified_profile`;
    await tx`delete from private.role_permissions where role_key = ${r.key} and not (permission_key = any(${r.permissions}))`;
    for (const p of r.permissions) {
      await tx`insert into private.role_permissions (role_key, permission_key) values (${r.key}, ${p}) on conflict do nothing`;
    }
  }
}

import type { Locale, SiteMessages } from "@/i18n";
import type { Territory } from "@/lib/territory";
import { DetailsDismiss } from "./details-dismiss";
import { ReturnPath } from "./nav-links";

/**
 * Sélecteur de territoire juridique (élément <details> natif : fonctionne au clavier et sans JavaScript).
 * Seuls les territoires activés en base ont un bouton ; les autres sont affichés avec leur état réel.
 */
export function TerritoryPicker({ locale, t, list, current, readOnly = false }: { locale: Locale; t: SiteMessages; list: Territory[]; current: Territory | null; readOnly?: boolean }) {
  const name = (x: Territory) => x.names[locale] ?? x.names.fr ?? x.iso2;
  const stateLabel = { active: t.territory.active, preparing: t.territory.preparing, later: t.territory.later };
  const first = list[0];
  const summary = current ? name(current) : first ? `${name(first)} · ${stateLabel[first.state]}` : t.territory.country;
  const hasActive = list.some((x) => x.state === "active");
  return (
    <details className="picker">
      <summary>
        <span className="visually-hidden">{t.territory.country} : </span>
        <span className="picker-flag" aria-hidden="true">{(current ?? first)?.iso2 ?? "—"}</span>
        <span className="picker-value">{summary}</span>
      </summary>
      <DetailsDismiss />
      <div className="picker-panel">
        <p className="picker-title">{t.territory.country}</p>
        <ul className="picker-list">
          {list.map((x) => (
            <li key={x.iso2} data-state={x.state}>
              {x.state === "active" && !readOnly ? (
                <form method="post" action="/api/territoire">
                  <ReturnPath />
                  <input type="hidden" name="pays" value={x.iso2} />
                  <button type="submit" className="picker-option" aria-pressed={current?.iso2 === x.iso2}>
                    <span>{name(x)}</span><span className="picker-state">{stateLabel.active}</span>
                  </button>
                </form>
              ) : (
                <span className="picker-option is-disabled">
                  <span>{name(x)}</span><span className="picker-state">{stateLabel[x.state]}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
        {hasActive ? null : <p className="picker-note">{t.territory.none}</p>}
        <p className="picker-note">{t.territory.explain}</p>
      </div>
    </details>
  );
}

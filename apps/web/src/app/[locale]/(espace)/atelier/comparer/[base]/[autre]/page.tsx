import Link from "next/link";
import { notFound } from "next/navigation";
import { EditorialError, compareVersions } from "@loi-claire/editorial";
import { Guard, StudioNav } from "@/components/studio";
import { sectionLabel } from "@/components/jurist";
import { juristMessages } from "@/i18n";
import { studioHref } from "@/lib/routes";
import { fill, studioMeta, studioSetup } from "@/lib/studio";

export const generateMetadata = studioMeta((s) => s.table.version);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Comparaison de deux versions : mot à mot dans la même langue ; côte à côte, avec contrôle de sens, entre deux langues. */
export default async function Page({ params }: { params: Promise<{ locale: string; base: string; autre: string }> }) {
  const { base, autre } = await params;
  if (!UUID.test(base) || !UUID.test(autre)) notFound();
  const { locale, t, s, ctx, state, access } = await studioSetup(params, ["comparer", base, autre]);
  if (state !== "ok") return <Guard s={s} state={state} locale={locale} mfaLabel={t.account.mfaActivate} />;
  const j = juristMessages(locale); const x = j.compare;
  let c;
  try { c = await compareVersions(ctx, base, autre); } catch (e) {
    if (e instanceof EditorialError) return (<div className="studio"><StudioNav locale={locale} s={s} current="other" access={access} /><p className="alert alert-error" role="alert">{s.notFound}</p></div>);
    throw e;
  }
  const translation = c.mode === "translation";
  const shown = translation ? c.sections : c.sections.filter((k) => k.changed);
  const name = (v: typeof c.base) => `${v.language.toUpperCase()} v${v.versionNo}`;
  const code = (k: string) => (x.codes as Record<string, string>)[k] ?? k;
  const changes = (title: string, d: { added: string[]; removed: string[] }) => (
    <section><h2>{title}</h2>{d.added.length + d.removed.length ? <ul className="note-list">
      {d.removed.map((r, i) => <li key={`r${i}`}><strong>{x.removed}</strong> : <del>{r}</del></li>)}{d.added.map((r, i) => <li key={`a${i}`}><strong>{x.added}</strong> : <ins>{r}</ins></li>)}
    </ul> : <p className="muted">{x.noDifference}</p>}</section>
  );
  return (
    <div className="studio" data-testid="comparaison">
      <StudioNav locale={locale} s={s} current="other" access={access} />
      <p><Link href={studioHref(locale, "version", c.other.id)} className="text-link">← {c.other.title}</Link></p>
      <h1>{x.title}</h1>
      <p className="lead">{translation ? x.original : x.before} : <Link href={studioHref(locale, "version", c.base.id)}>{name(c.base)}</Link> · {translation ? x.translation : x.after} : <Link href={studioHref(locale, "version", c.other.id)}>{name(c.other)}</Link></p>
      {translation ? (
        <section aria-labelledby="ecarts"><h2 id="ecarts">{x.issues}</h2>
          {c.issues.length + c.gaps.length ? <ul className="alert-list">
            {c.gaps.map((g, i) => <li key={`g${i}`} className="is-blocking"><strong>{code(g.code)}</strong> <span className="st st-blocking">{x.blocking}</span> <span className="muted">{(s.version.sections as Record<string, string>)[g.detail] ?? g.detail}</span></li>)}
            {c.issues.map((i, k) => <li key={k} className={i.severity === "blocking" ? "is-blocking" : undefined}><strong>{code(i.code)}</strong> <span className={`st ${i.severity === "blocking" ? "st-blocking" : "st-in_review"}`}>{i.severity === "blocking" ? x.blocking : x.warning}</span>{" "}
              <span className="muted">{sectionLabel(i.section, s, j)}{i.reference || i.translation ? ` · ${i.reference || "—"} → ${i.translation || "—"}` : ""}</span></li>)}
          </ul> : null}
          <p className="hint">{c.issues.length + c.gaps.length ? null : x.noIssue}</p>
        </section>
      ) : null}
      {shown.map((k) => (
        <section key={k.section}>
          <h2>{sectionLabel(k.section, s, j)}</h2>
          {translation ? (
            <div className="compare-cols"><div lang={c.base.language}><h3>{name(c.base)}</h3><p className="pre">{k.before || "—"}</p></div><div lang={c.other.language}><h3>{name(c.other)}</h3><p className="pre">{k.after || "—"}</p></div></div>
          ) : (
            <p className="pre diff" lang={c.other.language}>{k.parts.map((p, i) => p.type === "added" ? <ins key={i}>{p.text}</ins> : p.type === "removed" ? <del key={i}>{p.text}</del> : <span key={i}>{p.text}</span>)}</p>
          )}
        </section>
      ))}
      {!translation ? <><p className="muted">{fill(x.unchanged, { n: c.sections.length - shown.length })}</p>{changes(x.rules, c.statements)}</> : null}
      {changes(x.citations, c.citations)}
    </div>
  );
}

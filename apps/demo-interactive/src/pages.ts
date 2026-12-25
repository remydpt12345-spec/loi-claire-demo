/** Courts messages du serveur lui-même (démonstration pleine, trop de demandes…), dans les trois langues. */
export type Lang = "fr" | "nl" | "en";
export type Notice = "busy" | "too_many" | "too_big" | "space_full" | "error";

export const DEMO_PATH: Record<Lang, string> = { fr: "/fr/demonstration", nl: "/nl/demonstratie", en: "/en/demonstration" };
export const langOf = (path: string): Lang => (path.startsWith("/nl") ? "nl" : path.startsWith("/en") ? "en" : "fr");

export const NOTICES: Record<Lang, Record<Notice, string> & { title: string; back: string }> = {
  fr: {
    title: "LOI CLAIRE — DÉMONSTRATION PUBLIQUE", back: "Revenir à la démonstration",
    busy: "Tous les espaces d'essai sont occupés en ce moment. La lecture reste possible ; réessayez dans quelques minutes pour créer le vôtre.",
    too_many: "Trop de demandes en peu de temps. Patientez une minute, puis réessayez.",
    too_big: "Cet envoi est trop volumineux pour la démonstration.",
    space_full: "Votre espace d'essai est plein. Remettez-le à zéro depuis la page « Démonstration » pour continuer.",
    error: "La démonstration a rencontré un problème. Réessayez dans un instant.",
  },
  nl: {
    title: "LOI CLAIRE — OPENBARE DEMONSTRATIE", back: "Terug naar de demonstratie",
    busy: "Alle testruimtes zijn op dit moment bezet. Lezen blijft mogelijk; probeer het over enkele minuten opnieuw om er zelf een te openen.",
    too_many: "Te veel aanvragen op korte tijd. Wacht een minuut en probeer het opnieuw.",
    too_big: "Deze verzending is te groot voor de demonstratie.",
    space_full: "Uw testruimte is vol. Zet ze terug op nul via de pagina ‘Demonstratie’ om verder te gaan.",
    error: "Er ging iets mis in de demonstratie. Probeer het zo meteen opnieuw.",
  },
  en: {
    title: "LOI CLAIRE — PUBLIC DEMONSTRATION", back: "Back to the demonstration",
    busy: "All trial spaces are in use right now. You can still read; try again in a few minutes to get your own.",
    too_many: "Too many requests in a short time. Wait a minute, then try again.",
    too_big: "This is too large for the demonstration.",
    space_full: "Your trial space is full. Reset it from the “Demonstration” page to carry on.",
    error: "The demonstration ran into a problem. Try again in a moment.",
  },
};

const STYLE = "body{margin:0;font:18px/1.6 system-ui,sans-serif;color:#111d33;background:#f7f7f4}main{max-width:34rem;margin:0 auto;padding:3rem 1.25rem}h1{font:700 1.7rem/1.25 Georgia,serif}label{display:block;font-weight:600;margin-top:1.5rem}input{box-sizing:border-box;width:100%;padding:.75rem;font:inherit;border:1px solid #6b7890;border-radius:.6rem;background:#fff}button{margin-top:1rem;padding:.75rem 1.25rem;font:600 1rem system-ui,sans-serif;color:#fff;background:#0f5f63;border:0;border-radius:.6rem;cursor:pointer}a{color:#0f5f63}[role=alert]{padding:.75rem 1rem;background:#fdf1d6;border-left:4px solid #c08a1e}nav a{display:inline-block;padding:.4rem .6rem .4rem 0;margin-right:.6rem}:focus-visible{outline:3px solid #c08a1e;outline-offset:2px}";
const shell = (lang: Lang, title: string, body: string) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${title}</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`;

export const noticePage = (lang: Lang, n: Notice) => shell(lang, NOTICES[lang].title, `<h1>${NOTICES[lang].title}</h1><p role="alert">${NOTICES[lang][n]}</p><p><a href="${DEMO_PATH[lang]}">${NOTICES[lang].back}</a></p>`);

/** Verrou des essais privés : tant que la publication n'est pas décidée, personne n'entre sans le code. */
export const LOCK: Record<Lang, { title: string; text: string; code: string; enter: string; wrong: string; languages: string }> = {
  fr: { title: "Loi Claire — essai privé", text: "Cette démonstration n'est pas encore ouverte au public. Seules les personnes chargées des essais peuvent entrer.", code: "Code d'essai", enter: "Entrer", wrong: "Ce code n'est pas le bon.", languages: "Langues" },
  nl: { title: "Loi Claire — besloten test", text: "Deze demonstratie is nog niet open voor het publiek. Alleen personen die de tests uitvoeren, kunnen binnen.", code: "Testcode", enter: "Binnengaan", wrong: "Deze code is niet juist.", languages: "Talen" },
  en: { title: "Loi Claire — private trial", text: "This demonstration is not open to the public yet. Only the people running the tests can enter.", code: "Trial code", enter: "Enter", wrong: "This code is not correct.", languages: "Languages" },
};
export const lockPage = (lang: Lang, wrong = false) => {
  const t = LOCK[lang];
  return shell(lang, t.title, `<h1>${t.title}</h1><p>${t.text}</p>${wrong ? `<p role="alert" id="faux">${t.wrong}</p>` : ""}<form method="post" action="/acces"><input type="hidden" name="langue" value="${lang}"><label for="code">${t.code}</label><input id="code" name="code" type="password" autocomplete="off" required maxlength="200"${wrong ? ' aria-invalid="true" aria-describedby="faux"' : ""}><button type="submit">${t.enter}</button></form><nav aria-label="${t.languages}">${(["fr", "nl", "en"] as const).filter((l) => l !== lang).map((l) => `<a href="/${l}" hreflang="${l}" lang="${l}">${{ fr: "Français", nl: "Nederlands", en: "English" }[l]}</a>`).join("")}</nav>`);
};

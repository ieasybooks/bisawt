// The web's pages: which page each address is, and how it names and describes
// itself in its head, for search engines and link previews. The bisawt-web
// Worker (apps/app/worker) writes each address's head into the page the export
// rendered for its kind, and the app titles the browser's tab with the same
// words. See docs/web-deployment.md.
import { ReciterInfo, SURAHS } from "@bisawt/catalog";
import { PAGES, TEXTS, type PageName } from "./about/texts";
import { isLang, t, type Lang } from "./i18n";
import { paths, surahOfSlug, surahSlug } from "./paths";
import { SITE } from "./site";

export type WebPage =
  | { kind: "listen"; lang: Lang }
  | { kind: "text"; lang: Lang; name: PageName }
  /** The apps in their stores (stores/AppPage.web.tsx), which the site serves only once a store lists them. */
  | { kind: "app"; lang: Lang }
  /** A surah's ayat in a reciter's voice, from `ayah` when a link names one. */
  | { kind: "surah"; lang: Lang; reciter: ReciterInfo; surah: number; ayah: number | null };

/**
 * The page at `pathname`, or the address it lives at now: without a trailing slash, and a surah by its name
 * rather than its number. A surah's address for a reciter the build's catalog doesn't list is `unlisted`: the
 * apps and the web take new reciters from the catalog in our storage before the site is deployed again, and
 * share their links, and the page waits for the refreshed catalog (listen/address.ts). Null where there is no
 * page: an unknown surah or ayah, or any other address.
 */
export function pageAt(
  pathname: string,
  reciters: readonly ReciterInfo[],
): WebPage | { redirect: string } | { unlisted: { surah: number } } | null {
  // Slashes at the start go too: "//elsewhere.example/" kept them would send the browser off the site.
  if (pathname.length > 1 && pathname.endsWith("/")) return { redirect: `/${pathname.replace(/^\/+|\/+$/g, "")}` };
  const [lang, ...rest] = pathname.split("/").slice(1);
  if (!isLang(lang)) return null;
  if (rest.length === 0) return { kind: "listen", lang };
  if (rest.length === 1) {
    if (rest[0] === "app") return { kind: "app", lang };
    const name = PAGES.find((page) => page === rest[0]);
    return name ? { kind: "text", lang, name } : null;
  }
  const [id = "", slug = "", ayahPart, ...more] = rest;
  const surah = surahOfSlug(slug);
  if (!surah || more.length) return null;
  let ayah: number | null = null;
  if (ayahPart !== undefined) {
    if (!/^[1-9]\d*$/.test(ayahPart) || Number(ayahPart) > SURAHS[surah - 1]!.ayat) return null;
    ayah = Number(ayahPart);
  }
  const reciter = reciters.find((r) => r.id === id);
  const canonical = slug === surahSlug(surah);
  if (!reciter) return canonical && ReciterInfo.shape.id.safeParse(id).success ? { unlisted: { surah } } : null;
  if (!canonical) return { redirect: paths.surah(lang, reciter.id, surah, ayah ?? undefined) };
  return { kind: "surah", lang, reciter, surah, ayah };
}

/** A page's address in a language: an ayah's page in another language is that ayah's. */
function pathOf(page: WebPage, lang = page.lang): string {
  if (page.kind === "listen") return paths.listen(lang);
  if (page.kind === "text") return paths[page.name](lang);
  if (page.kind === "app") return paths.app(lang);
  return paths.surah(lang, page.reciter.id, page.surah, page.ayah ?? undefined);
}

/** What the browser's tab and a search result call a page. */
export function titleOf(page: WebPage): string {
  const { lang } = page;
  const app = t(lang, "appName");
  if (page.kind === "listen") return `${app} · ${t(lang, "tagline")}`;
  if (page.kind === "text") return `${TEXTS[page.name][lang].title} · ${app}`;
  if (page.kind === "app") return t(lang, "appTitle");
  const surah = SURAHS[page.surah - 1]![lang];
  const named = page.ayah === null ? surah : t(lang, "ayahOfSurah", { surah, n: page.ayah });
  return [named, page.reciter.name[lang], app].join(" · ");
}

/** The tab's title for an address that names no page. */
const missingTitle = (lang: Lang) => `${t(lang, "notFound")} · ${t(lang, "appName")}`;

function descriptionOf(page: WebPage): string {
  const { lang } = page;
  if (page.kind === "listen") return t(lang, "siteDescription");
  if (page.kind === "text") return TEXTS[page.name][lang].description;
  if (page.kind === "app") return t(lang, "appLead");
  const vars = {
    surah: SURAHS[page.surah - 1]![lang],
    reciter: page.reciter.name[lang],
    style: t(lang, page.reciter.style === "murattal" ? "recitedMurattal" : "recitedMujawwad"),
  };
  return page.ayah === null ? t(lang, "surahDescription", vars) : t(lang, "ayahDescription", { ...vars, n: page.ayah });
}

/** A surah's picture, its name in New Madina on the sky (scripts/surah-art.ts), which the site serves for link previews. */
export const surahPicture = (surah: number) => `/surahs/${String(surah).padStart(3, "0")}.png`;
/** Its side, in px. */
export const PICTURE_SIZE = 600;

/**
 * The site's card, which every other page's link preview shows in the page's language: the app's word on the dial
 * at night, with its line under it (scripts/share-card.ts, into apps/app/public).
 */
export const shareCard = (lang: Lang) => `/share/${lang}.png`;
/** Its size, in px: the wide picture link previews show largest. */
export const CARD = { width: 1200, height: 630 } as const;

const LOCALES: Record<Lang, string> = { ar: "ar_AR", en: "en_US" };

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escape = (text: string) => text.replace(/[&<>"]/g, (c) => ENTITIES[c]!);
const meta = (key: "name" | "property", name: string, content: string | number) =>
  `<meta ${key}="${name}" content="${escape(String(content))}"/>`;
const link = (attributes: string, href: string) => `<link ${attributes} href="${escape(href)}"/>`;

/**
 * The tags a page's head carries: its title and description; its canonical address and its address in each
 * language, in Arabic and English, Arabic being the one for other languages, as it's the app's own; and its Open
 * Graph card: the surah's picture on a surah's page, small beside its title, and the site's card, wide, on every
 * other page. An ayah's page is its surah's, so it names the surah's
 * address as canonical, and the ayah's as the one shared. The app page, which sends phones on to the stores, stays
 * out of search.
 */
export function headTags(page: WebPage): string {
  const { lang } = page;
  const canonical = page.kind === "surah" ? { ...page, ayah: null } : page;
  const title = titleOf(page);
  const description = descriptionOf(page);
  const tags = [
    `<title>${escape(title)}</title>`,
    meta("name", "description", description),
    link('rel="canonical"', SITE + pathOf(canonical)),
    link('rel="alternate" hreflang="ar"', SITE + pathOf(canonical, "ar")),
    link('rel="alternate" hreflang="en"', SITE + pathOf(canonical, "en")),
    link('rel="alternate" hreflang="x-default"', SITE + pathOf(canonical, "ar")),
    meta("property", "og:site_name", t(lang, "appName")),
    meta("property", "og:type", "website"),
    meta("property", "og:locale", LOCALES[lang]),
    meta("property", "og:locale:alternate", LOCALES[lang === "ar" ? "en" : "ar"]),
    meta("property", "og:url", SITE + pathOf(page)),
    meta("property", "og:title", title),
    meta("property", "og:description", description),
  ];
  if (page.kind === "surah") {
    tags.push(
      meta("property", "og:image", SITE + surahPicture(page.surah)),
      meta("property", "og:image:width", PICTURE_SIZE),
      meta("property", "og:image:height", PICTURE_SIZE),
      meta("property", "og:image:alt", SURAHS[page.surah - 1]!.ar),
    );
  } else {
    tags.push(
      meta("property", "og:image", SITE + shareCard(lang)),
      meta("property", "og:image:type", "image/png"),
      meta("property", "og:image:width", CARD.width),
      meta("property", "og:image:height", CARD.height),
      meta("property", "og:image:alt", `${t(lang, "appName")} · ${t(lang, "tagline")}`),
    );
  }
  if (page.kind === "app") tags.push(meta("name", "robots", "noindex"));
  tags.push(meta("name", "twitter:card", page.kind === "surah" ? "summary" : "summary_large_image"));
  return tags.join("");
}

/** The head of a surah's page for a reciter the site doesn't list yet: the surah's name, kept out of search. */
export const unlistedTags = (lang: Lang, surah: number) =>
  `<title>${escape(`${SURAHS[surah - 1]![lang]} · ${t(lang, "appName")}`)}</title>${meta("name", "robots", "noindex")}`;

/**
 * The site's icons (scripts/icons.ts), the same in every page's head: the SVG where the browser takes one, the
 * .ico elsewhere (its size steers Chrome to the SVG), and the picture iOS puts on the home screen.
 */
export const ICONS = [
  { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
  { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
] as const;

const attributes = (tag: Record<string, string>) =>
  Object.entries(tag)
    .map(([name, value]) => `${name}="${escape(value)}"`)
    .join(" ");

/** ICONS as the tags of a page written as text. */
export const iconTags = ICONS.map((icon) => `<link ${attributes(icon)}/>`).join("");

/** The head of the page for an address that names none, which search engines leave out. */
export const missingTags = (lang: Lang) => `<title>${escape(missingTitle(lang))}</title>${meta("name", "robots", "noindex")}`;

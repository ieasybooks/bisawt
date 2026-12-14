import type { ReciterInfo } from "@bisawt/catalog";
import { expect, test } from "vitest";
import { headTags, missingTags, pageAt, titleOf } from "./pages";

const alafasy: ReciterInfo = { id: "alafasy", name: { ar: "مشاري العفاسي", en: "Mishary Alafasy" }, style: "murattal" };
const muaiqly: ReciterInfo = { id: "muaiqly", name: { ar: "ماهر المعيقلي", en: "Maher Al-Muaiqly" }, style: "mujawwad" };
const reciters = [muaiqly, alafasy];
const at = (path: string) => pageAt(path, reciters);

/** A tag's attribute in a head, by the tag's own attribute: `og:url`'s content, `canonical`'s href. */
function attribute(head: string, match: string, wanted: "content" | "href" = "content"): string | undefined {
  const tag = [...head.matchAll(/<(?:meta|link) [^>]*>/g)].map((m) => m[0]).find((tag) => tag.includes(match));
  return tag && new RegExp(`${wanted}="([^"]*)"`).exec(tag)?.[1];
}

test("every address of the app is a page", () => {
  expect(at("/ar")).toEqual({ kind: "listen", lang: "ar" });
  expect(at("/en/privacy")).toEqual({ kind: "text", lang: "en", name: "privacy" });
  expect(at("/en/alafasy/al-kahf")).toEqual({ kind: "surah", lang: "en", reciter: alafasy, surah: 18, ayah: null });
  expect(at("/ar/muaiqly/al-baqarah/286")).toEqual({ kind: "surah", lang: "ar", reciter: muaiqly, surah: 2, ayah: 286 });
  expect(at("/en/app")).toEqual({ kind: "app", lang: "en" });
});

test("an unknown reciter, surah or ayah is no page, nor is any other address", () => {
  for (const path of [
    "/",
    "/fr",
    "/ar/alafasy/al-kahaf",
    "/ar/alafasy/115",
    "/ar/alafasy/al-kahf/111",
    "/ar/alafasy/al-kahf/0",
    "/ar/alafasy/al-kahf/010",
    "/ar/alafasy/al-kahf/basmala",
    "/ar/alafasy/al-kahf/10/more",
    "/ar/alafasy",
    "/ar/help",
    "/AR",
    "/ar//al-kahf",
  ])
    expect(at(path), path).toBeNull();
});

test("a surah's address for a reciter the build doesn't list is that surah's, unlisted, while his id could be one", () => {
  expect(at("/ar/nobody/al-kahf")).toEqual({ unlisted: { surah: 18 } });
  expect(at("/en/nobody/al-kahf/110")).toEqual({ unlisted: { surah: 18 } });
  for (const path of ["/ar/No_body/al-kahf", "/ar/nobody/al-kahf/111", "/ar/nobody/al-kahaf"]) expect(at(path), path).toBeNull();
});

test("an address with a trailing slash, or a surah by its number, moves to the page's own", () => {
  expect(at("/ar/")).toEqual({ redirect: "/ar" });
  expect(at("/en/about//")).toEqual({ redirect: "/en/about" });
  expect(at("/en/alafasy/18")).toEqual({ redirect: "/en/alafasy/al-kahf" });
  expect(at("/ar/alafasy/18/110")).toEqual({ redirect: "/ar/alafasy/al-kahf/110" });
  expect(at("/ar/nobody/18")).toBeNull();
});

test("a page's title names it, and an ayah's names the ayah, in the page's language", () => {
  const title = (path: string) => titleOf(at(path) as never);
  expect(title("/ar")).toBe("بصوت · استمع إلى القرآن الكريم");
  expect(title("/en/about")).toBe("About Bisawt · Bisawt");
  expect(title("/en/alafasy/al-kahf")).toBe("Al-Kahf · Mishary Alafasy · Bisawt");
  expect(title("/ar/alafasy/al-kahf/10")).toBe("الكهف، الآية ١٠ · مشاري العفاسي · بصوت");
});

test("a surah's head describes it in its reciter's style, with its picture, and links both languages", () => {
  const head = headTags(at("/ar/muaiqly/al-baqarah") as never);
  expect(head).toContain("<title>البقرة · ماهر المعيقلي · بصوت</title>");
  expect(attribute(head, 'name="description"')).toBe("استمع إلى سورة البقرة مجوّدةً بصوت ماهر المعيقلي، وتابع آياتها وهي تُتلى.");
  expect(attribute(head, 'rel="canonical"', "href")).toBe("https://bisawt.ieasybooks.com/ar/muaiqly/al-baqarah");
  expect(attribute(head, 'hreflang="ar"', "href")).toBe("https://bisawt.ieasybooks.com/ar/muaiqly/al-baqarah");
  expect(attribute(head, 'hreflang="en"', "href")).toBe("https://bisawt.ieasybooks.com/en/muaiqly/al-baqarah");
  expect(attribute(head, 'hreflang="x-default"', "href")).toBe("https://bisawt.ieasybooks.com/ar/muaiqly/al-baqarah");
  expect(attribute(head, 'property="og:image"')).toBe("https://bisawt.ieasybooks.com/surahs/002.png");
  expect(attribute(head, 'property="og:locale"')).toBe("ar_AR");
  expect(attribute(head, 'name="twitter:card"')).toBe("summary");
});

test("an ayah's head is its surah's page, shared from the ayah", () => {
  const head = headTags(at("/en/alafasy/al-kahf/10") as never);
  expect(attribute(head, 'name="description"')).toBe(
    "Listen to Surah Al-Kahf from ayah 10 in Mishary Alafasy's murattal recitation, and follow its ayat as they're recited.",
  );
  expect(attribute(head, 'rel="canonical"', "href")).toBe("https://bisawt.ieasybooks.com/en/alafasy/al-kahf");
  expect(attribute(head, 'property="og:url"')).toBe("https://bisawt.ieasybooks.com/en/alafasy/al-kahf/10");
});

test("the other pages show the site's wide card in their language, and a missing one keeps out of search", () => {
  const head = headTags(at("/en") as never);
  expect(attribute(head, 'property="og:description"')).toBe(
    "Pick a reciter and a surah, and follow the ayat as they're recited. Free, with no ads and no sign-up.",
  );
  expect(attribute(head, 'property="og:image"')).toBe("https://bisawt.ieasybooks.com/share/en.png");
  expect(attribute(head, 'property="og:image:width"')).toBe("1200");
  expect(attribute(head, 'property="og:image:height"')).toBe("630");
  expect(attribute(head, 'property="og:image:alt"')).toBe("Bisawt · Listen to the Quran");
  expect(attribute(head, 'name="twitter:card"')).toBe("summary_large_image");
  const about = headTags(at("/ar/about") as never);
  expect(attribute(about, 'property="og:image"')).toBe("https://bisawt.ieasybooks.com/share/ar.png");
  expect(attribute(about, 'property="og:image:alt"')).toBe("بصوت · استمع إلى القرآن الكريم");
  expect(missingTags("ar")).toBe('<title>لم نجد هذه الصفحة · بصوت</title><meta name="robots" content="noindex"/>');
});

test("the app page names the apps and keeps out of search: it only sends phones on to their stores", () => {
  const head = headTags(at("/ar/app") as never);
  expect(head).toContain("<title>تطبيق بصوت</title>");
  expect(attribute(head, 'name="description"')).toBe("في التطبيق تستمر التلاوة والشاشة مقفلة، وتسمع ما نزّلته دون اتصال");
  expect(attribute(head, 'name="robots"')).toBe("noindex");
  expect(attribute(head, "canonical", "href")).toBe("https://bisawt.ieasybooks.com/ar/app");
  expect(attribute(headTags(at("/en/about") as never), 'name="robots"')).toBeUndefined();
});

test("a head's words can't break out of their tags", () => {
  const odd: ReciterInfo = { id: "odd", name: { ar: "ق", en: 'A "Reciter" <b>&</b>' }, style: "murattal" };
  const head = headTags(pageAt("/en/odd/al-kahf", [odd]) as never);
  expect(head).toContain("<title>Al-Kahf · A &quot;Reciter&quot; &lt;b&gt;&amp;&lt;/b&gt; · Bisawt</title>");
  expect(head).not.toContain("<b>");
});

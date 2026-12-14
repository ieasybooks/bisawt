// About, Support, Privacy and Terms, as in Shawared: each page a lead and its
// sections, ending with links to the other three. The stores link Support and
// Privacy. The Arabic is the approved mocks'.
import type { Lang } from "../i18n";
import { SITE } from "../site";

/** Where listeners write to us: support, mistakes in a text or a timing, privacy requests. */
const CONTACT = "easybooksdev@gmail.com";

export const PAGES = ["about", "support", "privacy", "terms"] as const;
export type PageName = (typeof PAGES)[number];

/** A part of a page. A paragraph links with [its words](address): a page of Bisawt's ("/privacy"), a mailto: or an https: address. */
type Section = { title: string; body: string[] };
type PageText = { title: string; description: string; lead: string; sections: Section[] };

/** A paragraph's runs of text, each a link when it has an address or names one of these pages. */
export function runs(paragraph: string): { text: string; href?: string; page?: PageName }[] {
  const out: { text: string; href?: string; page?: PageName }[] = [];
  let at = 0;
  for (const m of paragraph.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    if (m.index > at) out.push({ text: paragraph.slice(at, m.index) });
    const page = PAGES.find((name) => m[2] === `/${name}`);
    out.push(page ? { text: m[1]!, page } : { text: m[1]!, href: m[2]! });
    at = m.index + m[0].length;
  }
  if (at < paragraph.length) out.push({ text: paragraph.slice(at) });
  return out;
}

const EMAIL = `[${CONTACT}](mailto:${CONTACT})`;
const HOST = new URL(SITE).host;

/** Change with the page. */
export const UPDATED: Record<Lang, string> = { ar: "١٤ ديسمبر ٢٠٢٦", en: "14 December 2026" };

export const TEXTS: Record<PageName, Record<Lang, PageText>> = {
  about: {
    ar: {
      title: "عن بصوت",
      description: "بصوت: تطبيق للاستماع إلى القرآن الكريم بأصوات قرّاء مرتّلين ومجوّدين، تتابع فيه الآيات وهي تُتلى. من الكتب المُيسّرة.",
      lead: "بصوت تطبيق للاستماع إلى القرآن الكريم: تختار القارئ والسورة، ثم تتابع الآيات وهي تُتلى.",
      sections: [
        {
          title: "ما يقدّمه بصوت",
          body: [
            "يضمّ بصوت قرّاءً بين مرتّل ومجوّد، كلهم برواية حفص عن عاصم، وينضمّ إليهم غيرهم تباعًا. تبدأ كل سورة من حيث توقفت فيها، وتليها السورة التالية بالصوت نفسه، وإن غيّرت القارئ أكمل الجديد من الآية نفسها.",
            "ويعمل بصوت على آيفون وأندرويد والويب، وفي السيارة مع كار بلاي وأندرويد أوتو. وما سمعته حديثًا أو نزّلته تسمعه دون اتصال.",
          ],
        },
        {
          title: "النص والتلاوات",
          body: [
            "نص المصحف بخط «ديجيتال خط» على رسم مصحف المدينة النبوية، وقد قابلناه حرفًا حرفًا بنص مجمع الملك فهد لطباعة المصحف الشريف. والتلاوات من موقع [mp3quran.net](https://mp3quran.net)، وتُنسب كل تلاوة إلى قارئها.",
          ],
        },
        {
          title: "مَن يطوّر بصوت",
          body: [
            "بصوت من تطوير الكتب المُيسّرة، وهو مجاني بلا إعلانات، ويعمل دون حساب، و[شيفرته مفتوحة على GitHub](https://github.com/ieasybooks/bisawt).",
            "تابع الكتب المُيسّرة على [GitHub](https://github.com/ieasybooks) و[تيليجرام](https://t.me/ieasybooks) و[يوتيوب](https://youtube.com/@ieasybooks) و[إكس](https://x.com/iieasybooks) و[فيسبوك](https://fb.com/ieasybooks).",
          ],
        },
      ],
    },
    en: {
      title: "About Bisawt",
      description:
        "Bisawt: listen to the Quran in the voices of murattal and mujawwad reciters, and follow the ayat as they are recited. By EasyBooks.",
      lead: "Bisawt is an app for listening to the Quran: pick a reciter and a surah, then follow the ayat as they are recited.",
      sections: [
        {
          title: "What Bisawt offers",
          body: [
            "Bisawt has murattal and mujawwad reciters, all reading Hafs from Asim, and more join over time. Each surah picks up where you left it, the next one follows in the same voice, and if you change reciter, the new one carries on from the same ayah.",
            "Bisawt works on iPhone, Android and the web, and in the car with CarPlay and Android Auto. What you played recently or downloaded plays without a connection.",
          ],
        },
        {
          title: "The text and the recitations",
          body: [
            "The text is the Madinah mushaf in DigitalKhatt's script, checked letter by letter against the King Fahd Complex's text. The recitations come from [mp3quran.net](https://mp3quran.net), and each is credited to its reciter.",
          ],
        },
        {
          title: "Who makes it",
          body: [
            "Bisawt is made by EasyBooks. It's free, has no ads, works without an account, and [its code is open on GitHub](https://github.com/ieasybooks/bisawt).",
            "Follow EasyBooks on [GitHub](https://github.com/ieasybooks), [Telegram](https://t.me/ieasybooks), [YouTube](https://youtube.com/@ieasybooks), [X](https://x.com/iieasybooks) and [Facebook](https://fb.com/ieasybooks).",
          ],
        },
      ],
    },
  },
  support: {
    ar: {
      title: "التواصل والدعم",
      description: "كيف تراسل فريق بصوت للأسئلة والدعم والإبلاغ عن الأخطاء.",
      lead: "بصوت من تطوير الكتب المُيسّرة. لأي سؤال أو اقتراح، أو للإبلاغ عن مشكلة أو خطأ، راسلنا.",
      sections: [
        {
          title: "راسلنا",
          body: [
            `بريدنا للأسئلة والدعم وطلبات الخصوصية: ${EMAIL}. ويمكنك كذلك [فتح بلاغ على GitHub](https://github.com/ieasybooks/bisawt/issues)، وهو علني، فلا تضع فيه معلومات شخصية.`,
          ],
        },
        {
          title: "الإبلاغ عن خطأ",
          body: [
            "إن كان الخطأ في آية أو في توقيتها، فأرسل إلينا رابطها من «مشاركة»، ففيه السورة والآية والقارئ. وإن كانت المشكلة في عمل التطبيق، فاذكر نوع جهازك وإصدار نظامه وإصدار بصوت، وما حدث قبل ظهورها. ولا ترسل إلينا كلمات مرور أو أي معلومات حساسة.",
          ],
        },
        {
          title: "الخصوصية",
          body: ["يعمل بصوت دون حساب، ولا يجمع عنك شيئًا. ولمعرفة ما يحفظه على جهازك، راجع [سياسة الخصوصية](/privacy)."],
        },
      ],
    },
    en: {
      title: "Contact & support",
      description: "How to reach the Bisawt team for questions, support and reporting mistakes.",
      lead: "Bisawt is made by EasyBooks. For questions and suggestions, or to report a problem or a mistake, email us.",
      sections: [
        {
          title: "Email us",
          body: [
            `Our address for questions, support and privacy requests: ${EMAIL}. You can also [open an issue on GitHub](https://github.com/ieasybooks/bisawt/issues); it's public, so keep personal information out of it.`,
          ],
        },
        {
          title: "Reporting a mistake",
          body: [
            "If the mistake is in an ayah or its timing, send us its link from Share: it carries the surah, the ayah and the reciter. If it's about how the app works, include your device, its system version, Bisawt's version and what happened before it. Don't send passwords or sensitive information.",
          ],
        },
        {
          title: "Privacy",
          body: [
            "Bisawt works without an account and collects nothing about you. For what it keeps on your device, see [the privacy policy](/privacy).",
          ],
        },
      ],
    },
  },
  privacy: {
    ar: {
      title: "سياسة الخصوصية",
      description: "كيف يتعامل تطبيق بصوت وموقعه مع المعلومات.",
      lead: `تبيّن هذه السياسة كيف نتعامل مع المعلومات في تطبيق بصوت لأجهزة آبل وأندرويد، وفي موقع ${HOST}. بصوت من تطوير الكتب المُيسّرة، ويمكنك استخدامه دون حساب.`,
      sections: [
        {
          title: "ما يُحفظ على جهازك",
          body: [
            "يحفظ بصوت على جهازك قرّاءك المفضّلين، وموضعك في كل سورة، واللغة والمظهر اللذين اخترتهما، والتلاوات التي نزّلتها أو سمعتها حديثًا. ولا يُرسَل شيء من ذلك إلينا، ويمكنك حذفه بمسح بيانات التطبيق أو الموقع.",
          ],
        },
        {
          title: "لا إعلانات ولا تتبّع",
          body: [
            `لا يعرض بصوت إعلانات، ولا يتتبّعك في التطبيقات أو المواقع الأخرى. ولا يجمع التطبيق إحصاءات. أمّا موقع ${HOST} فيجمع إحصاءات إجمالية عن زياراته وسرعة تحميل صفحاته، دون ملفات تعريف الارتباط. ولا نرى من التطبيق إلا تقارير الأعطال التي يجمعها متجرا آبل وجوجل، إن سمحت لجهازك بمشاركتها مع المطوّرين.`,
          ],
        },
        {
          title: "الأذونات",
          body: [
            "لا يطلب بصوت إذن الوصول إلى موقعك الجغرافي أو الكاميرا أو الميكروفون أو جهات الاتصال. ويستدل على لون السماء عندك بالمنطقة الزمنية لجهازك، لا بموقعك.",
          ],
        },
        {
          title: "الأطفال",
          body: [
            `بصوت لكل الأعمار، ولا يجمع معلومات شخصية من أحد، صغيرًا كان أو كبيرًا. وإن راسلنا طفل، فلوليّ أمره أن يكتب إلينا على ${EMAIL} لنحذف رسائله.`,
          ],
        },
        {
          title: "التواصل وطلبات الخصوصية",
          body: [
            `إذا راسلتنا، نتلقى ما ترسله إلينا، كاسمك وبريدك الإلكتروني ونص رسالتك، ولا نستخدمه إلا للرد عليك. ولأي سؤال عن الخصوصية، أو لطلب حذف رسائلك، راسلنا على ${EMAIL}.`,
          ],
        },
        { title: "تحديثات هذه السياسة", body: ["ننشر في هذه الصفحة النسخة الحالية من هذه السياسة، مع تاريخ آخر تحديث لها."] },
      ],
    },
    en: {
      title: "Privacy policy",
      description: `How the Bisawt apps and ${HOST} handle information.`,
      lead: `This policy explains how the Bisawt apps for iOS and Android and the ${HOST} website handle information. Bisawt is made by EasyBooks, and you can use it without an account.`,
      sections: [
        {
          title: "Information stored on your device",
          body: [
            "Bisawt keeps on your device your favourite reciters, your place in each surah, the language and theme you chose, and the recitations you downloaded or played recently. None of this is sent to us, and you can remove it by clearing the app's or the site's data.",
          ],
        },
        {
          title: "No ads, no tracking",
          body: [
            `Bisawt shows no ads and doesn't track you across apps or websites. The app collects no analytics. The ${HOST} website keeps aggregate statistics on its visits and how fast its pages load, without cookies. The only crash reports we see from the app are the ones Apple's and Google's stores collect, if you let your device share them with developers.`,
          ],
        },
        {
          title: "Permissions",
          body: [
            "Bisawt doesn't ask for access to your location, camera, microphone or contacts. It works out the colour of your sky from your device's time zone, not from where you are.",
          ],
        },
        {
          title: "Children",
          body: [
            `Bisawt is for all ages, and collects no personal information from anyone, young or old. If a child has written to us, a parent or guardian can email ${EMAIL} and we'll delete the messages.`,
          ],
        },
        {
          title: "Contact and privacy requests",
          body: [
            `If you write to us, we receive what you send, such as your name, email address and message, and use it only to reply to you. To ask about privacy, or to have your messages deleted, email ${EMAIL}.`,
          ],
        },
        {
          title: "Changes to this policy",
          body: ["We publish the current version of this policy, and the date it was last updated, on this page."],
        },
      ],
    },
  },
  terms: {
    ar: {
      title: "شروط الاستخدام",
      description: "شروط استخدام تطبيق بصوت وموقعه.",
      lead: `تنظّم هذه الشروط استخدامك لتطبيق بصوت لأجهزة آبل وأندرويد ولموقع ${HOST}، ويُعدّ استخدامك له موافقةً عليها. بصوت من تطوير الكتب المُيسّرة، وهو مجاني.`,
      sections: [
        {
          title: "استخدام بصوت",
          body: [
            "استخدم بصوت استخدامًا مشروعًا لائقًا بكتاب الله، ولا تحاول تعطيله، أو الوصول إلى أجزاء غير مسموح لك بها، أو إرسال طلبات كثيرة تُبطئه على غيرك.",
          ],
        },
        {
          title: "النص والتلاوات",
          body: [
            `نتحرّى الدقة في نص المصحف وتوقيت آياته، وننسب كل تلاوة إلى قارئها. فإن وجدت خطأً في نص أو توقيت أو نسبة، فراسلنا على ${EMAIL}، ونصحّحه في أقرب وقت.`,
          ],
        },
        {
          title: "الدقة والتوافر",
          body: [
            "يُقدَّم بصوت مجانًا و«كما هو»، دون ضمانات من أي نوع. وقد يتغير محتواه أو يتعذّر الوصول إليه، ولا نضمن أن يعمل دائمًا أو يخلو من الأعطال.",
          ],
        },
        {
          title: "حدود المسؤولية",
          body: [
            "في حدود ما يسمح به القانون، لا تتحمل الكتب المُيسّرة أي مسؤولية عن خسارة أو ضرر ينشأ عن استخدام بصوت أو محتواه، أو عن تعذّر استخدامهما.",
          ],
        },
        {
          title: "تحديثات هذه الشروط",
          body: [
            "قد نحدّث هذه الشروط من حين لآخر، وننشر نسختها الحالية في هذه الصفحة مع تاريخ آخر تحديث. واستمرارك في استخدام بصوت بعد التحديث يعني قبولك للشروط المحدّثة.",
          ],
        },
        { title: "التواصل", body: [`لأي سؤال عن هذه الشروط، راسلنا على ${EMAIL}.`] },
      ],
    },
    en: {
      title: "Terms of use",
      description: `The terms of use of the Bisawt apps and ${HOST}.`,
      lead: `These terms cover your use of the Bisawt apps for iOS and Android and the ${HOST} website. By using Bisawt, you agree to them. Bisawt is made by EasyBooks and is free.`,
      sections: [
        {
          title: "Using Bisawt",
          body: [
            "Use Bisawt lawfully and in a way that befits the Book of Allah. Don't disrupt it, try to reach parts of it you aren't allowed to, or send it so many requests that it slows down for others.",
          ],
        },
        {
          title: "The text and the recitations",
          body: [
            `We take care over the mushaf's text and the timing of its ayat, and credit each recitation to its reciter. If you find a mistake in a text, a timing or a credit, email ${EMAIL} and we'll correct it as soon as we can.`,
          ],
        },
        {
          title: "Accuracy and availability",
          body: [
            "Bisawt is provided free and as is, without warranties of any kind. Its content may change or become unavailable, and we don't guarantee that it will always work or be free of errors.",
          ],
        },
        {
          title: "Limitation of liability",
          body: [
            "As far as the law allows, EasyBooks isn't liable for any loss or damage arising from using, or being unable to use, Bisawt or its content.",
          ],
        },
        {
          title: "Changes to these terms",
          body: [
            "We may update these terms. We publish the current version here, with the date it was last updated. Continuing to use Bisawt after an update means you accept it.",
          ],
        },
        { title: "Contact", body: [`For questions about these terms, email ${EMAIL}.`] },
      ],
    },
  },
};

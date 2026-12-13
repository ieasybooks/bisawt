import type { Reciter } from "@bisawt/catalog";
import type { Event, State } from "@bisawt/player";
import { beforeEach, expect, test, vi } from "vitest";
import { useAddress } from "./address";

// The hook runs without React: each render calls it again, its refs kept in the order it asks for them, and then runs
// the effects whose dependencies changed, in order, as React does once a render is committed.
const react = vi.hoisted(() => {
  let refs: { current: unknown }[] = [];
  let deps: unknown[][] = [];
  let ref = 0;
  let effect = 0;
  let due: (() => void)[] = [];
  return {
    useRef: (value: unknown) => (refs[ref++] ??= { current: value }),
    useEffect(run: () => void, given: unknown[]) {
      const last = deps[effect];
      if (!last || given.some((value, i) => !Object.is(value, last[i]))) due.push(run);
      deps[effect++] = given;
    },
    render(hook: () => void) {
      ref = effect = 0;
      due = [];
      hook();
      for (const run of due) run();
    },
    unmount() {
      refs = [];
      deps = [];
    },
  };
});
const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("react", () => ({ useRef: react.useRef, useEffect: react.useEffect }));
vi.mock("expo-router", () => ({ useRouter: () => router }));
vi.mock("../page", () => ({ takeRestoredPage: () => null }));
vi.mock("../ui/viewport", () => ({ useHydrated: () => true }));

const listed = ["muaiqly", "alafasy"].map((id) => ({ id }) as Reciter);
const sent: Event[] = [];
const send = (event: Event) => sent.push(event);

/** The listen screen at `path`, with the player where `state` says. */
function render(path: string | null, state: Partial<State>, reciters = listed) {
  const playing: State = { reciter: "muaiqly", surah: 1, ayah: null, playing: false, places: {}, sleep: { kind: "off" }, recent: [] };
  react.render(() => useAddress({ lang: "en", path, state: { ...playing, ...state }, reciters, send }));
}

beforeEach(() => {
  react.unmount();
  router.replace.mockClear();
  sent.length = 0;
});

test("a link in another voice sends the player there in one event: its surah, in its voice, at its ayah", () => {
  render("/en/alafasy/al-kahf/10", { surah: 2, ayah: 42, playing: true });
  expect(sent).toEqual([{ type: "open", surah: 18, ayah: 10, reciter: "alafasy" }]);
  expect(router.replace).toHaveBeenCalledWith("/en/alafasy/al-kahf");
});

// A link to /en/new-voice/al-kahf, a reciter the catalog doesn't list yet, opens Al-Kahf in the voice playing, and
// the player gets there.
function linkToNewVoice() {
  render("/en/new-voice/al-kahf", { surah: 1 });
  render("/en/new-voice/al-kahf", { surah: 18 });
  sent.length = 0;
}
const refreshed = [...listed, { id: "new-voice" } as Reciter];

test("a link's reciter the catalog lists only later takes over the link's surah then", () => {
  linkToNewVoice();
  render("/en/new-voice/al-kahf", { surah: 18 }, refreshed);
  expect(sent).toEqual([{ type: "switchReciter", reciter: "new-voice" }]);
});

test("a link's reciter the catalog lists only later is forgotten once the listener leaves the link", () => {
  linkToNewVoice();
  render("/en", { surah: 18 });
  render("/en", { surah: 67 });
  render("/en", { surah: 67 }, refreshed);
  expect(sent).toEqual([]);

  // Leaving for the listen page is enough, with the link's surah still in hand.
  react.unmount();
  linkToNewVoice();
  render("/en", { surah: 18 });
  render("/en", { surah: 18 }, refreshed);
  expect(sent).toEqual([]);
});

test("a link's reciter the catalog lists only later outlasts a page over the link, as About is", () => {
  linkToNewVoice();
  router.replace.mockClear();
  render(null, { surah: 18 });
  render("/en/new-voice/al-kahf", { surah: 18 });
  // Back from About the address still names him, and the catalog that lists him then gives him the surah.
  expect(router.replace).not.toHaveBeenCalled();
  render("/en/new-voice/al-kahf", { surah: 18 }, refreshed);
  expect(sent).toEqual([{ type: "switchReciter", reciter: "new-voice" }]);

  // Another surah under the page over it leaves the link.
  react.unmount();
  linkToNewVoice();
  render(null, { surah: 18 });
  render(null, { surah: 67 });
  render(null, { surah: 67 }, refreshed);
  expect(sent).toEqual([]);
});

test("a link left in the same render as the catalog lists its reciter is left", () => {
  linkToNewVoice();
  render("/en", { surah: 67 }, refreshed);
  expect(sent).toEqual([]);

  react.unmount();
  linkToNewVoice();
  render("/en", { surah: 18 }, refreshed);
  expect(sent).toEqual([]);
});

test("the listen page ends the wait though the player hadn't got to the link's surah, and About over it then doesn't bring it back", () => {
  render("/en/new-voice/al-kahf", { surah: 1 });
  sent.length = 0;
  render("/en", { surah: 1 });
  render(null, { surah: 18 });
  render(null, { surah: 18 }, refreshed);
  expect(sent).toEqual([]);
});

test("a catalog that lists the link's reciter while the player is on its way waits for the link's surah", () => {
  render("/en/new-voice/al-kahf", { surah: 1 });
  sent.length = 0;
  render("/en/new-voice/al-kahf", { surah: 1 }, refreshed);
  expect(sent).toEqual([]);
  render("/en/new-voice/al-kahf", { surah: 18 }, refreshed);
  expect(sent).toEqual([{ type: "switchReciter", reciter: "new-voice" }]);
});

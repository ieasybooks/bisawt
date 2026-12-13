import type { Timing } from "@bisawt/catalog";
import { describe, expect, it } from "vitest";
import cases from "./cases.json" with { type: "json" };
import { launch, step, type Command, type Event, type Kept, type Recordings, type Step, type State } from "./index.ts";

// How a case runs is in cases.json's "about".
const catalog = cases.catalog as { id: string; timings: Record<string, Timing> }[];
const recordings = (unplayable: Readonly<Record<string, number[]>> = {}): Recordings => ({
  reciters: catalog.map((r) => r.id),
  timing(reciter, surah) {
    const timing = catalog.find((r) => r.id === reciter)?.timings[surah];
    if (!timing) throw new Error(`no timings for ${reciter} ${surah}`);
    return timing;
  },
  playable: (reciter, surah) => !unplayable[reciter]?.includes(surah),
});

function expectStep({ state, commands }: Step, expected: { state?: Partial<Record<keyof State, unknown>>; commands: unknown[] }) {
  for (const [field, value] of Object.entries(expected.state ?? {})) expect(state[field as keyof State], field).toEqual(value);
  expect(commands).toEqual(expected.commands);
}

describe("launching", () => {
  for (const c of cases.launches) it(c.name, () => expectStep(launch(c.kept as Kept | null, recordings()), c.expect));
});

describe("playback rules", () => {
  for (const c of cases.cases) {
    it(c.name, () => {
      let result: Step = { state: { ...cases.start, ...c.state } as State, commands: [] as Command[] };
      const given = recordings((c as { unplayable?: Record<string, number[]> }).unplayable);
      for (const event of c.events as Event[]) result = step(result.state, event, given);
      expectStep(result, c.expect);
    });
  }
});

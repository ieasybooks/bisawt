import type { Timing } from "@bisawt/catalog";
import { describe, expect, it } from "vitest";
import cases from "./cases.json" with { type: "json" };
import { step, type Command, type Event, type State } from "./index.ts";

// How a case runs is in cases.json's "about".
const timings = (reciter: string, surah: number) => {
  const timing = (cases.timings as Record<string, Record<string, Timing>>)[reciter]?.[surah];
  if (!timing) throw new Error(`no timings for ${reciter} ${surah}`);
  return timing;
};

describe("playback rules", () => {
  for (const c of cases.cases) {
    it(c.name, () => {
      let state = { ...cases.start, ...c.state } as State;
      let commands: Command[] = [];
      for (const event of c.events as Event[]) ({ state, commands } = step(state, event, timings));
      for (const [field, value] of Object.entries(c.expect.state ?? {})) expect(state[field as keyof State], field).toEqual(value);
      expect(commands).toEqual(c.expect.commands);
    });
  }
});

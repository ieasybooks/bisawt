import { describe, expect, it } from "vitest";
import cases from "./cases.json" with { type: "json" };
import type { Timing } from "@bisawt/catalog";
import { step, type Command, type Event, type State } from "./index.ts";

// Every case starts from `start` with its own state on top, runs its events,
// and expects the last event's commands and the final state (the fields given).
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
      if (c.expect.state) expect(state).toMatchObject(c.expect.state);
      if ("places" in (c.expect.state ?? {})) expect(state.places).toEqual(c.expect.state!.places);
      expect(commands).toEqual(c.expect.commands);
    });
  }
});

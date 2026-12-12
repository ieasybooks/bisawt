import type { State } from "@bisawt/player";
import { expect, test } from "vitest";
import { paths } from "../paths";
import { stoppedOffline } from "./stopped";

const playing: State = { reciter: "a", surah: 2, ayah: 286, playing: true, places: {}, sleep: { kind: "off" }, recent: [] };
const next: State = { ...playing, surah: 3, ayah: null, playing: false };
const listed = [{ id: "a" }, { id: "b" }];
const offline = () => false;

test("playing on into a surah that can't play stops for want of a connection, on either page", () => {
  expect(stoppedOffline(playing, next, paths.listen("ar"), listed, offline)).toBe(true);
  expect(stoppedOffline(playing, next, paths.surah("ar", "a", 2), listed, offline)).toBe(true);
  // Another voice, while its ayat were open.
  expect(stoppedOffline(playing, { ...playing, reciter: "b", playing: false }, paths.surah("en", "a", 2), listed, offline)).toBe(true);
});

test("a sleep that runs out at a surah's end stops there whatever the connection", () => {
  const asleep = { ...playing, sleep: { kind: "surahEnd" } } as const;
  expect(stoppedOffline(asleep, next, paths.listen("ar"), listed, offline)).toBe(false);
  const timer = { ...playing, sleep: { kind: "timer", endsAt: 1 } } as const;
  expect(stoppedOffline(timer, next, paths.listen("ar"), listed, offline)).toBe(false);
});

test("a link opens its surah paused whatever the connection", () => {
  expect(stoppedOffline(playing, next, paths.surah("ar", "a", 3), listed, offline)).toBe(false);
});

test("a link to a reciter the catalog doesn't list yet opens its surah paused in the voice playing, whatever the connection", () => {
  expect(stoppedOffline(playing, next, paths.surah("ar", "new", 3), listed, offline)).toBe(false);
  // Another voice, while that link's surah plays.
  expect(stoppedOffline(playing, { ...playing, reciter: "b", playing: false }, paths.surah("ar", "new", 2), listed, offline)).toBe(true);
});

test("a surah that can play, or a player that wasn't playing, says nothing", () => {
  expect(stoppedOffline(playing, next, paths.listen("ar"), listed, () => true)).toBe(false);
  expect(stoppedOffline({ ...playing, playing: false }, next, paths.listen("ar"), listed, offline)).toBe(false);
});

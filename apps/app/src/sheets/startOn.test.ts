import { expect, test } from "vitest";
import { startOn } from "./startOn";

test("a download begun on Wi-Fi or with no connection is for Wi-Fi only, so it never goes on over mobile data", () => {
  expect(startOn("wifi")).toBe("wifi");
  expect(startOn("offline")).toBe("wifi");
});

test("on mobile data the row asks first", () => {
  expect(startOn("cellular")).toBe("ask");
});

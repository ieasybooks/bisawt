import { expect, test } from "vitest";
import app from "../../app.json";
import { APP_STORE_ID, LISTED, PACKAGE, SCHEME, STAND_IN, STORES } from "./stores";

const { expo } = app;

test("the app bar opens the app by its own scheme and package", () => {
  expect(SCHEME).toBe(expo.scheme);
  expect(PACKAGE).toBe(expo.android.package);
});

test("only a store with an ID is offered, by its address, and Google Play's ID is the app's package", () => {
  expect(STAND_IN).toBe(false);
  expect(Object.keys(STORES)).toEqual(LISTED);
  if (STORES.appStore) expect(STORES.appStore).toBe(`https://apps.apple.com/app/id${APP_STORE_ID}`);
  else expect(APP_STORE_ID).toBeNull();
  if (STORES.googlePlay) expect(STORES.googlePlay).toBe(`https://play.google.com/store/apps/details?id=${PACKAGE}`);
  if (STORES.appGallery) expect(STORES.appGallery).toMatch(/^https:\/\/appgallery\.huawei\.com\/app\/C\d+$/);
});

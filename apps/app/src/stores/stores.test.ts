import { expect, test } from "vitest";
import app from "../../app.json";
import store from "../../store/store.json";
import { APP_STORE_ID, STORES } from "./stores";

/** The app's ID in AppGallery Connect, which store.json gets once the app is created there. */
const appGallery = (store as { appGallery?: { appId: string } }).appGallery?.appId;

// Each store's ID is set by hand once it lists the apps (stores.ts); the apps and the release know two of them
// already, and the site must offer the same apps.
test("each store the site offers is that store's page for these apps", () => {
  if (STORES.appStore) expect(APP_STORE_ID).toMatch(/^\d+$/);
  if (STORES.googlePlay) expect(STORES.googlePlay).toBe(`https://play.google.com/store/apps/details?id=${app.expo.android.package}`);
  if (STORES.appGallery) expect(STORES.appGallery).toBe(`https://appgallery.huawei.com/app/C${appGallery}`);
});

// Its page's address puts a C before it, which a copied address brings along.
test("AppGallery's app ID is digits, as AppGallery Connect gives it", () => {
  if (appGallery !== undefined) expect(appGallery).toMatch(/^\d+$/);
});

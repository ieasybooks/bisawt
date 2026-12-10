import { AndroidConfig, XML } from "expo/config-plugins";
import { expect, test } from "vitest";
import { launchThroughAliases } from "./icons";

// MainActivity as Expo's template has it: the launcher's activity, and the app's links.
const TEMPLATE = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:name=".MainApplication" android:icon="@mipmap/ic_launcher">
    <activity android:name=".MainActivity" android:launchMode="singleTask" android:exported="true">
      <intent-filter>
        <action android:name="android.intent.action.MAIN"/>
        <category android:name="android.intent.category.LAUNCHER"/>
      </intent-filter>
      <intent-filter>
        <action android:name="android.intent.action.VIEW"/>
        <category android:name="android.intent.category.DEFAULT"/>
        <category android:name="android.intent.category.BROWSABLE"/>
        <data android:scheme="bisawt"/>
      </intent-filter>
    </activity>
  </application>
</manifest>`;

const template = async () => (await XML.parseXMLAsync(TEMPLATE)) as AndroidConfig.Manifest.AndroidManifest;
const actions = (component: { "intent-filter"?: AndroidConfig.Manifest.ManifestIntentFilter[] }) =>
  component["intent-filter"]?.flatMap((filter) => filter.action?.map((a) => a.$["android:name"]) ?? []);

test("the launcher opens MainActivity through Sky's icon alone, and links still reach MainActivity itself", async () => {
  const manifest = launchThroughAliases(await template());
  expect(actions(AndroidConfig.Manifest.getMainActivityOrThrow(manifest))).toEqual(["android.intent.action.VIEW"]);
  const aliases = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest)["activity-alias"]!;
  expect(aliases.map(({ $ }) => [$!["android:name"], $!["android:targetActivity"], $!["android:icon"], $!["android:enabled"]])).toEqual([
    [".SkyIcon", ".MainActivity", "@mipmap/ic_launcher", "true"],
    [".LightIcon", ".MainActivity", "@mipmap/ic_launcher_light", "false"],
    [".DarkIcon", ".MainActivity", "@mipmap/ic_launcher_dark", "false"],
  ]);
  for (const alias of aliases) expect(actions(alias)).toEqual(["android.intent.action.MAIN"]);
});

test("prebuilding again leaves the manifest as it was", async () => {
  const once = launchThroughAliases(await template());
  expect(launchThroughAliases(structuredClone(once))).toEqual(once);
});

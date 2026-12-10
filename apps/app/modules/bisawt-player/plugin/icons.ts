import { withDangerousMod, type ConfigPlugin } from "expo/config-plugins";
import { cpSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

/**
 * Android's launcher icon, the night sky's adaptive icon that scripts/icons.ts draws into
 * apps/app/assets/icon/android, as resources at each density in place of the template's. (iOS's is
 * app.json's ios.icon, whose day and night looks the phone switches with its appearance.) Neither follows the
 * app's theme: iOS tells the listener each time an app changes its icon, and Android changes one only by
 * turning off the launcher entry the app was opened through, which closes the app's task.
 */
const withIcons: ConfigPlugin = (config) =>
  withDangerousMod(config, [
    "android",
    (config) => {
      const res = path.join(config.modRequest.platformProjectRoot, "app/src/main/res");
      for (const dir of readdirSync(res).filter((d) => d.startsWith("mipmap-")))
        for (const file of readdirSync(path.join(res, dir)).filter((f) => f.startsWith("ic_launcher"))) rmSync(path.join(res, dir, file));
      cpSync(path.join(config.modRequest.projectRoot, "assets/icon/android"), res, { recursive: true });
      return config;
    },
  ]);

export default withIcons;

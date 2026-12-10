// The home screen's icon follows the listener's theme on iOS (apps/app/assets/icon).
// It is the native module's to change, without the rest of the player, which
// the web's text pages don't start. Android keeps one icon
// (modules/bisawt-player/plugin/icons.ts says why); the web has no such icon.
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import type { ThemeName } from "../theme";
import type { NativePlayer } from "./index";

const native = requireOptionalNativeModule<Pick<NativePlayer, "setIcon">>("BisawtPlayer");

/** Gives the home screen the icon of `theme`, unless it shows it already. */
export const showIcon = (theme: ThemeName) => Platform.OS === "ios" && native?.setIcon(theme);

// The home screen's icon follows the listener's theme (apps/app/assets/icon).
// It is the native module's to change, without the rest of the player, which
// the web's text pages don't start; the web has no such icon.
import { requireOptionalNativeModule } from "expo";
import type { ThemeName } from "../theme";
import type { NativePlayer } from "./index";

const native = requireOptionalNativeModule<Pick<NativePlayer, "setIcon">>("BisawtPlayer");

/** Gives the home screen the icon of `theme`, unless it shows it already. */
export const showIcon = (theme: ThemeName) => native?.setIcon(theme);

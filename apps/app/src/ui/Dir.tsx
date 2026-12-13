import type { ComponentProps } from "react";
import { Platform, View } from "react-native";

type Props = ComponentProps<typeof View> & { dir: "rtl" | "ltr"; lang?: string };

/**
 * A box with its own reading direction, as in Shawared: React Native Web reads
 * the `dir` attribute to resolve start and end; native layout reads the
 * `direction` style.
 */
export function Dir({ dir, lang, style, ...rest }: Props) {
  if (Platform.OS === "web") return <View {...rest} {...({ dir, lang } as object)} style={style} />;
  return <View {...rest} style={[{ direction: dir }, style]} />;
}

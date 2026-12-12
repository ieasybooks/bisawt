// The web's faded column (Faded): a CSS mask over its top and bottom.
import { View } from "react-native";
import type { FadedProps } from "./Faded";

export function Faded({ fade: [top, bottom], style, children }: FadedProps) {
  const image = `linear-gradient(to bottom, transparent, #000 ${top}px, #000 calc(100% - ${bottom}px), transparent)`;
  return <View style={[style, { maskImage: image, WebkitMaskImage: image } as object]}>{children}</View>;
}

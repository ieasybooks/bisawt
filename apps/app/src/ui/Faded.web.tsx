// The web's faded column (Faded): a CSS mask over its top and bottom.
import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

export function Faded({
  fade: [top, bottom],
  style,
  children,
}: {
  fade: [number, number];
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const image = `linear-gradient(to bottom, transparent, #000 ${top}px, #000 calc(100% - ${bottom}px), transparent)`;
  return <View style={[style, { maskImage: image, WebkitMaskImage: image } as object]}>{children}</View>;
}

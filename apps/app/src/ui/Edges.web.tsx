// The web fades a column's edges with a CSS mask instead, and loads Skia only with the ayat.
export function Edges(_: { top: number; bottom: number; width: number; fade: [number, number] }) {
  return null;
}

/** The mask that fades a column's top and bottom, `fade` being the fractions of its height that fade. */
export function edgeMask([top, bottom]: [number, number]): object {
  const image = `linear-gradient(to bottom, transparent, #000 ${top * 100}%, #000 ${(1 - bottom) * 100}%, transparent)`;
  return { maskImage: image, WebkitMaskImage: image };
}

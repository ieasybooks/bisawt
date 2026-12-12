// The phones draw with Skia's native build, which is always there.
import * as draw from "./draw";

export const loadDraw = () => Promise.resolve(draw);

import { Circle } from "react-native-svg";

/**
 * A circle's track and the arc that fills it as `p` goes from 0 to 1, clockwise
 * from the top as a clock's hand goes, in Arabic too. The ring fills with the
 * surah, a download's circle with the reciter. Drawn inside an <Svg>.
 */
export function Arc({
  cx,
  cy,
  r,
  p,
  ink,
  track,
  width,
  trackWidth,
}: {
  cx: number;
  cy: number;
  r: number;
  p: number;
  ink: string;
  track: string;
  width: number;
  trackWidth: number;
}) {
  const length = 2 * Math.PI * r;
  const filled = Math.min(1, p) * length;
  const turn = `rotate(-90 ${cx} ${cy})`;
  return (
    <>
      <Circle cx={cx} cy={cy} r={r} fill="none" stroke={track} strokeWidth={trackWidth} />
      {/* Under half a pixel the round cap would draw a dot. */}
      {filled >= 0.5 && (
        <Circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={ink}
          strokeWidth={width}
          strokeLinecap="round"
          strokeDasharray={`${length} ${length}`}
          strokeDashoffset={length - filled}
          transform={turn}
        />
      )}
    </>
  );
}

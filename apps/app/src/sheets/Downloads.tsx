// Downloads, from the ⋯ sheet on the phones: what is on the phone first, then
// everyone else, each with their size. A tick is downloaded (tap, then «حذف»,
// to remove it, and the circle drains); a filling circle is downloading and a
// dashed one waits for Wi-Fi (tap either to stop); an arrow downloads. On
// mobile data the row itself asks: now, or on Wi-Fi.
import type { Reciter } from "@bisawt/catalog";
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { size, t, type Lang } from "../i18n";
import { useConnection } from "../player";
import type { Download, Downloads as Store } from "../player/api";
import { MUTED, SECONDARY, useTheme } from "../theme";
import { Chip } from "../ui/Chip";
import { captionSize, uiFont } from "../ui/fonts";
import { GUTTER } from "../ui/Page";
import { Sheet } from "../ui/Sheet";

/** How long a removed reciter's circle takes to drain. */
const DRAIN_MS = 1200;

const bytesOf = (reciter: Reciter) => reciter.surahs.reduce((sum, surah) => sum + surah.bytes, 0);

export function Downloads({
  open,
  onClose,
  lang,
  reciters,
  downloads,
}: {
  open: boolean;
  onClose(): void;
  lang: Lang;
  reciters: readonly Reciter[];
  downloads: Store;
}) {
  const { palette } = useTheme();
  const connection = useConnection();
  const [asking, setAsking] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [draining, setDraining] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (open) return;
    setAsking(null);
    setConfirming(null);
  }, [open]);

  const sorted = useMemo(() => [...reciters].sort((a, b) => a.name[lang].localeCompare(b.name[lang], lang)), [reciters, lang]);
  const status = (id: string): Download => downloads.status[id] ?? { kind: "none" };
  const onPhone = sorted.filter((r) => status(r.id).kind !== "none" || draining.has(r.id));
  const rest = sorted.filter((r) => !onPhone.includes(r));

  const tap = (reciter: Reciter) => {
    const id = reciter.id;
    const kind = status(id).kind;
    setAsking(null);
    if (kind === "kept") {
      if (confirming !== id) return setConfirming(id);
      setConfirming(null);
      setDraining((d) => new Set(d).add(id));
      setTimeout(() => setDraining((d) => new Set([...d].filter((x) => x !== id))), DRAIN_MS);
      return downloads.remove(id);
    }
    setConfirming(null);
    if (kind === "downloading" || kind === "waiting") return downloads.remove(id);
    if (connection === "cellular") return setAsking(asking === id ? null : id);
    downloads.start(id, "now");
  };

  const row = (reciter: Reciter) => (
    <Row
      key={reciter.id}
      reciter={reciter}
      lang={lang}
      download={status(reciter.id)}
      confirming={confirming === reciter.id}
      draining={draining.has(reciter.id)}
      asking={asking === reciter.id}
      onPress={() => tap(reciter)}
      onStart={(when) => {
        setAsking(null);
        downloads.start(reciter.id, when);
      }}
    />
  );
  const heading = (label: string) => (
    <Text style={[styles.heading, { fontFamily: uiFont(lang, "medium"), fontSize: captionSize(lang), color: palette.ink }]}>{label}</Text>
  );

  return (
    <Sheet open={open} onClose={onClose} lang={lang} tall>
      <Text style={[styles.title, { fontFamily: uiFont(lang, "medium"), color: palette.ink }]}>{t(lang, "downloads")}</Text>
      <ScrollView style={styles.list} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {onPhone.length > 0 && heading(t(lang, "onPhone"))}
        {onPhone.map(row)}
        {onPhone.length > 0 && heading(t(lang, "otherReciters"))}
        {rest.map(row)}
        <Text style={[styles.note, { fontFamily: uiFont(lang), fontSize: captionSize(lang), color: palette.ink }]}>
          {t(lang, "cacheNote")}
        </Text>
      </ScrollView>
    </Sheet>
  );
}

function Row({
  reciter,
  lang,
  download,
  confirming,
  draining,
  asking,
  onPress,
  onStart,
}: {
  reciter: Reciter;
  lang: Lang;
  download: Download;
  confirming: boolean;
  draining: boolean;
  asking: boolean;
  onPress(): void;
  onStart(when: "now" | "wifi"): void;
}) {
  const { palette } = useTheme();
  const total = bytesOf(reciter);
  const name = reciter.name[lang];
  const style = t(lang, reciter.style);
  let line = `${style} · ${size(total, lang)}`;
  let label = t(lang, "download", { reciter: name });
  let icon = <GetIcon />;
  if (draining) {
    line = `${style} · ${t(lang, "removing")}`;
    icon = <Drain rtl={lang === "ar"} />;
  } else if (download.kind === "kept") {
    label = t(lang, "removeDownload", { reciter: name });
    icon = confirming ? <Chip label={t(lang, "remove")} lang={lang} on style={styles.remove} /> : <KeptIcon />;
  } else if (download.kind === "downloading") {
    const p = Math.min(1, download.bytes / total);
    line = `${style} · ${t(lang, "downloadedOf", { p: Math.round(p * 100), size: size(total, lang) })}`;
    label = t(lang, "stopDownload", { reciter: name });
    icon = <Progress p={p} rtl={lang === "ar"} />;
  } else if (download.kind === "waiting") {
    line = `${style} · ${t(lang, "waitingWifi")}`;
    label = t(lang, "stopDownload", { reciter: name });
    icon = <WaitIcon />;
  }
  return (
    <>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[styles.row, { borderBottomColor: palette.sep }, draining && styles.gone]}
      >
        <View style={styles.who}>
          <Text style={[styles.name, { fontFamily: uiFont(lang, "medium"), color: palette.ink }]}>{name}</Text>
          <Text style={[styles.line, { fontFamily: uiFont(lang), fontSize: captionSize(lang), color: palette.ink }]}>{line}</Text>
        </View>
        <View style={styles.icon}>{icon}</View>
      </Pressable>
      {asking && (
        <View style={[styles.ask, { borderBottomColor: palette.sep }]}>
          <Text style={[styles.askText, { fontFamily: uiFont(lang), color: palette.ink }]}>
            {t(lang, "onCellular", { size: size(total, lang) })}
          </Text>
          <View style={styles.chips}>
            <Chip label={t(lang, "downloadNow")} lang={lang} onPress={() => onStart("now")} />
            <Chip label={t(lang, "waitForWifi")} lang={lang} onPress={() => onStart("wifi")} />
          </View>
        </View>
      )}
    </>
  );
}

// The mocks' download controls: one circle that fills as the reciter arrives, the way the ring does.
const R = 10;
const C = 2 * Math.PI * R;

function GetIcon() {
  const { palette } = useTheme();
  return (
    <Svg
      width={26}
      height={26}
      viewBox="0 0 26 26"
      fill="none"
      stroke={palette.ink}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={SECONDARY}
    >
      <Circle cx={13} cy={13} r={R} />
      <Path d="M13 8.2v8.6M9.4 13.4 13 17l3.6-3.6" />
    </Svg>
  );
}

function KeptIcon() {
  const { palette } = useTheme();
  return (
    <Svg width={26} height={26} viewBox="0 0 26 26">
      <Circle cx={13} cy={13} r={11} fill={palette.ink} />
      <Path d="M8.6 13.3l3 3 5.8-6.2" fill="none" stroke={palette.sheet} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function Progress({ p, rtl }: { p: number; rtl: boolean }) {
  const { palette } = useTheme();
  return (
    <Svg width={26} height={26} viewBox="0 0 26 26">
      <Arc p={p} rtl={rtl} />
      <Rect x={10} y={10} width={6} height={6} rx={1.2} fill={palette.ink} />
    </Svg>
  );
}

function Arc({ p, rtl }: { p: number; rtl: boolean }) {
  const { palette } = useTheme();
  return (
    <>
      <Circle cx={13} cy={13} r={R} fill="none" stroke={palette.line} strokeWidth={1.6} />
      {p > 0.005 && (
        <Circle
          cx={13}
          cy={13}
          r={R}
          fill="none"
          stroke={palette.ink}
          strokeWidth={2}
          strokeLinecap="round"
          strokeDasharray={`${C} ${C}`}
          strokeDashoffset={C * (1 - p)}
          transform={rtl ? "matrix(-1 0 0 1 26 0) rotate(-90 13 13)" : "rotate(-90 13 13)"}
        />
      )}
    </>
  );
}

/** A removed reciter's circle empties while the files go. */
function Drain({ rtl }: { rtl: boolean }) {
  const value = useRef(new Animated.Value(1)).current;
  const [p, setP] = useState(1);
  useEffect(() => {
    const listener = value.addListener(({ value: v }) => setP(v));
    Animated.timing(value, { toValue: 0, duration: DRAIN_MS, easing: Easing.linear, useNativeDriver: false }).start();
    return () => value.removeListener(listener);
  }, [value]);
  return (
    <Svg width={26} height={26} viewBox="0 0 26 26">
      <Arc p={p} rtl={rtl} />
    </Svg>
  );
}

function WaitIcon() {
  const { palette } = useTheme();
  return (
    <Svg width={26} height={26} viewBox="0 0 26 26">
      <Circle cx={13} cy={13} r={R} fill="none" stroke={palette.ink} strokeOpacity={MUTED} strokeWidth={1.5} strokeDasharray="2.2 3" />
      <Rect x={10} y={10} width={6} height={6} rx={1.2} fill={palette.ink} opacity={SECONDARY} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, textAlign: "center", paddingBottom: 10 },
  list: { flex: 1, marginHorizontal: -GUTTER },
  content: { paddingHorizontal: GUTTER, paddingBottom: 40 },
  heading: { opacity: MUTED, paddingTop: 16, paddingBottom: 4, paddingHorizontal: 4 },
  row: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderBottomWidth: 1,
  },
  gone: { opacity: 0.5 },
  who: { flex: 1 },
  name: { fontSize: 16, lineHeight: 25 },
  line: { opacity: SECONDARY, marginTop: 1 },
  icon: { minWidth: 28, height: 28, alignItems: "center", justifyContent: "center" },
  remove: { height: 32, paddingHorizontal: 16 },
  ask: { paddingHorizontal: 4, paddingTop: 2, paddingBottom: 14, borderBottomWidth: 1, marginTop: -1 },
  askText: { fontSize: 14, marginBottom: 10 },
  chips: { flexDirection: "row", gap: 8 },
  note: { lineHeight: 22, opacity: SECONDARY, paddingTop: 16, paddingHorizontal: 4, paddingBottom: 40 },
});

import type { CSSProperties } from "react";

interface SharkConfig {
  id: string;
  art: string;
  direction: "right" | "left";
  top: string;
  durationSec: number;
  delaySec: number;
  sizeClass: string;
  colorClass: string;
  opacityClass: string;
  reducedX: string;
}

const SHARK_RIGHT_LARGE = [
  "                   /|",
  "            _.----' |",
  " \\`.    _.-'        `--.._",
  "  > `--'       ///    (o) `-.",
  " /.'    `--..____  _  _____.-'",
  "                 \\|",
].join("\n");

const SHARK_LEFT_LARGE = [
  "          |\\",
  "          | `----._",
  "   _..--''        `-._    .'/",
  ".-' (o)    \\\\\\        `--' <",
  "`-._____  _  ____..--'    `.\\",
  "          |/",
].join("\n");

const SHARK_RIGHT_MEDIUM = [
  "            /|",
  "     _..---' |",
  " \\.-'   ///  `--._",
  "  >    ///   (o)  `>",
  " /`-..____  ____.-'",
  "          \\|",
].join("\n");

const SHARK_LEFT_MEDIUM = [
  "          |\\",
  "          | `---.._",
  "    _.--''  \\\\\\    `-./",
  "  <'  (o)   \\\\\\       <",
  "   `-.____  ____..--'\\",
  "          |/",
].join("\n");

const SHARK_RIGHT_COMPACT = [
  "       /|",
  " \\.__.' `._",
  " /   '''---`>",
].join("\n");

const SHARK_LEFT_COMPACT = [
  "     |\\",
  "   _.` `.__./",
  " <'---'''   \\",
].join("\n");

const SHARKS: SharkConfig[] = [
  {
    id: "shark-1",
    art: SHARK_RIGHT_COMPACT,
    direction: "right",
    top: "10%",
    durationSec: 34,
    delaySec: -8,
    sizeClass: "text-[10px] sm:text-xs",
    colorClass: "text-sky-300/60",
    opacityClass: "opacity-55",
    reducedX: "14vw",
  },
  {
    id: "shark-2",
    art: SHARK_LEFT_MEDIUM,
    direction: "left",
    top: "23%",
    durationSec: 29,
    delaySec: -14,
    sizeClass: "text-xs sm:text-sm",
    colorClass: "text-[#38BDF8]/75",
    opacityClass: "opacity-70",
    reducedX: "68vw",
  },
  {
    id: "shark-3",
    art: SHARK_RIGHT_LARGE,
    direction: "right",
    top: "39%",
    durationSec: 36,
    delaySec: -19,
    sizeClass: "text-xs sm:text-sm md:text-base",
    colorClass: "text-[#38BDF8]/85",
    opacityClass: "opacity-80",
    reducedX: "34vw",
  },
  {
    id: "shark-4",
    art: SHARK_LEFT_LARGE,
    direction: "left",
    top: "56%",
    durationSec: 32,
    delaySec: -7,
    sizeClass: "text-xs sm:text-sm md:text-[15px]",
    colorClass: "text-sky-400/75",
    opacityClass: "opacity-75",
    reducedX: "52vw",
  },
  {
    id: "shark-5",
    art: SHARK_RIGHT_MEDIUM,
    direction: "right",
    top: "74%",
    durationSec: 27,
    delaySec: -21,
    sizeClass: "text-[11px] sm:text-xs md:text-sm",
    colorClass: "text-blue-300/65",
    opacityClass: "opacity-65",
    reducedX: "20vw",
  },
  {
    id: "shark-6",
    art: SHARK_LEFT_COMPACT,
    direction: "left",
    top: "86%",
    durationSec: 38,
    delaySec: -11,
    sizeClass: "text-[10px] sm:text-xs",
    colorClass: "text-sky-500/55",
    opacityClass: "opacity-50",
    reducedX: "74vw",
  },
];

export function AsciiSharkOcean() {
  return (
    <div
      aria-hidden="true"
      className="ocean-depth-bg pointer-events-none fixed inset-0 overflow-hidden select-none z-0"
    >
      {/* Subtle underwater ambient light shafts from surface */}
      <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[900px] h-[360px] rounded-full bg-[#38BDF8]/[0.06] blur-3xl" />
      <div className="absolute bottom-[-120px] right-[-80px] w-[560px] h-[320px] rounded-full bg-blue-600/[0.08] blur-3xl" />

      {/* Horizontal depth grid lines (ultra-subtle sonar reference) */}
      <div
        className="absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            "linear-gradient(to bottom, rgba(56, 189, 248, 0.4) 1px, transparent 1px)",
          backgroundSize: "100% 96px",
        }}
      />

      {/* Swimming ASCII Sharks across staggered ocean depths */}
      {SHARKS.map((shark) => {
        const style: CSSProperties & { "--reduced-x": string } = {
          top: shark.top,
          animationDuration: `${shark.durationSec}s`,
          animationDelay: `${shark.delaySec}s`,
          "--reduced-x": shark.reducedX,
        };

        return (
          <pre
            key={shark.id}
            style={style}
            className={`absolute left-0 font-mono leading-[1.15] tracking-normal whitespace-pre shark-glow ${
              shark.direction === "right" ? "shark-swim-right" : "shark-swim-left"
            } ${shark.sizeClass} ${shark.colorClass} ${shark.opacityClass}`}
          >
            {shark.art}
          </pre>
        );
      })}
    </div>
  );
}

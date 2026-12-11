/**
 * Original PledgeVault artwork, drawn in code: dimensional arches, steps and coins.
 * Purely decorative. It never represents campaign data.
 */
import { useId } from "react";

export type Scene = "vault" | "steps" | "orbit";
const SCENES: Scene[] = ["vault", "steps", "orbit"];

/** Same seed, same picture, on the server and in the browser. */
function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

const arch = (x: number, w: number, top: number, bottom: number) => `M${x} ${bottom}V${top + w / 2}a${w / 2} ${w / 2} 0 0 1 ${w} 0V${bottom}Z`;

export function VaultArt({ seed = "pledgevault", scene, className }: { seed?: string; scene?: Scene; className?: string }) {
  const id = useId().replace(/:/g, "");
  const h = hash(seed.toLowerCase());
  const kind = scene ?? SCENES[h % SCENES.length]!;
  const light = !scene && (h >>> 5) % 2 === 1;
  const g = (name: string) => `url(#${id}${name})`;
  const grad = (name: string, a: string, b: string, x2 = 0, y2 = 1) => (
    <linearGradient id={`${id}${name}`} x1="0" y1="0" x2={x2} y2={y2}>
      <stop offset="0" stopColor={a} />
      <stop offset="1" stopColor={b} />
    </linearGradient>
  );
  const coin = (cx: number, cy: number, r: number) => (
    <g>
      <ellipse cx={cx} cy={cy + r * 0.28} rx={r} ry={r} fill="#8d1d13" />
      <circle cx={cx} cy={cy} r={r} fill={g("red")} />
      <circle cx={cx} cy={cy} r={r * 0.68} fill="none" stroke="#fff3e6" strokeOpacity=".75" strokeWidth={r * 0.1} />
      <path d={`M${cx} ${cy - r * 0.34}l${r * 0.34} ${r * 0.34}l${-r * 0.34} ${r * 0.34}l${-r * 0.34} ${-r * 0.34}Z`} fill="#fff3e6" />
    </g>
  );

  return (
    <svg className={className} viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        {grad("sky", light ? "#fbf4e8" : "#17513d", light ? "#e0d3bd" : "#082319")}
        {grad("far", light ? "#2c6a53" : "#2e7059", light ? "#123f30" : "#0f3728")}
        {grad("near", "#fbf5ea", "#d9cbb2")}
        {grad("deep", "#0a2a1e", "#1b5440")}
        {grad("red", "#ff6a52", "#d22d1f", 1, 1)}
        <radialGradient id={`${id}glow`}>
          <stop offset="0" stopColor="#ffd9b8" stopOpacity=".75" />
          <stop offset="1" stopColor="#ffd9b8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}shadow`}>
          <stop offset="0" stopColor="#000" stopOpacity=".45" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="300" fill={g("sky")} />
      <circle cx={70 + ((h >>> 3) % 260)} cy="70" r="120" fill={g("glow")} />

      {kind === "vault" && (
        <>
          <path d={arch(34, 118, 92, 248)} fill={g("far")} />
          <path d={arch(252, 112, 116, 248)} fill={g("far")} />
          <ellipse cx="206" cy="250" rx="140" ry="16" fill={g("shadow")} />
          <path d={arch(112, 176, 46, 248)} fill={g("near")} />
          <path d={arch(136, 128, 72, 248)} fill={g("deep")} />
          <path d={arch(160, 80, 108, 248)} fill={g("red")} />
          <path d={arch(160, 80, 108, 248)} fill="none" stroke="#fff3e6" strokeOpacity=".35" strokeWidth="2" />
          <circle cx="222" cy="188" r="5" fill="#fff3e6" />
          {coin(88, 222, 24)}
        </>
      )}

      {kind === "steps" && (
        <>
          <ellipse cx="220" cy="252" rx="190" ry="18" fill={g("shadow")} />
          {[0, 1, 2, 3].map((i) => (
            <g key={i}>
              <path d={`M${54 + i * 74} ${214 - i * 38}l14 -12h62l-14 12Z`} fill="#fffaf0" />
              <rect x={54 + i * 74} y={214 - i * 38} width="62" height={36 + i * 38} fill={i === 3 ? g("red") : g("near")} />
              <path d={`M${116 + i * 74} ${214 - i * 38}l14 -12v${36 + i * 38}l-14 12Z`} fill={i === 3 ? "#9c2216" : "#b7a88d"} />
            </g>
          ))}
          <path d={arch(282, 50, 38, 88)} fill={g("deep")} />
          {coin(88, 176, 22)}
          {coin(168, 130, 16)}
        </>
      )}

      {kind === "orbit" && (
        <>
          <path d={arch(96, 208, 40, 248)} fill={g("far")} />
          <path d={arch(126, 148, 72, 248)} fill={g("deep")} />
          <ellipse cx="200" cy="156" rx="150" ry="46" fill="none" stroke="#e8dcc6" strokeOpacity=".8" strokeWidth="2.5" transform="rotate(-12 200 156)" />
          <ellipse cx="200" cy="248" rx="100" ry="14" fill={g("shadow")} />
          <circle cx="200" cy="156" r="52" fill={g("near")} />
          <circle cx="200" cy="156" r="30" fill={g("deep")} />
          <circle cx="200" cy="156" r="10" fill="#fff3e6" />
          {coin(66, 192, 22)}
          {coin(336, 112, 18)}
        </>
      )}

      <rect y="248" width="400" height="52" fill={light ? "#123f30" : "#061b13"} />
      <path d="M0 262h400M0 280h400" stroke="#efe7da" strokeOpacity=".1" strokeWidth="2" />
    </svg>
  );
}

export function VaultMark() {
  return (
    <svg className="pv-mark" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 22V11a10 10 0 0 1 20 0v11Z" fill="#efe7da" />
      <path d="M5.5 22V11.5a6.5 6.5 0 0 1 13 0V22Z" fill="#0f3728" />
      <path d="M8.5 22v-9a3.5 3.5 0 0 1 7 0v9Z" fill="#e6392b" />
    </svg>
  );
}

import { createElement } from "react";
import type { ReactNode } from "react";
import type { LegoSilhouette } from "../types/planner.ts";

interface LegoArtworkProps {
  silhouette: LegoSilhouette;
  primaryColor: string;
  accentColor: string;
  /** Render inside a tailored viewBox or explicit dimensions */
  width?: number | string;
  height?: number | string;
  /** When true, scale silhouette to span container width naturally (for wide top-shelf models) */
  stretchWide?: boolean;
  className?: string;
}

/**
 * Clean architectural SVG silhouettes for Lego display models so shelves
 * read like a curated interior catalog instead of plain rectangles.
 *
 * The six element helpers below exist because the formatter wraps any
 * element over 100 chars one-attribute-per-line, and the repeated
 * stroke/strokeWidth pair pushed most elements over that limit. With
 * `sw` implying the shared outline stroke, each shape element fits on
 * one line and the geometry reads as a table. Helpers emit attributes
 * in the same order as the hand-written originals, so the rendered
 * SVG is unchanged.
 */
const STROKE = "rgba(24, 20, 16, 0.34)";

type Num = string | number;
/** fill/stroke paint; `sw` (stroke width) also turns the outline on,
 *  in the shared STROKE color unless `stroke` overrides it. */
type Paint = { fill?: string; stroke?: string; sw?: string; opacity?: string };
const outline = ({ stroke, sw }: Paint) => ({
  stroke: stroke ?? (sw ? STROKE : undefined),
  strokeWidth: sw,
});

type RProps = Paint & { x: Num; y: Num; w: Num; h: Num; rx?: Num };
const R = ({ x, y, w, h, rx, fill, opacity, ...paint }: RProps) =>
  createElement("rect", { x, y, width: w, height: h, rx, fill, ...outline(paint), opacity });

type PProps = Paint & { d: string; cap?: boolean };
const P = ({ d, fill, cap, opacity, ...paint }: PProps) =>
  createElement("path", {
    d,
    fill,
    ...outline(paint),
    strokeLinecap: cap ? "round" : undefined,
    opacity,
  });

type PolyProps = Paint & { pts: string };
const Poly = ({ pts, fill, opacity, ...paint }: PolyProps) =>
  createElement("polygon", { points: pts, fill, ...outline(paint), opacity });

type EProps = Paint & { cx: Num; cy: Num; rx: Num; ry: Num };
const E = ({ cx, cy, rx, ry, fill, ...paint }: EProps) =>
  createElement("ellipse", { cx, cy, rx, ry, fill, ...outline(paint) });

type CProps = Paint & { cx: Num; cy: Num; r: Num };
const C = ({ cx, cy, r, fill, opacity, ...paint }: CProps) =>
  createElement("circle", { cx, cy, r, fill, ...outline(paint), opacity });

type LProps = Paint & { x1: Num; y1: Num; x2: Num; y2: Num; cap?: boolean };
const L = ({ x1, y1, x2, y2, cap, ...paint }: LProps) =>
  createElement("line", {
    x1,
    y1,
    x2,
    y2,
    ...outline(paint),
    strokeLinecap: cap ? "round" : undefined,
  });

type Shape = (primary: string, accent: string) => ReactNode;

const SHAPES: Record<LegoSilhouette, Shape> = {
  titanic: (primary, accent) => (
    <g>
      {/* Stand */}
      <R x="18" y="88" w="6" h="8" rx="1" fill="#2c2926" />
      <R x="76" y="88" w="6" h="8" rx="1" fill="#2c2926" />
      {/* Funnels */}
      <R x="28" y="24" w="6" h="24" rx="1" fill="#c78a4b" sw="1.2" />
      <R x="28" y="24" w="6" h="6" fill="#26282b" />
      <R x="41" y="24" w="6" h="24" rx="1" fill="#c78a4b" sw="1.2" />
      <R x="41" y="24" w="6" h="6" fill="#26282b" />
      <R x="54" y="24" w="6" h="24" rx="1" fill="#c78a4b" sw="1.2" />
      <R x="54" y="24" w="6" h="6" fill="#26282b" />
      <R x="67" y="24" w="6" h="24" rx="1" fill="#c78a4b" sw="1.2" />
      <R x="67" y="24" w="6" h="6" fill="#26282b" />
      {/* Superstructure */}
      <R x="18" y="47" w="64" h="17" rx="1.5" fill="#f2efe9" sw="1.2" />
      <R x="22" y="51" w="56" h="3" fill="rgba(40,40,40,0.22)" />
      <R x="22" y="57" w="56" h="3" fill="rgba(40,40,40,0.18)" />
      {/* Hull */}
      <P d="M3 62 L97 62 L92 84 L8 84 Z" fill={primary} sw="1.4" />
      <P d="M6 76 L94 76 L91 88 L9 88 Z" fill={accent} sw="1" />
      {/* Masts */}
      <L x1="17" y1="62" x2="15" y2="14" stroke="#7e664b" sw="1.6" />
      <L x1="84" y1="62" x2="86" y2="16" stroke="#7e664b" sw="1.6" />
    </g>
  ),
  plane: (primary, accent) => (
    <g>
      {/* Stand */}
      <L x1="50" y1="68" x2="50" y2="92" stroke="#2c2926" sw="3.5" />
      <R x="34" y="90" w="32" h="5" rx="1.5" fill="#2c2926" />
      {/* Delta Wing */}
      <Poly pts="8,68 92,68 72,54 28,54" fill={primary} sw="1.4" />
      {/* Fuselage */}
      <P d="M4 62 Q18 52 50 52 L92 52 L98 58 L92 65 L4 65 Z" fill={primary} sw="1.4" />
      <R x="22" y="56" w="58" h="3.2" rx="1" fill={accent} />
      {/* Tail fin */}
      <Poly pts="78,52 94,52 96,26 86,26" fill={primary} sw="1.4" />
      <Poly pts="86,26 96,26 95.5,33 84.5,33" fill={accent} />
    </g>
  ),
  falcon: (primary, accent) => (
    <g>
      <E cx="50" cy="58" rx="44" ry="26" fill={primary} sw="1.6" />
      {/* Mandibles */}
      <Poly pts="4,48 26,39 26,53 4,56" fill={primary} sw="1.3" />
      <Poly pts="4,64 26,59 26,71 4,70" fill={primary} sw="1.3" />
      {/* Cockpit */}
      <R x="24" y="24" w="16" h="9" rx="3" fill={primary} sw="1.2" />
      <C cx="50" cy="58" r="11" fill="#7c7a76" sw="1.2" />
      <C cx="50" cy="58" r="5" fill={accent} />
      {/* Details */}
      <C cx="67" cy="48" r="3" fill={accent} />
      <C cx="72" cy="65" r="3" fill="#63605b" />
      <R x="86" y="52" w="6" h="12" rx="2" fill="#6fa9c9" opacity="0.7" />
    </g>
  ),
  walker: (primary, accent) => (
    <g>
      {/* Legs */}
      <L x1="30" y1="48" x2="22" y2="95" stroke={primary} sw="6" cap />
      <L x1="42" y1="48" x2="40" y2="95" stroke={accent} sw="5.5" cap />
      <L x1="64" y1="48" x2="62" y2="95" stroke={accent} sw="5.5" cap />
      <L x1="76" y1="48" x2="84" y2="95" stroke={primary} sw="6" cap />
      {/* Feet */}
      <R x="15" y="90" w="14" h="6" rx="2" fill={accent} sw="1" />
      <R x="33" y="90" w="14" h="6" rx="2" fill={accent} sw="1" />
      <R x="55" y="90" w="14" h="6" rx="2" fill={accent} sw="1" />
      <R x="77" y="90" w="14" h="6" rx="2" fill={accent} sw="1" />
      {/* Body */}
      <P d="M24 22 L76 22 L82 48 L18 48 Z" fill={primary} sw="1.6" />
      <R x="32" y="29" w="36" h="12" rx="2" fill="#8b9094" sw="1" />
      {/* Neck & Head */}
      <R x="11" y="28" w="14" h="10" rx="2" fill={accent} />
      <P d="M4 22 L16 20 L18 39 L4 36 Z" fill={primary} sw="1.5" />
      <R x="6" y="26" w="5" h="3" fill="#c94335" />
    </g>
  ),
  ship: (primary, accent) => (
    <g>
      <Poly pts="10,60 90,60 72,44 28,44" fill={primary} sw="1.5" />
      <Poly pts="6,42 40,56 36,64 6,52" fill={primary} sw="1.2" />
      <Poly pts="94,42 60,56 64,64 94,52" fill={primary} sw="1.2" />
      <R x="44" y="42" w="12" h="24" rx="4" fill={primary} sw="1.3" />
      <R x="46" y="48" w="8" h="8" rx="1.5" fill="#2c353d" />
      <R x="16" y="48" w="18" h="4" fill={accent} />
      <R x="66" y="48" w="18" h="4" fill={accent} />
    </g>
  ),
  helmet: (primary, accent) => (
    <g>
      {/* Stand */}
      <R x="32" y="85" w="36" h="9" rx="1.5" fill="#262422" />
      <R x="44" y="70" w="12" h="16" fill="#3a3632" />
      {/* Helmet dome */}
      <P
        d="M22 68 L22 44 C22 22 34 12 50 12 C66 12 78 22 78 44 L78 68 L68 74 L32 74 Z"
        fill={primary}
        sw="1.6"
      />
      {/* Visor */}
      <P d="M28 44 L72 44 L66 56 L50 52 L34 56 Z" fill={accent} sw="1" />
      <R x="46" y="54" w="8" h="14" rx="1.5" fill={accent} />
      <P d="M35 28 Q50 18 65 28" fill="none" stroke="rgba(255,255,255,0.22)" sw="3" />
    </g>
  ),
  droid: (primary, accent) => (
    <g>
      {/* Legs */}
      <R x="20" y="44" w="12" h="46" rx="2" fill={primary} sw="1.4" />
      <R x="68" y="44" w="12" h="46" rx="2" fill={primary} sw="1.4" />
      <Poly pts="16,90 36,90 32,82 20,82" fill={primary} sw="1.2" />
      <Poly pts="64,90 84,90 80,82 68,82" fill={primary} sw="1.2" />
      {/* Body */}
      <R x="30" y="40" w="40" h="44" rx="2" fill={primary} sw="1.5" />
      <R x="38" y="48" w="24" h="5" rx="1" fill={accent} />
      <R x="38" y="57" w="24" h="5" rx="1" fill={accent} />
      {/* Dome */}
      <P d="M30 40 C30 16 70 16 70 40 Z" fill="#cfd5db" sw="1.5" />
      <R x="43" y="25" w="14" h="9" rx="2" fill={accent} />
      <C cx="50" cy="29.5" r="3" fill="#1e2226" />
      <C cx="59" cy="36" r="2.5" fill="#b84239" />
    </g>
  ),
  modular: (primary, accent) => (
    <g>
      {/* Baseplate */}
      <R x="8" y="88" w="84" h="7" rx="1" fill="#7c7a74" sw="1" />
      {/* Ground floor */}
      <R x="12" y="62" w="76" h="26" fill={accent} sw="1.4" />
      <R x="19" y="69" w="16" h="19" rx="1" fill="#f3efe6" sw="1" />
      <R x="42" y="69" w="16" h="19" rx="1" fill="#3a332d" />
      <R x="65" y="69" w="16" h="13" rx="1" fill="#f3efe6" sw="1" />
      {/* Upper floor */}
      <R x="12" y="34" w="76" h="28" fill={primary} sw="1.4" />
      <R x="19" y="41" w="13" h="14" rx="1.5" fill="#f5efe4" sw="1" />
      <R x="43.5" y="41" w="13" h="14" rx="1.5" fill="#f5efe4" sw="1" />
      <R x="68" y="41" w="13" h="14" rx="1.5" fill="#f5efe4" sw="1" />
      {/* Roof cornice & dome */}
      <R x="9" y="29" w="82" h="6" rx="1" fill="#dfd8cd" sw="1.2" />
      <P d="M26 29 C26 11 74 11 74 29 Z" fill={accent} sw="1.4" />
      <R x="47" y="9" w="6" h="7" fill="#c7a052" />
    </g>
  ),
  tower: (primary, accent) => (
    <g>
      {/* Rock base */}
      <P d="M16 94 L22 72 L78 72 L84 94 Z" fill="#5e6870" sw="1.4" />
      {/* Cottage */}
      <R x="24" y="60" w="24" h="14" fill="#d4cdc2" sw="1.2" />
      <Poly pts="22,60 36,48 50,60" fill={accent} sw="1.2" />
      {/* Lighthouse tower */}
      <P d="M50 72 L54 24 L70 24 L74 72 Z" fill={primary} sw="1.5" />
      <R x="52" y="46" w="20" h="8" fill="#a84438" />
      {/* Lantern room */}
      <R x="51" y="18" w="22" h="6" rx="1" fill="#2d3238" />
      <R x="55" y="10" w="14" h="9" fill="#f7dc88" sw="1.2" />
      <Poly pts="52,11 62,2 72,11" fill="#2d3238" />
    </g>
  ),
  bonsai: (primary, accent) => (
    <g>
      {/* Pot & legs */}
      <R x="24" y="72" w="52" h="18" rx="2" fill="#2d2926" sw="1.3" />
      <R x="20" y="68" w="60" h="5" rx="1" fill="#3a3531" />
      {/* Trunk */}
      <P d="M44 68 C42 54 56 48 48 34 C44 27 32 30 30 36" fill="none" stroke={accent} sw="8" cap />
      <P d="M48 44 C56 38 66 39 70 44" fill="none" stroke={accent} sw="5.5" cap />
      {/* Blossom canopy */}
      <E cx="44" cy="24" rx="22" ry="12" fill={primary} sw="1.2" />
      <E cx="66" cy="36" rx="16" ry="9" fill={primary} sw="1.2" />
      <E cx="26" cy="34" rx="13" ry="8" fill={primary} sw="1.2" />
    </g>
  ),
  orchid: (primary, accent) => (
    <g>
      {/* Fluted ceramic pot */}
      <P d="M30 64 L70 64 L64 93 L36 93 Z" fill="#5e707d" sw="1.4" />
      <R x="28" y="61" w="44" h="5" rx="1.5" fill="#708492" />
      {/* Leaves */}
      <P d="M46 62 Q24 56 18 46 Q34 48 48 62 Z" fill={accent} sw="1" />
      <P d="M54 62 Q76 54 82 46 Q66 48 52 62 Z" fill={accent} sw="1" />
      {/* Stems */}
      <P d="M48 61 Q38 40 34 18" fill="none" stroke={accent} sw="2.8" />
      <P d="M52 61 Q64 38 68 16" fill="none" stroke={accent} sw="2.8" />
      {/* Flowers */}
      {[
        [34, 18],
        [42, 32],
        [68, 16],
        [62, 29],
        [54, 42],
      ].map(([cx, cy], idx) => (
        <g key={idx}>
          <C cx={cx} cy={cy} r="9" fill={primary} sw="1.1" />
          <C cx={cx} cy={cy} r="3" fill="#c75d8c" />
        </g>
      ))}
    </g>
  ),
  bouquet: (primary, accent) => (
    <g>
      {/* Vase */}
      <P d="M34 56 L66 56 L62 94 L38 94 Z" fill="rgba(220, 232, 238, 0.85)" sw="1.4" />
      {/* Stems */}
      <L x1="42" y1="56" x2="26" y2="28" stroke={accent} sw="3" />
      <L x1="48" y1="56" x2="46" y2="18" stroke={accent} sw="3" />
      <L x1="54" y1="56" x2="66" y2="22" stroke={accent} sw="3" />
      <L x1="58" y1="56" x2="76" y2="34" stroke={accent} sw="3" />
      {/* Roses */}
      {[
        [26, 26],
        [46, 17],
        [66, 21],
        [76, 33],
        [36, 36],
        [56, 35],
      ].map(([cx, cy], idx) => (
        <g key={idx}>
          <C cx={cx} cy={cy} r="10.5" fill={primary} sw="1.1" />
          <C cx={cx} cy={cy} r="4.5" fill="#7d1f26" opacity="0.55" />
        </g>
      ))}
    </g>
  ),
  car: (primary, accent) => (
    <g>
      <P
        d="M8 66 L14 52 L34 48 L48 34 L72 34 L86 48 L94 56 L94 68 L8 68 Z"
        fill={primary}
        sw="1.5"
      />
      <Poly pts="38,48 50,37 69,37 78,48" fill="#2b3137" opacity="0.85" />
      <R x="6" y="54" w="6" h="4" fill="#f7e39c" />
      <R x="89" y="54" w="6" h="4" fill="#d94436" />
      {/* Wheels */}
      <C cx="26" cy="68" r="12" fill={accent} sw="1.4" />
      <C cx="26" cy="68" r="5.5" fill="#c9c6be" />
      <C cx="76" cy="68" r="12" fill={accent} sw="1.4" />
      <C cx="76" cy="68" r="5.5" fill="#c9c6be" />
    </g>
  ),
  rocket: (primary, accent) => (
    <g>
      <R x="14" y="64" w="8" h="10" rx="1" fill="#2d2b29" />
      <R x="76" y="64" w="8" h="10" rx="1" fill="#2d2b29" />
      <P d="M6 48 L84 48 L96 55 L84 62 L6 62 Z" fill={primary} sw="1.4" />
      <R x="20" y="48" w="10" h="14" fill={accent} />
      <R x="46" y="48" w="8" h="14" fill={accent} />
      <R x="69" y="48" w="6" h="14" fill={accent} />
      <Poly pts="6,48 16,42 16,68 6,62" fill="#3a3d42" />
      <R x="88" y="52" w="10" h="6" rx="1" fill="#9c9ea1" />
    </g>
  ),
  cabin: (primary, accent) => (
    <g>
      <R x="8" y="84" w="84" h="9" rx="1.5" fill={accent} sw="1" />
      {/* Trees */}
      <Poly pts="10,84 19,52 28,84" fill="#4f6d43" sw="1" />
      <Poly pts="72,84 82,48 92,84" fill="#4f6d43" sw="1" />
      {/* A-Frame Roof */}
      <Poly pts="22,84 50,18 78,84" fill={primary} sw="1.6" />
      <Poly pts="34,84 50,42 66,84" fill="#d8b98a" sw="1.2" />
      <Poly pts="44,54 56,54 50,40" fill="#f5dc99" />
      <R x="45" y="64" w="10" h="20" rx="1" fill="#68432b" />
    </g>
  ),
  castle: (primary, accent) => (
    <g>
      <R x="8" y="76" w="84" h="18" rx="2" fill="#5e6858" sw="1.2" />
      {/* Main keep */}
      <R x="18" y="44" w="64" h="34" fill={primary} sw="1.4" />
      {/* Roofs & spires */}
      <Poly pts="14,44 26,18 38,44" fill={accent} sw="1.2" />
      <Poly pts="38,44 50,10 62,44" fill={accent} sw="1.3" />
      <Poly pts="62,44 74,22 86,44" fill={accent} sw="1.2" />
      <R x="46" y="60" w="8" h="18" rx="4" fill="#3a332d" />
      <R x="26" y="54" w="6" h="10" rx="1" fill="#f3e5b2" />
      <R x="68" y="54" w="6" h="10" rx="1" fill="#f3e5b2" />
    </g>
  ),
  pyramid: (primary, accent) => (
    <g>
      <R x="8" y="78" w="84" h="12" rx="1" fill={accent} sw="1" />
      <Poly pts="14,78 50,20 86,78" fill={primary} sw="1.6" />
      <Poly pts="50,20 86,78 56,78" fill="rgba(40,32,20,0.12)" />
      <Poly pts="44,30 50,20 56,30" fill="#e5c774" sw="1" />
    </g>
  ),
  frame: (primary, accent) => (
    <g>
      <R x="8" y="14" w="84" h="72" rx="2" fill="#2c2926" sw="1.5" />
      <R x="14" y="20" w="72" h="60" fill={primary} />
      {/* Painterly swirls */}
      <P d="M14 58 Q32 42 50 56 T86 48 L86 80 L14 80 Z" fill={accent} opacity="0.88" />
      <C cx="38" cy="37" r="9" fill="none" stroke="#f0d984" sw="3.5" />
      <C cx="71" cy="31" r="6" fill="#f2df8a" />
      <P d="M14 68 Q34 58 54 70 T86 62" fill="none" stroke="#f7f4eb" sw="3" opacity="0.85" />
    </g>
  ),
  retro: (primary, accent) => (
    <g>
      <R x="14" y="24" w="72" h="62" rx="6" fill={primary} sw="1.6" />
      <R x="22" y="34" w="38" h="42" rx="3" fill={accent} sw="1.2" />
      <L x1="25" y1="42" x2="57" y2="42" sw="2" />
      <L x1="25" y1="50" x2="57" y2="50" sw="2" />
      <L x1="25" y1="58" x2="57" y2="58" sw="2" />
      <L x1="25" y1="66" x2="57" y2="66" sw="2" />
      <C cx="73" cy="43" r="6.5" fill="#2c2926" />
      <C cx="73" cy="64" r="6.5" fill="#2c2926" />
      <L x1="24" y1="24" x2="76" y2="10" stroke="#423e39" sw="2.5" cap />
    </g>
  ),
  figures: (primary, accent) => (
    <g>
      <R x="10" y="84" w="80" h="8" rx="1.5" fill="#2c2926" />
      {[22, 42, 62].map((x, idx) => (
        <g key={idx}>
          <R x={x} y="32" w="16" h="20" rx="2.5" fill={idx === 1 ? accent : primary} sw="1.2" />
          <R x={x + 1} y="52" w="14" h="20" rx="1" fill={idx === 1 ? primary : accent} sw="1.2" />
          <R x={x + 2} y="72" w="12" h="12" fill="#3a3d42" />
          <C cx={x + 5.5} cy="41" r="1.6" fill="#24201c" />
          <C cx={x + 10.5} cy="41" r="1.6" fill="#24201c" />
        </g>
      ))}
    </g>
  ),
  diorama: (primary, accent) => (
    <g>
      <R x="8" y="72" w="84" h="18" rx="1.5" fill="#262422" sw="1.2" />
      <R x="12" y="40" w="76" h="32" fill={primary} sw="1.3" />
      <R x="18" y="48" w="22" h="24" fill={accent} sw="1" />
      <R x="46" y="44" w="16" h="28" fill="#5e6469" sw="1" />
      <Poly pts="68,72 78,42 86,72" fill={accent} sw="1" />
    </g>
  ),
  generic: (primary, accent) => (
    <g>
      <R x="16" y="42" w="68" h="44" rx="3" fill={primary} sw="1.5" />
      <R x="26" y="28" w="14" h="14" rx="2" fill={accent} sw="1.2" />
      <R x="44" y="28" w="14" h="14" rx="2" fill={primary} sw="1.2" />
      <R x="62" y="28" w="14" h="14" rx="2" fill={accent} sw="1.2" />
      <C cx="33" cy="58" r="5" fill="rgba(255,255,255,0.28)" />
      <C cx="50" cy="58" r="5" fill="rgba(255,255,255,0.28)" />
      <C cx="67" cy="58" r="5" fill="rgba(255,255,255,0.28)" />
    </g>
  ),
};

const STRETCH_VIEWBOXES: Partial<Record<LegoSilhouette, string>> = {
  titanic: "2 14 96 82",
  rocket: "4 40 94 36",
  plane: "2 24 96 72",
  falcon: "2 22 96 64",
  car: "4 32 92 50",
};

export function LegoArtwork({
  silhouette,
  primaryColor,
  accentColor,
  width = "100%",
  height = "100%",
  stretchWide = false,
  className,
}: LegoArtworkProps) {
  return (
    <svg
      viewBox={stretchWide ? (STRETCH_VIEWBOXES[silhouette] ?? "0 0 100 100") : "0 0 100 100"}
      width={width}
      height={height}
      className={className}
      preserveAspectRatio={stretchWide ? "none" : "xMidYMax meet"}
      aria-hidden="true"
    >
      {SHAPES[silhouette](primaryColor, accentColor)}
    </svg>
  );
}

export type MeasurementUnit = "cm" | "in";

export type KallaxModelId = "1x3" | "1x4" | "2x2" | "2x3" | "2x4" | "3x4" | "4x4" | "5x5";

export type KallaxFinishId = "white" | "oak" | "birch" | "walnut" | "black-brown" | "grey-green";

export type CubbyInsertType =
  | "open"
  | "glass-door"
  | "glass-shelf"
  | "drawers"
  | "cabinet-door"
  | "riser";

export type MountMode = "floor" | "underframe" | "wall-mounted";

export type WallPaintId = "plaster" | "gallery" | "sage" | "sand" | "terracotta" | "slate";

export type LedWarmth = "warm" | "neutral" | "soft-amber";

export type LegoTheme =
  | "Star Wars"
  | "Icons & Modulars"
  | "Botanicals"
  | "Technic & Cars"
  | "Ideas & Architecture"
  | "Harry Potter"
  | "Art & Wall"
  | "BrickHeadz & Mini";

export type LegoSilhouette =
  | "ship"
  | "falcon"
  | "walker"
  | "helmet"
  | "droid"
  | "modular"
  | "tower"
  | "bonsai"
  | "orchid"
  | "bouquet"
  | "car"
  | "plane"
  | "titanic"
  | "rocket"
  | "cabin"
  | "castle"
  | "pyramid"
  | "frame"
  | "retro"
  | "figures"
  | "diorama"
  | "generic";

export interface DimensionsCm {
  width: number;
  depth: number;
  height: number;
}

export interface KallaxModelSpec {
  id: KallaxModelId;
  name: string;
  articleHint: string;
  /** Default cols (horizontal cubbies) when upright */
  cols: number;
  /** Default rows (vertical cubbies) when upright */
  rows: number;
  canRotate: boolean;
  canUseUnderframe: boolean;
  canWallMount: boolean;
  priceEstimateUsd: number;
  maxLoadPerCubbyKg: number;
  maxTopLoadKg: number;
  recommendedNotes: string;
}

export interface KallaxFinishSpec {
  id: KallaxFinishId;
  name: string;
  shortName: string;
  frameColor: string;
  frameEdge: string;
  innerColor: string;
  backShadow: string;
  grainOpacity: number;
}

export interface CubbyInsertSpec {
  id: CubbyInsertType;
  name: string;
  shortName: string;
  description: string;
  priceEstimateUsd: number;
  /** Reduces inner opening dimensions when installed */
  widthReductionCm: number;
  heightReductionCm: number;
  depthReductionCm: number;
  allowsDisplay: boolean;
  splitsHorizontally: boolean;
  dustProtected: boolean;
}

export interface CubbyState {
  insert: CubbyInsertType;
  ledOn: boolean;
}

export interface KallaxUnitInstance {
  id: string;
  modelId: KallaxModelId;
  finishId: KallaxFinishId;
  rotated: boolean;
  mountMode: MountMode;
  /** Distance from left edge of wall to left edge of unit (cm) */
  xCm: number;
  /** Distance from floor to bottom edge of unit frame (excluding underframe legs, cm) */
  yCm: number;
  /** Keyed by `${row}-${col}` where row 0 is top row */
  cubbies: Record<string, CubbyState>;
}

export interface LegoSet {
  id: string;
  setNumber: string;
  name: string;
  theme: LegoTheme;
  pieces: number;
  /** Width x Depth x Height in cm in standard display orientation */
  dims: DimensionsCm;
  primaryColor: string;
  accentColor: string;
  silhouette: LegoSilhouette;
  /** If true, set looks best on top of a unit or exceeds standard cubby size */
  preferTop?: boolean;
  /** If true, set can be rotated 90 degrees around Y (swap W and D) */
  canTurnSideways?: boolean;
  /** If true, set can also stand on its narrow side (for rockets like Saturn V) */
  altDims?: DimensionsCm;
  altLabel?: string;
  notes?: string;
}

/** Which vertical slice of a cubby a set occupies; also the fit-height input. */
export type CubbyTier = "full" | "bottom" | "top";

export type PlacedTarget =
  | {
      kind: "cubby";
      unitId: string;
      row: number;
      col: number;
      tier: CubbyTier;
    }
  | {
      kind: "top";
      unitId: string;
      /** Horizontal offset from left edge of unit (cm) */
      offsetXCm: number;
    };

export interface PlacedSet {
  setId: string;
  target: PlacedTarget;
  /** Swap width and depth (turned sideways) */
  sideways?: boolean;
  /** Use alternate orientation (e.g. vertical vs horizontal rocket) */
  useAltOrientation?: boolean;
}

export interface WallConfig {
  widthCm: number;
  heightCm: number;
  baseboardHeightCm: number;
  paintId: WallPaintId;
  ledWarmth: LedWarmth;
  showDimensions: boolean;
  showCenterGuide: boolean;
  nightPreview: boolean;
}

export interface WallPaintSpec {
  id: WallPaintId;
  name: string;
  surface: string;
  surfaceNight: string;
  baseboard: string;
  floor: string;
  textMuted: string;
}

export interface PlannerState {
  name: string;
  wall: WallConfig;
  units: KallaxUnitInstance[];
  placedSets: PlacedSet[];
  customSets: LegoSet[];
  preferredFinish: KallaxFinishId;
  activePresetId: string | null;
}

export type FitSeverity = "perfect" | "tight" | "overhang" | "blocked" | "too-large";

export interface FitResult {
  severity: FitSeverity;
  fits: boolean;
  effectiveDims: DimensionsCm;
  clearanceW: number;
  clearanceH: number;
  clearanceD: number;
  label: string;
  detail: string;
  suggestion?: string;
}

export interface ScoreMetric {
  id: string;
  label: string;
  score: number;
  max: number;
  summary: string;
}

export interface CoachingTip {
  id: string;
  tone: "positive" | "info" | "warn";
  title: string;
  detail: string;
}

export interface WallScoreBreakdown {
  total: number;
  grade: "Museum-Grade" | "Curated" | "Balanced" | "Needs Tuning" | "Work in Progress";
  metrics: ScoreMetric[];
  tips: CoachingTip[];
  fitCounts: {
    perfect: number;
    tight: number;
    overhang: number;
    tooLarge: number;
  };
}

export interface PresetLayout {
  id: string;
  name: string;
  state: PlannerState;
}

export type StarClass =
  | 'O-CLASS BLUE GIANT'
  | 'B-CLASS AZURE STAR'
  | 'A-CLASS WHITE STAR'
  | 'G-CLASS YELLOW STAR'
  | 'K-CLASS AMBER DWARF'
  | 'M-CLASS RED DWARF'
  | 'NEUTRON PULSAR'
  | 'BINARY SYSTEM'
  | 'SINGULARITY';

export type PlanetBiome =
  | 'terran'
  | 'oceanic'
  | 'volcanic'
  | 'cryo'
  | 'arid'
  | 'toxic'
  | 'gas_giant'
  | 'crystalline'
  | 'shattered';

export type AnomalyKind =
  | 'monolith'
  | 'dyson_shard'
  | 'wormhole'
  | 'leviathan'
  | 'derelict_probe'
  | 'crystal_nexus';

export interface NebulaPalette {
  name: string;
  primary: [number, number, number];
  secondary: [number, number, number];
  accent: [number, number, number];
  density: number;
}

export interface GalaxyStarNode {
  id: string;
  seed: number;
  name: string;
  x: number; // light-years in galactic space (-150..150)
  y: number; // height (-25..25)
  z: number; // (-150..150)
  starClass: StarClass;
  colorHex: string;
  secondaryColorHex?: string;
  luminosity: number;
  hasAnomalySignal: boolean;
  dangerRating: number;
  sectorName: string;
}

export interface MoonData {
  id: string;
  name: string;
  radius: number;
  orbitRadius: number;
  orbitSpeed: number;
  orbitPhase: number;
  orbitInclination: number;
  biome: PlanetBiome;
  seed: number;
  colorA: [number, number, number];
  colorB: [number, number, number];
  colorC: [number, number, number];
}

export interface PlanetData {
  id: string;
  name: string;
  biome: PlanetBiome;
  biomeLabel: string;
  seed: number;
  radius: number;
  orbitRadius: number;
  orbitSpeed: number;
  orbitPhase: number;
  orbitInclination: number;
  rotationSpeed: number;
  axialTilt: number;
  hasAtmosphere: boolean;
  atmosphereColor: [number, number, number];
  atmosphereDensity: number;
  hasClouds: boolean;
  cloudColor: [number, number, number];
  hasRings: boolean;
  ringInnerRadius: number;
  ringOuterRadius: number;
  ringColorA: [number, number, number];
  ringColorB: [number, number, number];
  hasNightLights: boolean;
  nightLightColor: [number, number, number];
  colorA: [number, number, number]; // deep ocean / low elevation
  colorB: [number, number, number]; // mid land / bands
  colorC: [number, number, number]; // highlands / peaks / magma
  gravityG: number;
  tempKelvin: number;
  atmosphereComp: string;
  biosphere: string;
  lore: string;
  scanReward: number;
  moons: MoonData[];
}

export interface AnomalyData {
  id: string;
  name: string;
  kind: AnomalyKind;
  kindLabel: string;
  seed: number;
  position: [number, number, number];
  scale: number;
  colorHex: string;
  secondaryHex: string;
  transmission: string;
  lore: string;
  scanReward: number;
  destinationSeed?: string; // for wormholes
}

export interface AsteroidBeltData {
  innerRadius: number;
  outerRadius: number;
  count: number;
  colorHex: string;
  seed: number;
}

export interface StarSystemData {
  node: GalaxyStarNode;
  starRadius: number;
  starColorA: [number, number, number];
  starColorB: [number, number, number];
  isBlackHole: boolean;
  isPulsar: boolean;
  isBinary: boolean;
  companionOffset?: number;
  companionRadius?: number;
  companionColor?: [number, number, number];
  nebula: NebulaPalette;
  planets: PlanetData[];
  anomalies: AnomalyData[];
  asteroidBelts: AsteroidBeltData[];
  ambientScale: 'serene' | 'mystic' | 'ominous' | 'radiant';
}

export interface DiscoveryEntry {
  id: string;
  category: 'system' | 'planet' | 'anomaly';
  name: string;
  subtitle: string;
  systemName: string;
  systemId: string;
  lore: string;
  transmission?: string;
  stats: Record<string, string>;
  reward: number;
  timestamp: number;
  accentColor: string;
}

export interface ShipUpgrades {
  hyperdrive: number; // level 1..5
  thrusters: number; // level 1..5
  scanner: number; // level 1..5
  veilDecoder: number; // level 1..5
}

export interface SavedState {
  universeSeed: string;
  currentSystemId: string;
  aetherData: number;
  visitedSystems: string[];
  discoveries: Record<string, DiscoveryEntry>;
  upgrades: ShipUpgrades;
}

export interface TargetableObject {
  id: string;
  kind: 'star' | 'planet' | 'anomaly';
  name: string;
  subtitle: string;
  colorHex: string;
  radius: number;
  getWorldPosition: () => { x: number; y: number; z: number };
  planetData?: PlanetData;
  anomalyData?: AnomalyData;
}

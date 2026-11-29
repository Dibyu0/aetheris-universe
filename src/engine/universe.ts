import {
  AnomalyData,
  AnomalyKind,
  AsteroidBeltData,
  GalaxyStarNode,
  MoonData,
  NebulaPalette,
  PlanetBiome,
  PlanetData,
  StarClass,
  StarSystemData
} from './types';
import {
  generatePlanetName,
  generateSectorName,
  generateStarName,
  hashString,
  rgbToHex,
  SeededRNG
} from './prng';

const NEBULA_PALETTES: NebulaPalette[] = [
  {
    name: 'Aether Veil',
    primary: [0.06, 0.24, 0.48],
    secondary: [0.36, 0.08, 0.44],
    accent: [0.1, 0.72, 0.85],
    density: 1.0
  },
  {
    name: 'Carina Ember',
    primary: [0.42, 0.12, 0.08],
    secondary: [0.14, 0.07, 0.3],
    accent: [0.95, 0.48, 0.18],
    density: 1.15
  },
  {
    name: 'Emerald Lagoon',
    primary: [0.04, 0.3, 0.26],
    secondary: [0.08, 0.12, 0.36],
    accent: [0.18, 0.88, 0.65],
    density: 0.95
  },
  {
    name: 'Void Rose',
    primary: [0.35, 0.06, 0.22],
    secondary: [0.06, 0.1, 0.26],
    accent: [0.92, 0.28, 0.56],
    density: 1.05
  },
  {
    name: 'Golden Solitude',
    primary: [0.32, 0.22, 0.07],
    secondary: [0.07, 0.14, 0.28],
    accent: [0.96, 0.78, 0.32],
    density: 0.9
  },
  {
    name: 'Abyssal Indigo',
    primary: [0.07, 0.08, 0.32],
    secondary: [0.22, 0.05, 0.38],
    accent: [0.45, 0.52, 1.0],
    density: 1.1
  }
];

const BIOME_LORE: Record<PlanetBiome, string[]> = {
  terran: [
    'Lush photosynthetic canopies span its sunlit continents, releasing faint oxygen plumes detectable from high orbit.',
    'Tectonic archipelagos and shallow turquoise seas harbor complex colonial flora that shifts hue with the stellar tide.',
    'Bioluminescent forests illuminate the night terminator in sweeping rivers of emerald and sapphire light.'
  ],
  oceanic: [
    'A boundless pelagic world with abyssal trenches over 40 kilometers deep; sonar returns echo from immense migrating silhouettes.',
    'Glass-calm equatorial seas reflect the nebula overhead while subterranean geothermal vents warm a hidden biosphere.',
    'Floating crystalline kelp islands drift on planetary super-currents driven by tidal resonance.'
  ],
  volcanic: [
    'Tidal shear fractures the obsidian crust every few orbits, exposing incandescent rivers of silicate magma.',
    'Pyroclastic lightning storms dance across the upper ash canopy; rare hyper-dense metals crystallize along caldera rims.',
    'A primordial forge-world whose glowing fissures remain visible across half the star system.'
  ],
  cryo: [
    'Kilometers of translucent nitrogen-ice encase a warm subsurface ocean stirred by deep core magnetism.',
    'Razor-thin diamond dust winds scour frozen canyons while cryovolcanoes hurl sparkling ice geysers into low orbit.',
    'Ancient frost-locked fossils of pre-stellar organisms are suspected beneath its fractured glacier plains.'
  ],
  arid: [
    'Wind-carved ochre monoliths and dry salt basins preserve the shorelines of seas that evaporated eons ago.',
    'Copper-rich dunes sing in harmonic low frequencies whenever high-altitude dust fronts sweep the equator.',
    'Subterranean aquifers sustain stubborn extremophile lichens deep within sunlit canyon fissures.'
  ],
  toxic: [
    'Dense sulfuric super-storms churn beneath an amber haze; metallic snow falls continuously onto the scorched highlands.',
    'Chemically volatile cloud decks crackle with green plasma discharges, yet extremophile microbes thrive in the upper mist.',
    'Crushing atmospheric pressure turns carbon dioxide into a shimmering supercritical ocean at the surface.'
  ],
  gas_giant: [
    'Colossal anticyclonic storms larger than terrestrial worlds spiral across supersonic bands of metallic hydrogen.',
    'Deep within its crushing interior, carbon rains downward as gleaming hailstones of pure diamond.',
    'Magnetospheric auroras crown both poles with curtains of ionized violet and cyan plasma.'
  ],
  crystalline: [
    'Towering lattice formations of piezoelectric quartz refract starlight into prismatic arcs visible from space.',
    'Resonant acoustic hums propagate through the planet’s vitreous mantle as if the entire world were a tuned instrument.',
    'Impossible geometric fracture planes suggest either exotic mineral self-assembly or forgotten planetary engineering.'
  ],
  shattered: [
    'Cataclysmic orbital trauma split the crust open millennia ago, exposing a slowly cooling mantle threaded with glowing veins.',
    'Fragments of ancient orbital rings still hover in unstable Lagrange pockets around its fractured equator.',
    'Subspace telemetry picks up faint rhythmic echoes trapped within the planet’s exposed metallic core.'
  ]
};

const ANOMALY_LORE: Record<AnomalyKind, { label: string; titles: string[]; transmissions: string[]; lore: string[] }> = {
  monolith: {
    label: 'PRECURSOR MONOLITH',
    titles: ['OBELISK OF THE VEIL', 'SILENT SPIRE', 'HARMONIC MONOLITH', 'AETHER STELE'],
    transmissions: [
      '« WE MEASURED THE DARK BETWEEN STARS — AND FOUND IT MEASURING BACK »',
      '« THREE CYCLES BEFORE THE FIRST SUN IGNITED, THE LOOM WAS SPUN »',
      '« FOLLOW THE SINGULARITY SONG; THE VEIL IS NOT A WALL, IT IS A DOOR »',
      '« REMEMBER THE ARCHITECTS WHO FOLDED LIGHT INTO STONE »'
    ],
    lore: [
      'A seamlessly forged polyhedron of zero-albedo metamaterial radiating steady golden harmonic waves across subspace.',
      'No tool marks or welds exist on its surface; quantum gravimeters indicate its interior is larger than its exterior volume.'
    ]
  },
  dyson_shard: {
    label: 'MEGASTRUCTURE REMNANT',
    titles: ['DYSON ARC FRAGMENT', 'SOVEREIGN RING SHARD', 'SOLAR HARVESTER RUIN', 'ASTRAL CROWN'],
    transmissions: [
      '« TELEMETRY ARCHIVE 0.004% RECOVERED — STELLAR CAPTURE EFFICIENCY: 98.4% »',
      '« AUTOMATED BEACON ACTIVE FOR 4.2 MILLION ORBITS — CREW STATUS: ASCENDED »',
      '« WARNING: CONTAINMENT LATTICE FRACTURED — REDIRECTING PHOTON STREAM TO SECTOR ZERO »'
    ],
    lore: [
      'A colossal curved lattice of star-forged alloy, once part of a civilization-scale megastructure encircling a star.',
      'Residual super-capacitors still pulse along its broken spine, casting eerie blue arcs into the surrounding vacuum.'
    ]
  },
  wormhole: {
    label: 'QUANTUM EINSTEIN-ROSEN RIFT',
    titles: ['VEIL APERTURE', 'CHRONO-SLIP GATE', 'AETHERIC WORMHOLE', 'TRANSCENDENT RIFT'],
    transmissions: [
      '« SPATIAL CURVATURE EXCEEDS SAFE METRIC — GRAVITATIONAL BRIDGE STABLE FOR TRANSIT »',
      '« FLY DIRECTLY INTO THE APERTURE TO LEAP INTO AN UNCHARTED REGION OF THE UNIVERSE »'
    ],
    lore: [
      'A naturally stabilized tear in spacetime folding distant spiral arms together. Ships entering the horizon are instantaneously catapulted across light-years.',
      'Cherenkov light rings ripple around its throat, offering a gleaming shortcut into the deepest Unknown.'
    ]
  },
  leviathan: {
    label: 'COSMIC BIO-ENTITY',
    titles: ['AETHER LEVIATHAN', 'VOID CETACEAN', 'NEBULA DRIFTER', 'STARLIGHT SINGER'],
    transmissions: [
      '« LOW-FREQUENCY GRAVITATIONAL SONG DETECTED — HARMONIC MATCH: BIOLOGICAL SENTIENCE »',
      '« THE CREATURE TURNS ITS LUMINOUS CREST TOWARD YOUR HULL AND RESPONDS WITH A WARM CHORD »'
    ],
    lore: [
      'An immense vacuum-dwelling organism that feeds on solar wind and dark-matter filaments, gliding effortlessly between worlds.',
      'Bioluminescent tendrils trail behind its translucent mantle like living aurora borealis.'
    ]
  },
  derelict_probe: {
    label: 'LOST EXPEDITION BEACON',
    titles: ['VOYAGER-IX BLACK BOX', 'PATHFINDER RELIC', 'DRIFTING CHRONICLE', 'OUTRIDER PROBE'],
    transmissions: [
      '« LOG 841: WE CROSSED THE OUTER VEIL. THE STARS HERE DO NOT MATCH ANY CHARTS. IT IS BEAUTIFUL. »',
      '« LOG 219: SCANNERS PICKED UP A SINGING BLACK HOLE TWO SECTORS COREWARD. SETTING COURSE. »',
      '« LOG 502: IF ANYONE FINDS THIS BEACON, DO NOT TURN BACK. KEEP GOING FURTHER OUT. »'
    ],
    lore: [
      'A weathered deep-space reconnaissance vessel from an earlier frontier wave, its solar sails tattered by micrometeorites yet its core still broadcasting.',
      'Recovering its encrypted star-log yields valuable astrometric data and fragments of forgotten exploration history.'
    ]
  },
  crystal_nexus: {
    label: 'RESONANT SINGULARITY CLUSTER',
    titles: ['PRISMATIC NEXUS', 'ASTRAL CHOIR CRYSTAL', 'ZERO-POINT LATTICE', 'PHOTON SPIRE'],
    transmissions: [
      '« REFRACTIVE INDEX NEGATIVE — STORED LIGHT FROM ANCIENT SUPERNOVAE DETECTED WITHIN »',
      '« CRYSTALLINE FIELD SYNCHRONIZING WITH SHIP QUANTUM SCANNER — AETHER DATA SURGE »'
    ],
    lore: [
      'A drifting constellation of kilometer-wide luminous crystals humming in sympathetic resonance with the cosmic microwave background.',
      'Each facet bends starlight into impossible geometry, storing centuries of electromagnetic memories.'
    ]
  }
};

export class UniverseGenerator {
  readonly universeSeed: string;
  readonly seedInt: number;
  readonly galaxyNodes: GalaxyStarNode[] = [];
  private nodeMap = new Map<string, GalaxyStarNode>();
  private systemCache = new Map<string, StarSystemData>();

  constructor(universeSeed: string) {
    this.universeSeed = universeSeed.trim().toUpperCase() || 'AETHER-7749';
    this.seedInt = hashString(this.universeSeed);
    this.generateGalaxy();
  }

  private generateGalaxy(): void {
    const rng = new SeededRNG(this.seedInt);
    const TOTAL_STARS = 220;
    const ARMS = 4;

    // Guaranteed breathtaking starting system right near (0,0,0)
    const homeNode: GalaxyStarNode = {
      id: 'SYS-HOME-000',
      seed: hashString(`${this.universeSeed}:HOME`),
      name: 'AETHERION PRIME',
      x: 0,
      y: 0,
      z: 0,
      starClass: 'G-CLASS YELLOW STAR',
      colorHex: '#ffe29e',
      luminosity: 1.2,
      hasAnomalySignal: true,
      dangerRating: 1,
      sectorName: 'Veil of Aetherion'
    };
    this.galaxyNodes.push(homeNode);
    this.nodeMap.set(homeNode.id, homeNode);

    // Guarantee a nearby Singularity (Black Hole) & Pulsar within first jump range so player can experience awe right away!
    const guaranteedSpecials: Array<{
      id: string;
      starClass: StarClass;
      dist: number;
      angle: number;
      y: number;
      colorHex: string;
    }> = [
      {
        id: 'SYS-SPEC-BH',
        starClass: 'SINGULARITY',
        dist: 24,
        angle: 0.75,
        y: 3.5,
        colorHex: '#ff7b2e'
      },
      {
        id: 'SYS-SPEC-PULSAR',
        starClass: 'NEUTRON PULSAR',
        dist: 19,
        angle: 2.65,
        y: -4.0,
        colorHex: '#63e6ff'
      },
      {
        id: 'SYS-SPEC-BLUE',
        starClass: 'O-CLASS BLUE GIANT',
        dist: 15,
        angle: -1.35,
        y: 2.0,
        colorHex: '#82b6ff'
      },
      {
        id: 'SYS-SPEC-BINARY',
        starClass: 'BINARY SYSTEM',
        dist: 28,
        angle: -2.4,
        y: -2.5,
        colorHex: '#ffd185'
      }
    ];

    for (const sp of guaranteedSpecials) {
      const nodeRng = new SeededRNG(hashString(`${this.universeSeed}:${sp.id}`));
      const node: GalaxyStarNode = {
        id: sp.id,
        seed: hashString(`${this.universeSeed}:${sp.id}:SYS`),
        name: generateStarName(nodeRng),
        x: Math.cos(sp.angle) * sp.dist,
        y: sp.y,
        z: Math.sin(sp.angle) * sp.dist,
        starClass: sp.starClass,
        colorHex: sp.colorHex,
        luminosity: sp.starClass === 'O-CLASS BLUE GIANT' ? 2.2 : 1.5,
        hasAnomalySignal: true,
        dangerRating: sp.starClass === 'SINGULARITY' ? 5 : 3,
        sectorName: generateSectorName(nodeRng)
      };
      this.galaxyNodes.push(node);
      this.nodeMap.set(node.id, node);
    }

    // Generate spiral galaxy star field
    for (let i = 0; i < TOTAL_STARS; i++) {
      const arm = i % ARMS;
      const t = Math.pow(rng.next(), 0.72); // denser near center, sprawling outward
      const radius = 12 + t * 145;
      const spinAngle = (arm / ARMS) * Math.PI * 2 + radius * 0.038 + rng.range(-0.45, 0.45);
      const scatter = rng.range(-10, 10) * (0.4 + t);

      const x = Math.cos(spinAngle) * radius + scatter;
      const z = Math.sin(spinAngle) * radius + rng.range(-10, 10) * (0.4 + t);
      const y = rng.range(-18, 18) * (1.0 - t * 0.45);

      const id = `SYS-${String(i + 1).padStart(3, '0')}`;
      const starSeed = hashString(`${this.universeSeed}:${id}`);
      const nodeRng = new SeededRNG(starSeed);
      const starClass = this.pickStarClass(nodeRng, radius);
      const colors = this.getStarClassColors(starClass);

      const node: GalaxyStarNode = {
        id,
        seed: starSeed,
        name: generateStarName(nodeRng),
        x,
        y,
        z,
        starClass,
        colorHex: rgbToHex(colors.primary),
        secondaryColorHex: colors.secondary ? rgbToHex(colors.secondary) : undefined,
        luminosity: nodeRng.range(0.7, 2.0),
        hasAnomalySignal:
          starClass === 'SINGULARITY' ||
          starClass === 'NEUTRON PULSAR' ||
          nodeRng.chance(0.32),
        dangerRating:
          starClass === 'SINGULARITY'
            ? 5
            : starClass === 'NEUTRON PULSAR'
              ? 4
              : nodeRng.int(1, 3),
        sectorName: generateSectorName(nodeRng)
      };

      this.galaxyNodes.push(node);
      this.nodeMap.set(node.id, node);
    }
  }

  getNodeById(id: string): GalaxyStarNode | undefined {
    return this.nodeMap.get(id);
  }

  /**
   * Create or retrieve an arbitrary deterministic star system from ANY custom coordinate string!
   * This truly unlocks an infinite addressable universe beyond the 225 mapped spiral stars.
   */
  getOrCreateCustomNode(coordLabel: string): GalaxyStarNode {
    const clean = coordLabel.trim().toUpperCase();
    const id = `CUSTOM-${clean}`;
    const existing = this.nodeMap.get(id);
    if (existing) return existing;

    const seed = hashString(`${this.universeSeed}:CUSTOM:${clean}`);
    const rng = new SeededRNG(seed);
    const starClass = this.pickStarClass(rng, rng.range(15, 160));
    const colors = this.getStarClassColors(starClass);
    const angle = rng.range(0, Math.PI * 2);
    const dist = rng.range(30, 155);

    const node: GalaxyStarNode = {
      id,
      seed,
      name: clean.length >= 3 ? clean : generateStarName(rng),
      x: Math.cos(angle) * dist,
      y: rng.range(-18, 18),
      z: Math.sin(angle) * dist,
      starClass,
      colorHex: rgbToHex(colors.primary),
      luminosity: rng.range(0.9, 2.1),
      hasAnomalySignal: rng.chance(0.75),
      dangerRating: starClass === 'SINGULARITY' ? 5 : rng.int(2, 4),
      sectorName: generateSectorName(rng)
    };
    this.galaxyNodes.push(node);
    this.nodeMap.set(node.id, node);
    return node;
  }

  private pickStarClass(rng: SeededRNG, radius: number): StarClass {
    return rng.weightedPick<StarClass>([
      { item: 'G-CLASS YELLOW STAR', weight: 22 },
      { item: 'K-CLASS AMBER DWARF', weight: 18 },
      { item: 'M-CLASS RED DWARF', weight: 16 },
      { item: 'A-CLASS WHITE STAR', weight: 13 },
      { item: 'B-CLASS AZURE STAR', weight: 12 },
      { item: 'O-CLASS BLUE GIANT', weight: 10 },
      { item: 'BINARY SYSTEM', weight: 11 },
      { item: 'NEUTRON PULSAR', weight: 8 },
      { item: 'SINGULARITY', weight: radius < 55 ? 11 : 7 }
    ]);
  }

  private getStarClassColors(starClass: StarClass): {
    primary: [number, number, number];
    secondary: [number, number, number];
  } {
    switch (starClass) {
      case 'O-CLASS BLUE GIANT':
        return { primary: [0.45, 0.72, 1.0], secondary: [0.85, 0.94, 1.0] };
      case 'B-CLASS AZURE STAR':
        return { primary: [0.58, 0.84, 1.0], secondary: [0.95, 0.98, 1.0] };
      case 'A-CLASS WHITE STAR':
        return { primary: [0.92, 0.95, 1.0], secondary: [0.75, 0.88, 1.0] };
      case 'G-CLASS YELLOW STAR':
        return { primary: [1.0, 0.84, 0.45], secondary: [1.0, 0.56, 0.18] };
      case 'K-CLASS AMBER DWARF':
        return { primary: [1.0, 0.62, 0.25], secondary: [0.86, 0.28, 0.08] };
      case 'M-CLASS RED DWARF':
        return { primary: [0.98, 0.32, 0.16], secondary: [0.58, 0.08, 0.05] };
      case 'NEUTRON PULSAR':
        return { primary: [0.4, 0.92, 1.0], secondary: [0.75, 0.55, 1.0] };
      case 'BINARY SYSTEM':
        return { primary: [1.0, 0.78, 0.42], secondary: [0.45, 0.76, 1.0] };
      case 'SINGULARITY':
        return { primary: [1.0, 0.52, 0.16], secondary: [0.64, 0.22, 1.0] };
    }
  }

  getStarSystem(nodeId: string): StarSystemData {
    const cached = this.systemCache.get(nodeId);
    if (cached) return cached;

    const node = this.nodeMap.get(nodeId) ?? this.galaxyNodes[0];
    const rng = new SeededRNG(node.seed ^ 0x51a7f3);
    const colors = this.getStarClassColors(node.starClass);
    const isBlackHole = node.starClass === 'SINGULARITY';
    const isPulsar = node.starClass === 'NEUTRON PULSAR';
    const isBinary = node.starClass === 'BINARY SYSTEM';
    const isHome = node.id === 'SYS-HOME-000';

    const starRadius = isBlackHole
      ? 55
      : isPulsar
        ? 34
        : node.starClass === 'O-CLASS BLUE GIANT'
          ? 120
          : rng.range(72, 102);

    const nebula = isHome
      ? NEBULA_PALETTES[0]
      : rng.pick(NEBULA_PALETTES);

    const planetCount = isHome ? 5 : rng.int(3, 7);
    const planets: PlanetData[] = [];
    let currentOrbit = starRadius * 3.1 + rng.range(160, 230);

    for (let i = 0; i < planetCount; i++) {
      const planetSeed = hashString(`${node.id}:P:${i}:${node.seed}`);
      const pRng = new SeededRNG(planetSeed);
      let biome: PlanetBiome;

      if (isHome) {
        const homeBiomes: PlanetBiome[] = ['volcanic', 'terran', 'gas_giant', 'crystalline', 'cryo'];
        biome = homeBiomes[i % homeBiomes.length];
      } else {
        biome = this.pickPlanetBiome(pRng, i, planetCount, isBlackHole);
      }

      const planet = this.createPlanet(
        node,
        i,
        biome,
        currentOrbit,
        planetSeed,
        pRng,
        isHome && i === 2 // guaranteed ringed gas giant in home system!
      );
      planets.push(planet);
      currentOrbit += planet.radius * 2.5 + pRng.range(240, 420);
    }

    // Generate 1 to 3 breathtaking anomalies in the system
    const anomalies: AnomalyData[] = [];
    const anomalyCount = isHome ? 3 : node.hasAnomalySignal ? rng.int(2, 3) : rng.int(1, 2);

    for (let a = 0; a < anomalyCount; a++) {
      const aSeed = hashString(`${node.id}:ANOM:${a}:${node.seed}`);
      const aRng = new SeededRNG(aSeed);
      let kind: AnomalyKind;
      if (isHome) {
        const homeAnoms: AnomalyKind[] = ['monolith', 'leviathan', 'wormhole'];
        kind = homeAnoms[a];
      } else {
        const kinds: AnomalyKind[] = [
          'monolith',
          'dyson_shard',
          'wormhole',
          'leviathan',
          'derelict_probe',
          'crystal_nexus'
        ];
        kind = aRng.pick(kinds);
      }

      const angle = isHome
        ? [0.42, -0.58, 1.55][a]
        : aRng.range(0, Math.PI * 2);
      const dist = isHome
        ? [490, 740, 1180][a]
        : aRng.range(360, currentOrbit * 0.88);
      const height = isHome
        ? [55, 95, -45][a]
        : aRng.range(-140, 140);

      const template = ANOMALY_LORE[kind];
      const colorsPair = this.getAnomalyColors(kind);

      anomalies.push({
        id: `${node.id}-ANOM-${a}`,
        name: `${aRng.pick(template.titles)} ${aRng.int(1, 99)}`,
        kind,
        kindLabel: template.label,
        seed: aSeed,
        position: [Math.cos(angle) * dist, height, Math.sin(angle) * dist],
        scale: kind === 'dyson_shard' ? 42 : kind === 'leviathan' ? 32 : kind === 'wormhole' ? 28 : 22,
        colorHex: colorsPair[0],
        secondaryHex: colorsPair[1],
        transmission: aRng.pick(template.transmissions),
        lore: aRng.pick(template.lore),
        scanReward: kind === 'wormhole' || kind === 'leviathan' ? 320 : 240,
        destinationSeed:
          kind === 'wormhole'
            ? `VEIL-${aRng.int(1000, 9999)}`
            : undefined
      });
    }

    // Asteroid belt
    const asteroidBelts: AsteroidBeltData[] = [];
    if (isHome || rng.chance(0.75)) {
      const beltCenter = Math.max(starRadius * 5.2, currentOrbit * rng.range(0.38, 0.62));
      asteroidBelts.push({
        innerRadius: beltCenter - 75,
        outerRadius: beltCenter + 75,
        count: 380,
        colorHex: isBlackHole ? '#8a7a99' : '#9aa3ad',
        seed: hashString(`${node.id}:BELT`)
      });
    }

    const ambientScale: StarSystemData['ambientScale'] = isBlackHole
      ? 'ominous'
      : isPulsar
        ? 'mystic'
        : node.starClass === 'O-CLASS BLUE GIANT' || node.starClass === 'B-CLASS AZURE STAR'
          ? 'radiant'
          : 'serene';

    const system: StarSystemData = {
      node,
      starRadius,
      starColorA: colors.primary,
      starColorB: colors.secondary,
      isBlackHole,
      isPulsar,
      isBinary,
      companionOffset: isBinary ? starRadius * 2.5 : undefined,
      companionRadius: isBinary ? starRadius * 0.56 : undefined,
      companionColor: isBinary ? colors.secondary : undefined,
      nebula,
      planets,
      anomalies,
      asteroidBelts,
      ambientScale
    };

    this.systemCache.set(nodeId, system);
    return system;
  }

  private pickPlanetBiome(
    rng: SeededRNG,
    index: number,
    total: number,
    isBlackHole: boolean
  ): PlanetBiome {
    const ratio = index / Math.max(1, total - 1);
    if (isBlackHole) {
      return rng.pick(['shattered', 'crystalline', 'volcanic', 'cryo', 'gas_giant']);
    }
    if (ratio < 0.25) {
      return rng.pick(['volcanic', 'arid', 'toxic', 'shattered']);
    }
    if (ratio < 0.62) {
      return rng.pick(['terran', 'oceanic', 'arid', 'crystalline', 'gas_giant', 'toxic']);
    }
    return rng.pick(['gas_giant', 'cryo', 'crystalline', 'shattered', 'oceanic']);
  }

  private createPlanet(
    node: GalaxyStarNode,
    index: number,
    biome: PlanetBiome,
    orbitRadius: number,
    seed: number,
    rng: SeededRNG,
    forceRings: boolean
  ): PlanetData {
    const isGas = biome === 'gas_giant';
    const radius = isGas ? rng.range(54, 82) : rng.range(24, 46);
    const hasRings = forceRings || (isGas ? rng.chance(0.62) : rng.chance(0.2));

    const palette = this.getBiomePalette(biome, rng);
    const moons: MoonData[] = [];
    const moonCount = isGas ? rng.int(1, 3) : rng.chance(0.45) ? 1 : 0;

    for (let m = 0; m < moonCount; m++) {
      const mRng = new SeededRNG(seed + m * 7919);
      const mBiome: PlanetBiome = mRng.pick(['cryo', 'arid', 'volcanic', 'crystalline']);
      const mPal = this.getBiomePalette(mBiome, mRng);
      moons.push({
        id: `${node.id}-P${index}-M${m}`,
        name: `${generatePlanetName(node.name, index, rng)}-${String.fromCharCode(97 + m)}`,
        radius: mRng.range(4.5, 9.5),
        orbitRadius: radius * (hasRings ? 2.5 : 1.7) + m * 24 + mRng.range(10, 22),
        orbitSpeed: mRng.range(0.08, 0.2),
        orbitPhase: mRng.range(0, Math.PI * 2),
        orbitInclination: mRng.range(-0.22, 0.22),
        biome: mBiome,
        seed: seed + m * 1337,
        colorA: mPal.colorA,
        colorB: mPal.colorB,
        colorC: mPal.colorC
      });
    }

    return {
      id: `${node.id}-P${index}`,
      name: generatePlanetName(node.name, index, rng),
      biome,
      biomeLabel: palette.label,
      seed,
      radius,
      orbitRadius,
      orbitSpeed: rng.range(0.008, 0.025) / Math.sqrt(orbitRadius / 400),
      orbitPhase: rng.range(0, Math.PI * 2),
      orbitInclination: rng.range(-0.07, 0.07),
      rotationSpeed: rng.range(0.04, 0.14),
      axialTilt: rng.range(-0.35, 0.35),
      hasAtmosphere: palette.hasAtmosphere,
      atmosphereColor: palette.atmoColor,
      atmosphereDensity: palette.atmoDensity,
      hasClouds: biome === 'terran' || biome === 'oceanic' || biome === 'toxic',
      cloudColor: biome === 'toxic' ? [0.85, 0.92, 0.42] : [0.95, 0.98, 1.0],
      hasRings,
      ringInnerRadius: radius * 1.38,
      ringOuterRadius: radius * rng.range(2.1, 2.65),
      ringColorA: palette.ringA,
      ringColorB: palette.ringB,
      hasNightLights: biome === 'terran' || biome === 'crystalline' || biome === 'oceanic',
      nightLightColor:
        biome === 'crystalline'
          ? [0.65, 0.4, 1.0]
          : biome === 'oceanic'
            ? [0.15, 0.92, 0.85]
            : [1.0, 0.78, 0.36],
      colorA: palette.colorA,
      colorB: palette.colorB,
      colorC: palette.colorC,
      gravityG: Number((isGas ? rng.range(1.6, 3.2) : rng.range(0.42, 1.85)).toFixed(2)),
      tempKelvin: Math.round(palette.tempRange[0] + rng.next() * (palette.tempRange[1] - palette.tempRange[0])),
      atmosphereComp: palette.atmoComp,
      biosphere: palette.biosphere,
      lore: rng.pick(BIOME_LORE[biome]),
      scanReward: biome === 'crystalline' || biome === 'shattered' || biome === 'terran' ? 180 : 120,
      moons
    };
  }

  private getBiomePalette(biome: PlanetBiome, rng: SeededRNG): {
    label: string;
    colorA: [number, number, number];
    colorB: [number, number, number];
    colorC: [number, number, number];
    hasAtmosphere: boolean;
    atmoColor: [number, number, number];
    atmoDensity: number;
    ringA: [number, number, number];
    ringB: [number, number, number];
    tempRange: [number, number];
    atmoComp: string;
    biosphere: string;
  } {
    switch (biome) {
      case 'terran':
        return {
          label: 'VERDANT TERRAN WORLD',
          colorA: [0.04, 0.22, 0.52],
          colorB: [0.14, 0.48, 0.26],
          colorC: [0.76, 0.78, 0.82],
          hasAtmosphere: true,
          atmoColor: [0.28, 0.68, 1.0],
          atmoDensity: 1.0,
          ringA: [0.78, 0.86, 0.95],
          ringB: [0.42, 0.56, 0.72],
          tempRange: [272, 308],
          atmoComp: 'N₂ 76% · O₂ 22% · Ar 2%',
          biosphere: 'Thriving Complex Flora & Fauna'
        };
      case 'oceanic':
        return {
          label: 'PELAGIC OCEAN WORLD',
          colorA: [0.02, 0.14, 0.38],
          colorB: [0.06, 0.46, 0.64],
          colorC: [0.72, 0.92, 0.95],
          hasAtmosphere: true,
          atmoColor: [0.18, 0.82, 0.95],
          atmoDensity: 1.1,
          ringA: [0.65, 0.92, 0.98],
          ringB: [0.22, 0.48, 0.66],
          tempRange: [276, 304],
          atmoComp: 'N₂ 70% · O₂ 26% · H₂O 4%',
          biosphere: 'Abyssal Bioluminescent Ecology'
        };
      case 'volcanic':
        return {
          label: 'MAGMA FORGE WORLD',
          colorA: [0.08, 0.06, 0.07],
          colorB: [0.28, 0.1, 0.08],
          colorC: [1.0, 0.36, 0.05],
          hasAtmosphere: true,
          atmoColor: [1.0, 0.38, 0.12],
          atmoDensity: 0.85,
          ringA: [0.58, 0.32, 0.22],
          ringB: [0.26, 0.14, 0.12],
          tempRange: [620, 1280],
          atmoComp: 'SO₂ 58% · CO₂ 38% · Ash',
          biosphere: 'Thermophilic Silicate Spores'
        };
      case 'cryo':
        return {
          label: 'GLACIAL CRYO WORLD',
          colorA: [0.24, 0.45, 0.68],
          colorB: [0.66, 0.82, 0.94],
          colorC: [0.94, 0.98, 1.0],
          hasAtmosphere: true,
          atmoColor: [0.55, 0.85, 1.0],
          atmoDensity: 0.72,
          ringA: [0.85, 0.94, 1.0],
          ringB: [0.45, 0.68, 0.88],
          tempRange: [75, 185],
          atmoComp: 'N₂ 88% · CH₄ 11% · Ne 1%',
          biosphere: 'Sub-Glacial Hydrothermal Life'
        };
      case 'arid':
        return {
          label: 'OCHRE CANYON WORLD',
          colorA: [0.46, 0.22, 0.12],
          colorB: [0.76, 0.44, 0.22],
          colorC: [0.92, 0.74, 0.52],
          hasAtmosphere: true,
          atmoColor: [0.92, 0.56, 0.32],
          atmoDensity: 0.65,
          ringA: [0.85, 0.66, 0.45],
          ringB: [0.48, 0.34, 0.22],
          tempRange: [250, 390],
          atmoComp: 'CO₂ 82% · N₂ 16% · O₂ 2%',
          biosphere: 'Sparse Extremophile Lichens'
        };
      case 'toxic':
        return {
          label: 'SULFURIC HAZE WORLD',
          colorA: [0.18, 0.24, 0.08],
          colorB: [0.52, 0.64, 0.16],
          colorC: [0.88, 0.92, 0.35],
          hasAtmosphere: true,
          atmoColor: [0.68, 0.92, 0.24],
          atmoDensity: 1.25,
          ringA: [0.72, 0.78, 0.34],
          ringB: [0.35, 0.42, 0.18],
          tempRange: [380, 560],
          atmoComp: 'CO₂ 64% · H₂SO₄ 28% · N₂ 8%',
          biosphere: 'Aero-Planktonic Acidophiles'
        };
      case 'gas_giant': {
        const variant = rng.int(0, 2);
        if (variant === 0) {
          return {
            label: 'AZURE GAS GIANT',
            colorA: [0.08, 0.2, 0.48],
            colorB: [0.22, 0.52, 0.78],
            colorC: [0.74, 0.9, 0.98],
            hasAtmosphere: true,
            atmoColor: [0.32, 0.74, 1.0],
            atmoDensity: 1.15,
            ringA: [0.76, 0.88, 0.98],
            ringB: [0.32, 0.46, 0.66],
            tempRange: [110, 190],
            atmoComp: 'H₂ 84% · He 14% · CH₄ 2%',
            biosphere: 'Floating Gas-Bladder Megafauna'
          };
        } else if (variant === 1) {
          return {
            label: 'JOVIAN AMBER GIANT',
            colorA: [0.42, 0.22, 0.12],
            colorB: [0.82, 0.58, 0.36],
            colorC: [0.96, 0.86, 0.7],
            hasAtmosphere: true,
            atmoColor: [0.95, 0.72, 0.45],
            atmoDensity: 1.05,
            ringA: [0.9, 0.78, 0.62],
            ringB: [0.55, 0.42, 0.3],
            tempRange: [135, 220],
            atmoComp: 'H₂ 88% · He 11% · NH₃ 1%',
            biosphere: 'Upper-Deck Storm Microbes'
          };
        } else {
          return {
            label: 'AMETHYST SUPER-GIANT',
            colorA: [0.2, 0.08, 0.36],
            colorB: [0.52, 0.24, 0.72],
            colorC: [0.88, 0.62, 0.98],
            hasAtmosphere: true,
            atmoColor: [0.72, 0.36, 1.0],
            atmoDensity: 1.2,
            ringA: [0.88, 0.68, 0.98],
            ringB: [0.42, 0.22, 0.58],
            tempRange: [140, 240],
            atmoComp: 'H₂ 81% · He 15% · Exotic Ions',
            biosphere: 'Ionized Plasma Symbiotes'
          };
        }
      }
      case 'crystalline':
        return {
          label: 'PRISMATIC CRYSTAL WORLD',
          colorA: [0.12, 0.08, 0.34],
          colorB: [0.36, 0.24, 0.78],
          colorC: [0.42, 0.95, 1.0],
          hasAtmosphere: true,
          atmoColor: [0.55, 0.78, 1.0],
          atmoDensity: 0.95,
          ringA: [0.55, 0.95, 1.0],
          ringB: [0.68, 0.34, 0.95],
          tempRange: [190, 275],
          atmoComp: 'Ne 45% · Ar 35% · Quartz Vapor',
          biosphere: 'Silicon-Lattice Crystalline Life'
        };
      case 'shattered':
        return {
          label: 'FRACTURED RELIC WORLD',
          colorA: [0.1, 0.11, 0.15],
          colorB: [0.28, 0.3, 0.36],
          colorC: [0.28, 0.92, 1.0],
          hasAtmosphere: true,
          atmoColor: [0.25, 0.76, 0.95],
          atmoDensity: 0.55,
          ringA: [0.56, 0.64, 0.72],
          ringB: [0.22, 0.72, 0.88],
          tempRange: [160, 440],
          atmoComp: 'Trace Exosphere · Ionized Dust',
          biosphere: 'Dormant Synthetic Spores'
        };
    }
  }

  private getAnomalyColors(kind: AnomalyKind): [string, string] {
    switch (kind) {
      case 'monolith':
        return ['#ffd166', '#4cc9f0'];
      case 'dyson_shard':
        return ['#4cc9f0', '#f77f00'];
      case 'wormhole':
        return ['#c77dff', '#48bfe3'];
      case 'leviathan':
        return ['#64dfdf', '#9b5de5'];
      case 'derelict_probe':
        return ['#ff9f1c', '#e0fbfc'];
      case 'crystal_nexus':
        return ['#72efdd', '#f72585'];
    }
  }
}

export function distanceBetweenNodes(a: GalaxyStarNode, b: GalaxyStarNode): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  AnomalyData,
  PlanetBiome,
  PlanetData,
  StarSystemData,
  TargetableObject
} from '../engine/types';
import {
  createAccretionDiskMaterial,
  createAtmosphereMaterial,
  createBlackHoleCoreMaterial,
  createCloudMaterial,
  createNebulaSkyboxMaterial,
  createPlanetMaterial,
  createPlanetRingMaterial,
  createScannerWaveMaterial,
  createStarMaterial,
  createWarpTunnelMaterial,
  createWormholeMaterial
} from '../engine/shaders';
import { SeededRNG } from '../engine/prng';
import { PlayerShip } from './PlayerShip';

interface AnimatedPlanet {
  data: PlanetData;
  orbitGroup: THREE.Group;
  bodyGroup: THREE.Group;
  surfaceMesh: THREE.Mesh;
  cloudMesh?: THREE.Mesh;
  ringMesh?: THREE.Mesh;
  moons: Array<{
    pivot: THREE.Group;
    mesh: THREE.Mesh;
    speed: number;
  }>;
  angle: number;
}

interface AnimatedAnomaly {
  data: AnomalyData;
  root: THREE.Group;
  shaderMat?: THREE.ShaderMaterial;
  extraAnim?: (time: number, dt: number) => void;
}

const BIOME_TO_ID: Record<PlanetBiome, number> = {
  terran: 0,
  oceanic: 1,
  volcanic: 2,
  cryo: 3,
  arid: 4,
  toxic: 5,
  gas_giant: 6,
  crystalline: 7,
  shattered: 8
};

export class SpaceScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly composer: EffectComposer;
  readonly playerShip: PlayerShip;

  private systemRoot = new THREE.Group();
  private skyboxMesh: THREE.Mesh | null = null;
  private skyboxMat: THREE.ShaderMaterial | null = null;
  private starfieldPoints: THREE.Points | null = null;
  private dustPoints: THREE.Points;
  private dustPositions: Float32Array;
  private warpTunnel: THREE.Mesh;
  private warpMat: THREE.ShaderMaterial;
  private scannerWave: THREE.Mesh;
  private scannerWaveMat: THREE.ShaderMaterial;
  private scanWaveActive = false;
  private scanWaveProgress = 0;

  private animatedMaterials: THREE.ShaderMaterial[] = [];
  private animatedPlanets: AnimatedPlanet[] = [];
  private animatedAnomalies: AnimatedAnomaly[] = [];
  private asteroidMeshes: THREE.InstancedMesh[] = [];
  private pulsarGroup: THREE.Group | null = null;
  private binaryGroup: THREE.Group | null = null;
  private starPos = new THREE.Vector3(0, 0, 0);

  targetables: TargetableObject[] = [];
  currentSystem: StarSystemData | null = null;

  // Camera state
  firstPerson = false;
  photoMode = false;
  titleMode = true;
  photoYaw = 0.6;
  photoPitch = 0.25;
  photoDistance = 16;

  private smoothCamPos = new THREE.Vector3();
  private smoothCamLook = new THREE.Vector3();
  private glowTexture: THREE.Texture;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / window.innerHeight,
      0.2,
      45000
    );

    // Post-processing with HDR UnrealBloom
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.78,
      0.55,
      0.62
    );
    this.composer.addPass(bloom);

    this.glowTexture = this.createRadialGlowTexture();

    // Subtle ambient fill + ship rim light
    const ambient = new THREE.AmbientLight(0x3a4d72, 0.55);
    this.scene.add(ambient);

    this.scene.add(this.systemRoot);

    this.playerShip = new PlayerShip();
    this.scene.add(this.playerShip.group);

    // Local space dust particles for tactile sense of motion
    const dustCount = 900;
    this.dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      this.dustPositions[i * 3] = (Math.random() - 0.5) * 260;
      this.dustPositions[i * 3 + 1] = (Math.random() - 0.5) * 260;
      this.dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 260;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xaeeeff,
      size: 0.45,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dustPoints);

    // Background 3D starfield (6,000 crisp spectral stars)
    this.starfieldPoints = this.createDeepStarfield();
    this.scene.add(this.starfieldPoints);

    // Hyperspace Warp Tunnel mesh (attached to camera alignment during jumps)
    this.warpMat = createWarpTunnelMaterial();
    const tunnelGeo = new THREE.CylinderGeometry(18, 18, 220, 32, 1, true);
    tunnelGeo.rotateX(Math.PI / 2);
    this.warpTunnel = new THREE.Mesh(tunnelGeo, this.warpMat);
    this.warpTunnel.visible = false;
    this.scene.add(this.warpTunnel);

    // Quantum Scanner expanding pulse sphere
    this.scannerWaveMat = createScannerWaveMaterial();
    this.scannerWave = new THREE.Mesh(
      new THREE.SphereGeometry(1, 36, 24),
      this.scannerWaveMat
    );
    this.scannerWave.visible = false;
    this.scene.add(this.scannerWave);

    window.addEventListener('resize', this.handleResize);
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  };

  private createRadialGlowTexture(): THREE.Texture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    grad.addColorStop(0.18, 'rgba(255,250,235,0.75)');
    grad.addColorStop(0.45, 'rgba(200,225,255,0.22)');
    grad.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  private createDeepStarfield(): THREE.Points {
    const count = 6000;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const rng = new SeededRNG(42190);
    const spectral = [
      new THREE.Color(0x9bb8ff),
      new THREE.Color(0xcad8ff),
      new THREE.Color(0xffffff),
      new THREE.Color(0xfff1d6),
      new THREE.Color(0xffc994),
      new THREE.Color(0xff9b7a)
    ];

    for (let i = 0; i < count; i++) {
      const u = rng.next();
      const v = rng.next();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 12000 + rng.range(0, 6000);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const col = rng.pick(spectral);
      const brightness = rng.range(0.45, 1.0);
      colors[i * 3] = col.r * brightness;
      colors[i * 3 + 1] = col.g * brightness;
      colors[i * 3 + 2] = col.b * brightness;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 16,
      sizeAttenuation: true,
      vertexColors: true,
      map: this.glowTexture,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    return new THREE.Points(geo, mat);
  }

  loadSystem(system: StarSystemData): void {
    this.clearCurrentSystem();
    this.currentSystem = system;
    this.starPos.set(0, 0, 0);

    // 1. Volumetric Nebula Skybox
    this.skyboxMat = createNebulaSkyboxMaterial(
      system.nebula.primary,
      system.nebula.secondary,
      system.nebula.accent,
      system.node.seed,
      system.nebula.density
    );
    this.skyboxMesh = new THREE.Mesh(
      new THREE.SphereGeometry(22000, 36, 24),
      this.skyboxMat
    );
    this.scene.add(this.skyboxMesh);

    // 2. Central Star / Black Hole / Pulsar / Binary
    this.buildCentralStar(system);

    // 3. Planets, Clouds, Atmospheres, Rings, Moons, Orbital Guides
    for (const pData of system.planets) {
      this.buildPlanet(pData);
    }

    // 4. Asteroid Belts
    for (const belt of system.asteroidBelts) {
      this.buildAsteroidBelt(belt);
    }

    // 5. Anomalies & Cosmic Entities (The Unknown)
    for (const anom of system.anomalies) {
      this.buildAnomaly(anom);
    }

    // Position player ship at a scenic vantage looking across a planet toward the star & nebula
    const firstPlanet = this.animatedPlanets[1] ?? this.animatedPlanets[0];
    let spawnPos = new THREE.Vector3(0, 65, system.starRadius * 4.5 + 220);
    let lookTarget = new THREE.Vector3(0, 0, 0);

    if (firstPlanet) {
      const pPos = new THREE.Vector3();
      firstPlanet.bodyGroup.getWorldPosition(pPos);
      const radial = pPos.clone().normalize();
      const tangent = new THREE.Vector3(-radial.z, 0.25, radial.x).normalize();
      spawnPos = pPos
        .clone()
        .addScaledVector(radial, firstPlanet.data.radius * 3.1 + 52)
        .addScaledVector(tangent, firstPlanet.data.radius * 1.9);
      lookTarget = pPos.clone().lerp(new THREE.Vector3(0, 0, 0), 0.35);
    }

    this.playerShip.resetAt(spawnPos, lookTarget);
    const camInitOffset = new THREE.Vector3(0, 4.5, 14).applyQuaternion(this.playerShip.group.quaternion);
    this.smoothCamPos.copy(spawnPos).add(camInitOffset);
    this.smoothCamLook.copy(lookTarget);
  }

  private clearCurrentSystem(): void {
    this.targetables = [];
    this.animatedMaterials = [];
    this.animatedPlanets = [];
    this.animatedAnomalies = [];
    this.asteroidMeshes = [];
    this.pulsarGroup = null;
    this.binaryGroup = null;

    if (this.skyboxMesh) {
      this.scene.remove(this.skyboxMesh);
      this.skyboxMesh.geometry.dispose();
      this.skyboxMat?.dispose();
      this.skyboxMesh = null;
      this.skyboxMat = null;
    }

    while (this.systemRoot.children.length > 0) {
      const child = this.systemRoot.children[0];
      this.systemRoot.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
    }
  }

  private buildCentralStar(system: StarSystemData): void {
    const primaryColor = new THREE.Color(
      system.starColorA[0],
      system.starColorA[1],
      system.starColorA[2]
    );

    // Primary system point light
    const starLight = new THREE.PointLight(primaryColor, system.isBlackHole ? 2.8 : 4.2, 14000, 0.12);
    starLight.position.set(0, 0, 0);
    this.systemRoot.add(starLight);

    if (system.isBlackHole) {
      // Pitch-black event horizon + photon ring
      const bhMat = createBlackHoleCoreMaterial(system.starColorA, system.starColorB);
      this.animatedMaterials.push(bhMat);
      const horizon = new THREE.Mesh(
        new THREE.SphereGeometry(system.starRadius, 48, 36),
        bhMat
      );
      this.systemRoot.add(horizon);

      // Swirling relativistic accretion disk
      const diskMat = createAccretionDiskMaterial(system.starColorA, system.starColorB);
      this.animatedMaterials.push(diskMat);
      const diskGeo = new THREE.RingGeometry(1.05, 4.6, 96, 8);
      const mainDisk = new THREE.Mesh(diskGeo, diskMat);
      mainDisk.scale.setScalar(system.starRadius);
      mainDisk.rotation.x = Math.PI / 2 - 0.24;
      mainDisk.rotation.y = 0.15;
      this.systemRoot.add(mainDisk);

      // Interstellar-style gravitationally lensed upper/lower light halo
      const lensedHalo = new THREE.Mesh(diskGeo.clone(), diskMat);
      lensedHalo.scale.set(system.starRadius * 0.92, system.starRadius * 0.92, system.starRadius * 0.92);
      lensedHalo.rotation.x = 0.12;
      this.systemRoot.add(lensedHalo);

      // Subtle outer radiant glow sprite (kept restrained so event horizon stays pitch-black)
      const haloSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTexture,
          color: primaryColor,
          transparent: true,
          opacity: 0.22,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      haloSprite.scale.setScalar(system.starRadius * 8.5);
      this.systemRoot.add(haloSprite);
    } else if (system.isBinary && system.companionOffset && system.companionRadius && system.companionColor) {
      this.binaryGroup = new THREE.Group();
      this.systemRoot.add(this.binaryGroup);

      const matA = createStarMaterial(system.starColorA, system.starColorB, false);
      this.animatedMaterials.push(matA);
      const starA = new THREE.Mesh(new THREE.SphereGeometry(system.starRadius * 0.85, 48, 32), matA);
      starA.position.set(-system.companionOffset * 0.45, 0, 0);
      this.binaryGroup.add(starA);

      const matB = createStarMaterial(system.companionColor, system.starColorA, false);
      this.animatedMaterials.push(matB);
      const starB = new THREE.Mesh(new THREE.SphereGeometry(system.companionRadius, 40, 28), matB);
      starB.position.set(system.companionOffset * 0.55, 0, 0);
      this.binaryGroup.add(starB);

      const spriteA = this.createCoronaSprite(primaryColor, system.starRadius * 5.2);
      spriteA.position.copy(starA.position);
      this.binaryGroup.add(spriteA);

      const spriteB = this.createCoronaSprite(
        new THREE.Color(...system.companionColor),
        system.companionRadius * 5.2
      );
      spriteB.position.copy(starB.position);
      this.binaryGroup.add(spriteB);
    } else {
      const starMat = createStarMaterial(system.starColorA, system.starColorB, system.isPulsar);
      this.animatedMaterials.push(starMat);
      const starMesh = new THREE.Mesh(
        new THREE.SphereGeometry(system.starRadius, 48, 36),
        starMat
      );
      this.systemRoot.add(starMesh);

      const corona = this.createCoronaSprite(primaryColor, system.starRadius * (system.isPulsar ? 7.5 : 6.2));
      this.systemRoot.add(corona);

      if (system.isPulsar) {
        // Relativistic twin plasma jets!
        this.pulsarGroup = new THREE.Group();
        this.pulsarGroup.rotation.z = 0.42;
        const jetMat = new THREE.MeshBasicMaterial({
          color: 0x66e8ff,
          transparent: true,
          opacity: 0.48,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false
        });
        const jetGeo = new THREE.ConeGeometry(system.starRadius * 0.9, system.starRadius * 42, 24, 1, true);
        const topJet = new THREE.Mesh(jetGeo, jetMat);
        topJet.position.y = system.starRadius * 21;
        topJet.rotation.x = Math.PI;
        this.pulsarGroup.add(topJet);

        const botJet = new THREE.Mesh(jetGeo, jetMat);
        botJet.position.y = -system.starRadius * 21;
        this.pulsarGroup.add(botJet);

        // Equatorial magnetic ring
        const magRing = new THREE.Mesh(
          new THREE.TorusGeometry(system.starRadius * 2.4, 0.8, 10, 64),
          new THREE.MeshBasicMaterial({
            color: 0x9b5de5,
            transparent: true,
            opacity: 0.55,
            blending: THREE.AdditiveBlending
          })
        );
        magRing.rotation.x = Math.PI / 2;
        this.pulsarGroup.add(magRing);

        this.systemRoot.add(this.pulsarGroup);
      }
    }

    this.targetables.push({
      id: `${system.node.id}-STAR`,
      kind: 'star',
      name: system.node.name,
      subtitle: system.node.starClass,
      colorHex: system.node.colorHex,
      radius: system.starRadius,
      getWorldPosition: () => ({ x: 0, y: 0, z: 0 })
    });
  }

  private createCoronaSprite(color: THREE.Color, size: number): THREE.Sprite {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTexture,
        color,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    sprite.scale.setScalar(size);
    return sprite;
  }

  private buildPlanet(pData: PlanetData): void {
    const orbitGroup = new THREE.Group();
    orbitGroup.rotation.z = pData.orbitInclination;
    this.systemRoot.add(orbitGroup);

    // Subtle orbital guide line
    const orbitPts: THREE.Vector3[] = [];
    const segs = 128;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      orbitPts.push(new THREE.Vector3(Math.cos(a) * pData.orbitRadius, 0, Math.sin(a) * pData.orbitRadius));
    }
    const orbitLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(orbitPts),
      new THREE.LineBasicMaterial({
        color: 0x4cc9f0,
        transparent: true,
        opacity: 0.11
      })
    );
    orbitGroup.add(orbitLine);

    const bodyGroup = new THREE.Group();
    bodyGroup.position.set(
      Math.cos(pData.orbitPhase) * pData.orbitRadius,
      0,
      Math.sin(pData.orbitPhase) * pData.orbitRadius
    );
    orbitGroup.add(bodyGroup);

    const spinTiltGroup = new THREE.Group();
    spinTiltGroup.rotation.z = pData.axialTilt;
    bodyGroup.add(spinTiltGroup);

    // Planet Surface with Custom Procedural Shader
    const surfaceMat = createPlanetMaterial({
      biomeId: BIOME_TO_ID[pData.biome],
      seed: pData.seed,
      colorA: pData.colorA,
      colorB: pData.colorB,
      colorC: pData.colorC,
      atmoColor: pData.atmosphereColor,
      hasNightLights: pData.hasNightLights,
      nightLightColor: pData.nightLightColor,
      starPos: this.starPos
    });
    this.animatedMaterials.push(surfaceMat);

    const surfaceMesh = new THREE.Mesh(
      new THREE.SphereGeometry(pData.radius, 56, 40),
      surfaceMat
    );
    spinTiltGroup.add(surfaceMesh);

    // Optional animated Cloud Layer
    let cloudMesh: THREE.Mesh | undefined;
    if (pData.hasClouds) {
      const cloudMat = createCloudMaterial(pData.cloudColor, pData.seed, this.starPos);
      this.animatedMaterials.push(cloudMat);
      cloudMesh = new THREE.Mesh(
        new THREE.SphereGeometry(pData.radius * 1.022, 44, 32),
        cloudMat
      );
      spinTiltGroup.add(cloudMesh);
    }

    // Optional Atmospheric Scattering Halo
    if (pData.hasAtmosphere) {
      const atmoMat = createAtmosphereMaterial(
        pData.atmosphereColor,
        pData.atmosphereDensity,
        this.starPos
      );
      const atmoMesh = new THREE.Mesh(
        new THREE.SphereGeometry(pData.radius * 1.11, 40, 28),
        atmoMat
      );
      spinTiltGroup.add(atmoMesh);
    }

    // Optional Planetary Rings with Real-Time Planet Shadow
    let ringMesh: THREE.Mesh | undefined;
    if (pData.hasRings) {
      const ringMat = createPlanetRingMaterial(
        pData.ringInnerRadius,
        pData.ringOuterRadius,
        pData.ringColorA,
        pData.ringColorB,
        pData.radius,
        this.starPos
      );
      const ringGeo = new THREE.RingGeometry(pData.ringInnerRadius, pData.ringOuterRadius, 96, 2);
      ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = Math.PI / 2;
      spinTiltGroup.add(ringMesh);
    }

    // Orbiting Moons
    const moons: AnimatedPlanet['moons'] = [];
    for (const mData of pData.moons) {
      const pivot = new THREE.Group();
      pivot.rotation.z = mData.orbitInclination;
      pivot.rotation.y = mData.orbitPhase;
      bodyGroup.add(pivot);

      const mMat = createPlanetMaterial({
        biomeId: BIOME_TO_ID[mData.biome],
        seed: mData.seed,
        colorA: mData.colorA,
        colorB: mData.colorB,
        colorC: mData.colorC,
        atmoColor: mData.colorB,
        hasNightLights: false,
        nightLightColor: [0, 0, 0],
        starPos: this.starPos
      });
      this.animatedMaterials.push(mMat);

      const mMesh = new THREE.Mesh(new THREE.SphereGeometry(mData.radius, 28, 20), mMat);
      mMesh.position.set(mData.orbitRadius, 0, 0);
      pivot.add(mMesh);
      moons.push({ pivot, mesh: mMesh, speed: mData.orbitSpeed });
    }

    this.animatedPlanets.push({
      data: pData,
      orbitGroup,
      bodyGroup,
      surfaceMesh,
      cloudMesh,
      ringMesh,
      moons,
      angle: pData.orbitPhase
    });

    const accentHex = `#${new THREE.Color(...pData.atmosphereColor).getHexString()}`;
    this.targetables.push({
      id: pData.id,
      kind: 'planet',
      name: pData.name,
      subtitle: pData.biomeLabel,
      colorHex: accentHex,
      radius: pData.radius,
      planetData: pData,
      getWorldPosition: () => {
        const v = new THREE.Vector3();
        bodyGroup.getWorldPosition(v);
        return { x: v.x, y: v.y, z: v.z };
      }
    });
  }

  private buildAsteroidBelt(belt: StarSystemData['asteroidBelts'][number]): void {
    const rng = new SeededRNG(belt.seed);
    const geo = new THREE.DodecahedronGeometry(1.0, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(belt.colorHex),
      roughness: 0.85,
      metalness: 0.25
    });

    const mesh = new THREE.InstancedMesh(geo, mat, belt.count);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < belt.count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(belt.innerRadius, belt.outerRadius);
      const y = rng.range(-24, 24);
      dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      dummy.rotation.set(rng.range(0, 6.28), rng.range(0, 6.28), rng.range(0, 6.28));
      const sx = rng.range(1.4, 5.2);
      const sy = sx * rng.range(0.55, 1.15);
      const sz = sx * rng.range(0.6, 1.2);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.systemRoot.add(mesh);
    this.asteroidMeshes.push(mesh);
  }

  private buildAnomaly(anom: AnomalyData): void {
    const root = new THREE.Group();
    root.position.set(...anom.position);
    this.systemRoot.add(root);

    const primary = new THREE.Color(anom.colorHex);
    const secondary = new THREE.Color(anom.secondaryHex);
    let shaderMat: THREE.ShaderMaterial | undefined;
    let extraAnim: ((time: number, dt: number) => void) | undefined;

    // Luminous beacon light so anomalies stand out dramatically in deep space
    const light = new THREE.PointLight(primary, 6.0, 180);
    root.add(light);

    const glowSprite = this.createCoronaSprite(primary, anom.scale * 3.8);
    glowSprite.material.opacity = 0.42;
    root.add(glowSprite);

    if (anom.kind === 'monolith') {
      const obeliskMat = new THREE.MeshStandardMaterial({
        color: 0x090c14,
        metalness: 0.95,
        roughness: 0.12,
        emissive: primary,
        emissiveIntensity: 0.28
      });
      const obelisk = new THREE.Mesh(
        new THREE.OctahedronGeometry(anom.scale * 0.55, 0),
        obeliskMat
      );
      obelisk.scale.set(0.42, 2.4, 0.42);
      root.add(obelisk);

      const ringMat = new THREE.MeshBasicMaterial({
        color: primary,
        transparent: true,
        opacity: 0.85
      });
      const ring1 = new THREE.Mesh(new THREE.TorusGeometry(anom.scale * 1.1, 0.35, 12, 64), ringMat);
      const ring2 = new THREE.Mesh(
        new THREE.TorusGeometry(anom.scale * 1.45, 0.22, 10, 64),
        new THREE.MeshBasicMaterial({ color: secondary, transparent: true, opacity: 0.72 })
      );
      root.add(ring1, ring2);

      extraAnim = (t) => {
        obelisk.rotation.y = t * 0.35;
        obelisk.position.y = Math.sin(t * 1.4) * 2.5;
        ring1.rotation.x = t * 0.55;
        ring1.rotation.y = t * 0.3;
        ring2.rotation.z = -t * 0.42;
        ring2.rotation.x = Math.PI / 3 + Math.sin(t * 0.4) * 0.4;
      };
    } else if (anom.kind === 'wormhole') {
      shaderMat = createWormholeMaterial(anom.colorHex, anom.secondaryHex);
      this.animatedMaterials.push(shaderMat);
      const disc = new THREE.Mesh(new THREE.PlaneGeometry(anom.scale * 2.8, anom.scale * 2.8), shaderMat);
      root.add(disc);

      // Orbiting energy halo ring
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(anom.scale * 1.15, 0.45, 12, 64),
        new THREE.MeshBasicMaterial({
          color: secondary,
          transparent: true,
          opacity: 0.7,
          blending: THREE.AdditiveBlending
        })
      );
      root.add(halo);

      extraAnim = (t) => {
        // Billboards gently toward player camera for majestic aperture perspective
        disc.lookAt(this.camera.position);
        halo.lookAt(this.camera.position);
        halo.rotation.z = t * 0.8;
      };
    } else if (anom.kind === 'dyson_shard') {
      const alloyMat = new THREE.MeshStandardMaterial({
        color: 0x263245,
        metalness: 0.88,
        roughness: 0.26
      });
      const energyMat = new THREE.MeshBasicMaterial({ color: primary });

      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(anom.scale * 1.4, anom.scale * 0.12, 8, 48, Math.PI * 1.25),
        alloyMat
      );
      root.add(arch);

      const conduit = new THREE.Mesh(
        new THREE.TorusGeometry(anom.scale * 1.4, anom.scale * 0.04, 8, 48, Math.PI * 1.25),
        energyMat
      );
      conduit.position.z = anom.scale * 0.1;
      root.add(conduit);

      const coreSphere = new THREE.Mesh(
        new THREE.IcosahedronGeometry(anom.scale * 0.32, 1),
        new THREE.MeshBasicMaterial({ color: secondary, wireframe: true })
      );
      root.add(coreSphere);

      extraAnim = (t) => {
        root.rotation.y = t * 0.08;
        coreSphere.rotation.x = t * 0.6;
        coreSphere.rotation.y = -t * 0.4;
      };
    } else if (anom.kind === 'leviathan') {
      // Bioluminescent Space Whale / Aether-Drifter gliding smoothly in a wide circle!
      const creature = new THREE.Group();
      root.add(creature);

      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x102840,
        emissive: primary,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.88,
        roughness: 0.2,
        metalness: 0.3
      });

      const finMat = new THREE.MeshBasicMaterial({
        color: secondary,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending
      });

      const head = new THREE.Mesh(new THREE.SphereGeometry(anom.scale * 0.28, 20, 16), bodyMat);
      head.scale.set(0.85, 0.55, 1.8);
      creature.add(head);

      // Sweeping manta/whale wings
      const wingGeo = new THREE.PlaneGeometry(anom.scale * 1.5, anom.scale * 0.6);
      wingGeo.rotateX(Math.PI / 2);
      const rWing = new THREE.Mesh(wingGeo, finMat);
      rWing.position.set(anom.scale * 0.72, 0, 0.2);
      const lWing = new THREE.Mesh(wingGeo, finMat);
      lWing.position.set(-anom.scale * 0.72, 0, 0.2);
      creature.add(rWing, lWing);

      // Articulated glowing tail segments
      const segments: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i++) {
        const s = new THREE.Mesh(
          new THREE.SphereGeometry(anom.scale * (0.2 - i * 0.024), 12, 10),
          i % 2 === 0 ? bodyMat : finMat
        );
        s.position.set(0, 0, anom.scale * (0.45 + i * 0.32));
        creature.add(s);
        segments.push(s);
      }

      const origin = new THREE.Vector3(...anom.position);
      extraAnim = (t) => {
        const orbitR = 55;
        const a = t * 0.14;
        root.position.set(
          origin.x + Math.cos(a) * orbitR,
          origin.y + Math.sin(t * 0.45) * 14,
          origin.z + Math.sin(a) * orbitR
        );
        creature.rotation.y = -a;
        rWing.rotation.z = Math.sin(t * 2.2) * 0.32;
        lWing.rotation.z = -Math.sin(t * 2.2) * 0.32;
        segments.forEach((seg, idx) => {
          seg.position.y = Math.sin(t * 2.4 - idx * 0.55) * 2.2;
          seg.position.x = Math.cos(t * 1.6 - idx * 0.4) * 1.1;
        });
      };
    } else if (anom.kind === 'crystal_nexus') {
      const crystalMat = new THREE.MeshStandardMaterial({
        color: primary,
        emissive: secondary,
        emissiveIntensity: 0.75,
        metalness: 0.4,
        roughness: 0.12
      });
      const rng = new SeededRNG(anom.seed);
      const shards: THREE.Mesh[] = [];
      for (let i = 0; i < 9; i++) {
        const h = anom.scale * rng.range(0.7, 1.5);
        const r = anom.scale * rng.range(0.14, 0.28);
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(r, 0), crystalMat);
        shard.scale.set(1, h / r, 1);
        shard.position.set(rng.range(-12, 12), rng.range(-10, 10), rng.range(-12, 12));
        shard.rotation.set(rng.range(0, 3), rng.range(0, 3), rng.range(0, 3));
        root.add(shard);
        shards.push(shard);
      }
      extraAnim = (t) => {
        root.rotation.y = t * 0.22;
        shards.forEach((s, idx) => {
          s.rotation.y += 0.008;
          s.position.y += Math.sin(t * 1.5 + idx) * 0.03;
        });
      };
    } else {
      // derelict_probe
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xd4a348,
        metalness: 0.9,
        roughness: 0.22
      });
      const dish = new THREE.Mesh(new THREE.ConeGeometry(anom.scale * 0.45, anom.scale * 0.25, 16, 1, true), goldMat);
      dish.rotation.x = Math.PI / 2;
      root.add(dish);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(anom.scale * 0.22), goldMat);
      core.position.z = anom.scale * 0.2;
      root.add(core);
      const wing = new THREE.Mesh(
        new THREE.BoxGeometry(anom.scale * 1.8, 0.3, anom.scale * 0.32),
        new THREE.MeshStandardMaterial({ color: 0x163254, metalness: 0.7, roughness: 0.3 })
      );
      root.add(wing);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(anom.scale * 0.09, 10, 10),
        new THREE.MeshBasicMaterial({ color: primary })
      );
      beacon.position.y = anom.scale * 0.35;
      root.add(beacon);

      extraAnim = (t) => {
        root.rotation.y = t * 0.25;
        root.rotation.z = Math.sin(t * 0.5) * 0.25;
        beacon.scale.setScalar(0.75 + 0.65 * Math.abs(Math.sin(t * 3.5)));
      };
    }

    this.animatedAnomalies.push({ data: anom, root, shaderMat, extraAnim });

    this.targetables.push({
      id: anom.id,
      kind: 'anomaly',
      name: anom.name,
      subtitle: anom.kindLabel,
      colorHex: anom.colorHex,
      radius: anom.scale * 1.2,
      anomalyData: anom,
      getWorldPosition: () => {
        const v = new THREE.Vector3();
        root.getWorldPosition(v);
        return { x: v.x, y: v.y, z: v.z };
      }
    });
  }

  triggerScannerPulse(): void {
    this.scanWaveActive = true;
    this.scanWaveProgress = 0;
    this.scannerWave.position.copy(this.playerShip.group.position);
    this.scannerWave.scale.setScalar(2);
    this.scannerWave.visible = true;
  }

  setWarpIntensity(intensity: number): void {
    this.warpMat.uniforms.uIntensity.value = intensity;
    this.warpTunnel.visible = intensity > 0.01;
    if (this.warpTunnel.visible) {
      this.warpTunnel.position.copy(this.camera.position);
      this.warpTunnel.quaternion.copy(this.camera.quaternion);
    }
  }

  /**
   * Returns closest planet proximity info & enforces gentle atmospheric surface floor
   */
  resolvePlanetaryProximity(): {
    planet: PlanetData;
    altitude: number;
    atmoRatio: number;
  } | null {
    const shipPos = this.playerShip.group.position;
    let closest: { planet: PlanetData; altitude: number; atmoRatio: number } | null = null;

    // Also keep player safely outside the central star / black hole core
    if (this.currentSystem) {
      const starDist = shipPos.length();
      const minStarDist = this.currentSystem.starRadius * 1.48;
      if (starDist < minStarDist && starDist > 0.01) {
        shipPos.setLength(minStarDist);
        const normal = shipPos.clone().normalize();
        const inward = this.playerShip.velocity.dot(normal);
        if (inward < 0) {
          this.playerShip.velocity.addScaledVector(normal, -inward * 1.35);
        }
      }
    }

    for (const p of this.animatedPlanets) {
      const pPos = new THREE.Vector3();
      p.bodyGroup.getWorldPosition(pPos);
      const dist = shipPos.distanceTo(pPos);
      const altitude = dist - p.data.radius;

      // Gentle magnetic repulsion right above planet surface so player can skim smoothly
      const minAlt = p.data.radius * 0.1 + 4.5;
      if (altitude < minAlt) {
        const normal = shipPos.clone().sub(pPos).normalize();
        shipPos.copy(pPos).addScaledVector(normal, p.data.radius + minAlt);
        const inward = this.playerShip.velocity.dot(normal);
        if (inward < 0) {
          this.playerShip.velocity.addScaledVector(normal, -inward * 1.25);
        }
      }

      const proximityRange = p.data.radius * 2.4;
      if (altitude < proximityRange) {
        const atmoRatio = Math.max(0, 1 - altitude / (p.data.radius * 0.9));
        if (!closest || altitude < closest.altitude) {
          closest = { planet: p.data, altitude: Math.max(0.5, altitude), atmoRatio };
        }
      }
    }

    return closest;
  }

  /**
   * Checks if player flew directly through a wormhole aperture!
   */
  checkWormholeTransit(): AnomalyData | null {
    const shipPos = this.playerShip.group.position;
    for (const anom of this.animatedAnomalies) {
      if (anom.data.kind !== 'wormhole') continue;
      const dist = shipPos.distanceTo(anom.root.position);
      if (dist < anom.data.scale * 1.1) {
        return anom.data;
      }
    }
    return null;
  }

  update(dt: number, elapsedTime: number, warpIntensity: number): void {
    const clampedDt = Math.min(dt, 0.05);

    // Update skybox & shader uniforms
    if (this.skyboxMat) {
      this.skyboxMat.uniforms.uTime.value = elapsedTime;
    }
    if (this.skyboxMesh) {
      this.skyboxMesh.position.copy(this.camera.position);
    }
    if (this.starfieldPoints) {
      this.starfieldPoints.position.copy(this.camera.position);
    }

    for (const mat of this.animatedMaterials) {
      if (mat.uniforms.uTime) {
        mat.uniforms.uTime.value = elapsedTime;
      }
    }

    if (this.pulsarGroup) {
      this.pulsarGroup.rotation.y = elapsedTime * 1.85;
    }
    if (this.binaryGroup) {
      this.binaryGroup.rotation.y = elapsedTime * 0.14;
    }

    // Orbit & rotate planets, rings, moons
    const worldCenter = new THREE.Vector3();
    for (const p of this.animatedPlanets) {
      p.angle += p.data.orbitSpeed * clampedDt;
      p.bodyGroup.position.set(
        Math.cos(p.angle) * p.data.orbitRadius,
        0,
        Math.sin(p.angle) * p.data.orbitRadius
      );
      p.surfaceMesh.rotation.y += p.data.rotationSpeed * clampedDt;
      if (p.cloudMesh) {
        p.cloudMesh.rotation.y += p.data.rotationSpeed * 1.35 * clampedDt;
      }
      if (p.ringMesh) {
        p.bodyGroup.getWorldPosition(worldCenter);
        (p.ringMesh.material as THREE.ShaderMaterial).uniforms.uPlanetCenter.value.copy(worldCenter);
      }
      for (const m of p.moons) {
        m.pivot.rotation.y += m.speed * clampedDt;
        m.mesh.rotation.y += 0.18 * clampedDt;
      }
    }

    // Slowly rotate asteroid belts
    for (const belt of this.asteroidMeshes) {
      belt.rotation.y += 0.0045 * clampedDt;
    }

    // Animate anomalies
    for (const anom of this.animatedAnomalies) {
      anom.extraAnim?.(elapsedTime, clampedDt);
    }

    // Animate expanding Quantum Scanner pulse sphere
    if (this.scanWaveActive) {
      this.scanWaveProgress += clampedDt * 0.65;
      if (this.scanWaveProgress >= 1.0) {
        this.scanWaveActive = false;
        this.scannerWave.visible = false;
      } else {
        const radius = 5 + Math.pow(this.scanWaveProgress, 0.72) * 850;
        this.scannerWave.scale.setScalar(radius);
        this.scannerWaveMat.uniforms.uProgress.value = this.scanWaveProgress;
      }
    }

    // Wrap local space dust around ship so particles continuously stream past
    const shipPos = this.playerShip.group.position;
    const halfBox = 130;
    const posAttr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.dustPositions.length; i += 3) {
      let dx = this.dustPositions[i] - shipPos.x;
      let dy = this.dustPositions[i + 1] - shipPos.y;
      let dz = this.dustPositions[i + 2] - shipPos.z;
      if (dx > halfBox) this.dustPositions[i] -= halfBox * 2;
      else if (dx < -halfBox) this.dustPositions[i] += halfBox * 2;
      if (dy > halfBox) this.dustPositions[i + 1] -= halfBox * 2;
      else if (dy < -halfBox) this.dustPositions[i + 1] += halfBox * 2;
      if (dz > halfBox) this.dustPositions[i + 2] -= halfBox * 2;
      else if (dz < -halfBox) this.dustPositions[i + 2] += halfBox * 2;
    }
    posAttr.needsUpdate = true;

    // Camera Rig
    this.updateCamera(clampedDt, elapsedTime, warpIntensity);

    // Warp tunnel shader update
    this.warpMat.uniforms.uTime.value = elapsedTime;
    this.setWarpIntensity(warpIntensity);

    this.composer.render();
  }

  private updateCamera(dt: number, elapsedTime: number, warpIntensity: number): void {
    const ship = this.playerShip;

    if (this.titleMode) {
      // Majestic cinematic orbit around the parked explorer ship & cosmos
      const angle = elapsedTime * 0.14;
      const offset = new THREE.Vector3(Math.cos(angle) * 15, 4.2 + Math.sin(elapsedTime * 0.25) * 1.4, Math.sin(angle) * 15);
      this.camera.position.copy(ship.group.position).add(offset);
      this.camera.lookAt(ship.group.position.clone().add(new THREE.Vector3(0, 0.5, 0)));
      ship.setCockpitVisibility(false);
      return;
    }

    if (this.photoMode) {
      ship.setCockpitVisibility(false);
      const x = Math.cos(this.photoPitch) * Math.sin(this.photoYaw) * this.photoDistance;
      const y = Math.sin(this.photoPitch) * this.photoDistance;
      const z = Math.cos(this.photoPitch) * Math.cos(this.photoYaw) * this.photoDistance;
      this.camera.position.copy(ship.group.position).add(new THREE.Vector3(x, y, z));
      this.camera.lookAt(ship.group.position);
      return;
    }

    ship.setCockpitVisibility(this.firstPerson);

    // Dynamic FOV kick with speed / boost / warp
    const speedRatio = Math.min(1.5, ship.getSpeed() / 160);
    const targetFov = 62 + speedRatio * 10 + (ship.isBoosting ? 8 : 0) + warpIntensity * 32;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, dt * 5.0);
    this.camera.updateProjectionMatrix();

    if (this.firstPerson) {
      const cockpitOffset = new THREE.Vector3(0, 0.52, -0.9).applyQuaternion(ship.group.quaternion);
      this.camera.position.copy(ship.group.position).add(cockpitOffset);
      this.camera.quaternion.copy(ship.group.quaternion);
    } else {
      const backDist = 11.5 + speedRatio * 2.8 + (ship.isBoosting ? 2.2 : 0);
      const upDist = 3.2 + speedRatio * 0.4;
      const desiredOffset = new THREE.Vector3(0, upDist, backDist).applyQuaternion(ship.group.quaternion);
      const desiredPos = ship.group.position.clone().add(desiredOffset);

      // Subtle camera shake during boost or warp
      const shakeAmt = (ship.isBoosting ? 0.08 : 0) + warpIntensity * 0.25;
      if (shakeAmt > 0.001) {
        desiredPos.x += (Math.random() - 0.5) * shakeAmt;
        desiredPos.y += (Math.random() - 0.5) * shakeAmt;
      }

      this.smoothCamPos.lerp(desiredPos, Math.min(1, dt * 8.5));
      this.camera.position.copy(this.smoothCamPos);

      const lookAhead = new THREE.Vector3(0, 0.7, -26).applyQuaternion(ship.group.quaternion);
      const desiredLook = ship.group.position.clone().add(lookAhead);
      this.smoothCamLook.lerp(desiredLook, Math.min(1, dt * 11.0));
      const shipUp = new THREE.Vector3(0, 1, 0).applyQuaternion(ship.group.quaternion);
      this.camera.up.lerp(shipUp, Math.min(1, dt * 6.5)).normalize();
      this.camera.lookAt(this.smoothCamLook);
    }
  }
}

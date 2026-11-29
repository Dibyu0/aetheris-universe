import * as THREE from 'three';
import {
  DiscoveryEntry,
  GalaxyStarNode,
  SavedState,
  ShipUpgrades,
  StarSystemData,
  TargetableObject
} from '../engine/types';
import { UniverseGenerator } from '../engine/universe';
import { SoundEngine } from '../engine/audio';
import { SpaceScene } from '../scene/SpaceScene';
import { FlightInput } from '../scene/PlayerShip';
import { HUD } from '../ui/HUD';
import { GalaxyMap } from '../ui/GalaxyMap';

const STORAGE_PREFIX = 'aetheris_save_v1_';

export class Game {
  private spaceScene: SpaceScene;
  private sound = new SoundEngine();
  private hud = new HUD();
  private galaxyMap: GalaxyMap;
  private universe: UniverseGenerator;

  private state: SavedState;
  private currentSystem!: StarSystemData;
  private selectedTarget: TargetableObject | null = null;

  private started = false;
  private activeModal: string | null = null;
  private keys = new Set<string>();
  private mouseNormX = 0;
  private mouseNormY = 0;
  private mouseActive = false;

  // Photo mode drag
  private photoDragging = false;
  private lastDragX = 0;
  private lastDragY = 0;

  // Scanner state
  private scanningTarget: TargetableObject | null = null;
  private scanProgress = 0;

  // Warp transition state
  private warping = false;
  private warpTimer = 0;
  private warpDuration = 2.8;
  private warpSwapped = false;
  private pendingWarpNode: GalaxyStarNode | null = null;
  private wormholeCooldown = 0;

  private lastTime = performance.now();
  private elapsedTime = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.spaceScene = new SpaceScene(canvas);
    this.universe = new UniverseGenerator('AETHER-7749');
    this.state = this.loadOrCreateState('AETHER-7749');

    const mapCanvas = document.getElementById('galaxy-map-canvas') as HTMLCanvasElement;
    this.galaxyMap = new GalaxyMap(mapCanvas, (node, dist, inRange) => {
      const isCurrent = node.id === this.currentSystem.node.id;
      const visited = this.state.visitedSystems.includes(node.id);
      this.hud.updateGalaxySidebar(node, dist, inRange, isCurrent, visited);
    });

    this.applyUpgradesToShip();
    this.enterSystem(this.state.currentSystemId, false);
    this.bindUI();
    this.bindInputs();

    requestAnimationFrame(this.loop);
  }

  private loadOrCreateState(seed: string): SavedState {
    const cleanSeed = seed.trim().toUpperCase() || 'AETHER-7749';
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + cleanSeed);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedState;
        if (parsed && parsed.universeSeed === cleanSeed) {
          return parsed;
        }
      }
    } catch {
      // ignore corrupted storage
    }

    return {
      universeSeed: cleanSeed,
      currentSystemId: 'SYS-HOME-000',
      aetherData: 150,
      visitedSystems: ['SYS-HOME-000'],
      discoveries: {},
      upgrades: {
        hyperdrive: 1,
        thrusters: 1,
        scanner: 1,
        veilDecoder: 1
      }
    };
  }

  private saveState(): void {
    try {
      localStorage.setItem(STORAGE_PREFIX + this.state.universeSeed, JSON.stringify(this.state));
    } catch {
      // ignore quota errors
    }
  }

  private getWarpRange(): number {
    return 25 + this.state.upgrades.hyperdrive * 18;
  }

  private getScanRange(): number {
    return 1200 + this.state.upgrades.scanner * 650;
  }

  private getDataMultiplier(): number {
    return 1 + (this.state.upgrades.veilDecoder - 1) * 0.25;
  }

  private applyUpgradesToShip(): void {
    this.spaceScene.playerShip.thrustMultiplier = 0.85 + this.state.upgrades.thrusters * 0.22;
  }

  private enterSystem(nodeId: string, logDiscoveryBanner = true): void {
    const system = this.universe.getStarSystem(nodeId);
    this.currentSystem = system;
    this.state.currentSystemId = system.node.id;
    if (!this.state.visitedSystems.includes(system.node.id)) {
      this.state.visitedSystems.push(system.node.id);
    }

    this.spaceScene.loadSystem(system);
    this.sound.setSystemMood(system.ambientScale);
    this.hud.updateSystemHeader(system);

    // Auto-select first interesting anomaly or planet
    const defaultTarget =
      this.spaceScene.targetables.find((t) => t.kind === 'planet') ??
      this.spaceScene.targetables[0] ??
      null;
    this.selectTarget(defaultTarget, false);

    // Auto-log newly visited Star System into Xenocodex
    const sysDiscId = `SYSTEM-${system.node.id}`;
    if (!this.state.discoveries[sysDiscId]) {
      const reward = Math.round((system.isBlackHole ? 240 : system.isPulsar ? 200 : 100) * this.getDataMultiplier());
      const entry: DiscoveryEntry = {
        id: sysDiscId,
        category: 'system',
        name: system.node.name,
        subtitle: system.node.starClass,
        systemName: system.node.name,
        systemId: system.node.id,
        lore: system.isBlackHole
          ? `A supermassive gravitational singularity bending starlight across ${system.node.sectorName}. Extreme tidal shears warp the surrounding accretion halo.`
          : system.isPulsar
            ? `A hyper-magnetized rotating neutron star sweeping twin relativistic plasma beams through the ${system.nebula.name} nebula.`
            : `An uncharted ${system.node.starClass.toLowerCase()} illuminating ${system.planets.length} worlds and ${system.anomalies.length} anomalous signatures inside ${system.node.sectorName}.`,
        stats: {
          SECTOR: system.node.sectorName,
          NEBULA: system.nebula.name,
          WORLDS: String(system.planets.length),
          ANOMALIES: String(system.anomalies.length)
        },
        reward,
        timestamp: Date.now(),
        accentColor: system.node.colorHex
      };
      this.state.discoveries[sysDiscId] = entry;
      if (logDiscoveryBanner) {
        this.state.aetherData += reward;
        this.hud.showDiscoveryBanner(
          'NEW STAR SYSTEM CHARTED',
          system.node.name,
          `${system.node.starClass} — ${system.planets.length} Worlds & ${system.anomalies.length} Anomalies detected.`,
          `+${reward} AETHER DATA`
        );
        this.sound.playDiscoveryFanfare(system.isBlackHole || system.isPulsar);
      }
      this.saveState();
    }

    this.refreshSystemListUI();
    this.hud.updateBalances(this.state.aetherData, Object.keys(this.state.discoveries).length);
  }

  private refreshSystemListUI(): void {
    this.hud.rebuildSystemList(
      this.spaceScene.targetables,
      this.selectedTarget?.id ?? null,
      this.state.discoveries,
      (obj) => this.selectTarget(obj, true)
    );
  }

  private selectTarget(target: TargetableObject | null, playAudio: boolean): void {
    this.selectedTarget = target;
    this.scanningTarget = null;
    this.scanProgress = 0;
    this.hud.updateScanProgress(null);
    this.hud.highlightSelectedInList(target?.id ?? null);
    if (playAudio && target) {
      this.sound.playTargetLock();
    }
  }

  private bindUI(): void {
    const seedInput = document.getElementById('seed-input') as HTMLInputElement;

    document.getElementById('btn-random-seed')!.addEventListener('click', () => {
      const prefixes = ['AETHER', 'VEIL', 'ORION', 'LYRA', 'NYX', 'CYGNUS', 'HYPERION', 'SOLSTICE'];
      const p = prefixes[Math.floor(Math.random() * prefixes.length)];
      const num = Math.floor(1000 + Math.random() * 8999);
      seedInput.value = `${p}-${num}`;
      this.previewUniverseSeed(seedInput.value);
    });

    seedInput.addEventListener('change', () => {
      this.previewUniverseSeed(seedInput.value);
    });

    document.getElementById('btn-launch')!.addEventListener('click', () => {
      const chosenSeed = seedInput.value.trim().toUpperCase() || 'AETHER-7749';
      if (chosenSeed !== this.universe.universeSeed) {
        this.previewUniverseSeed(chosenSeed);
      }
      this.startExperience();
    });

    // Top HUD Buttons
    document.getElementById('btn-map')!.addEventListener('click', () => this.toggleModal('modal-galaxy'));
    document.getElementById('btn-codex')!.addEventListener('click', () => this.toggleModal('modal-codex'));
    document.getElementById('btn-upgrades')!.addEventListener('click', () => this.toggleModal('modal-upgrades'));
    document.getElementById('btn-help')!.addEventListener('click', () => this.toggleModal('modal-help'));
    document.getElementById('btn-photo')!.addEventListener('click', () => this.togglePhotoMode());
    document.getElementById('btn-exit-photo')!.addEventListener('click', () => this.togglePhotoMode());

    const audioBtn = document.getElementById('btn-audio')!;
    audioBtn.addEventListener('click', () => {
      this.sound.init();
      const muted = this.sound.toggleMute();
      audioBtn.textContent = muted ? '🔇' : '🔊';
    });

    // Target quick actions
    document.getElementById('btn-engage-cruise')!.addEventListener('click', () => this.togglePulseCruise());
    document.getElementById('btn-scan-target')!.addEventListener('click', () => this.initiateQuantumScan());

    // Modal close buttons & backdrop clicks
    document.querySelectorAll('.modal-close').forEach((btn) => {
      btn.addEventListener('click', () => this.closeModals());
    });
    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) this.closeModals();
      });
    });

    // Galaxy Map actions
    document.getElementById('btn-find-anomaly')!.addEventListener('click', () => {
      const found = this.galaxyMap.focusRandomAnomaly();
      if (found) this.sound.playTargetLock();
    });

    document.getElementById('btn-warp-jump')!.addEventListener('click', () => {
      const sel = this.galaxyMap.getSelectedNode();
      if (sel && sel.id !== this.currentSystem.node.id) {
        this.closeModals();
        this.initiateWarp(sel);
      }
    });

    document.getElementById('btn-coord-jump')!.addEventListener('click', () => {
      const input = document.getElementById('coord-seed-input') as HTMLInputElement;
      const val = input.value.trim();
      if (!val) return;
      const customNode = this.universe.getOrCreateCustomNode(val);
      this.closeModals();
      this.initiateWarp(customNode);
      input.value = '';
    });

    // Codex Tabs
    document.querySelectorAll('.codex-tabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.codex-tabs .tab-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const tab = (btn as HTMLElement).dataset.tab as 'all' | 'system' | 'planet' | 'anomaly';
        this.hud.renderCodex(this.state.discoveries, tab);
      });
    });
  }

  private previewUniverseSeed(seed: string): void {
    this.universe = new UniverseGenerator(seed);
    this.state = this.loadOrCreateState(seed);
    this.applyUpgradesToShip();
    this.enterSystem(this.state.currentSystemId, false);
  }

  private startExperience(): void {
    this.started = true;
    this.spaceScene.titleMode = false;
    this.sound.init();
    this.sound.setSystemMood(this.currentSystem.ambientScale);
    document.getElementById('title-screen')!.classList.add('fade-out');
    window.setTimeout(() => {
      document.getElementById('title-screen')!.classList.add('hidden');
    }, 650);
    this.hud.showGameplayHUD(true);
    this.hud.showDiscoveryBanner(
      'EXPEDITION ONLINE — AEV-09 AETHERION',
      this.currentSystem.node.name,
      'Lock onto planets or anomalies, press G for Pulse Cruise, F to Scan, or M to open the 3D Galaxy Map.',
      `${this.currentSystem.planets.length} WORLDS · ${this.currentSystem.anomalies.length} ANOMALIES`
    );
  }

  private bindInputs(): void {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!this.started) return;

      const code = e.code;
      this.keys.add(code);

      if (code === 'Escape') {
        if (this.activeModal) this.closeModals();
        else if (this.spaceScene.photoMode) this.togglePhotoMode();
        return;
      }

      if (code === 'KeyM') {
        e.preventDefault();
        this.toggleModal('modal-galaxy');
      } else if (code === 'KeyL') {
        e.preventDefault();
        this.toggleModal('modal-codex');
      } else if (code === 'KeyU') {
        e.preventDefault();
        this.toggleModal('modal-upgrades');
      } else if (code === 'KeyH') {
        e.preventDefault();
        this.toggleModal('modal-help');
      } else if (code === 'KeyP') {
        e.preventDefault();
        this.togglePhotoMode();
      } else if (!this.activeModal && !this.spaceScene.photoMode) {
        if (code === 'KeyC') {
          this.spaceScene.firstPerson = !this.spaceScene.firstPerson;
          this.hud.setCockpitOverlay(this.spaceScene.firstPerson);
        } else if (code === 'KeyG') {
          this.togglePulseCruise();
        } else if (code === 'KeyF') {
          this.initiateQuantumScan();
        } else if (code === 'Tab') {
          e.preventDefault();
          this.cycleTarget();
        } else if (code === 'KeyX') {
          this.spaceScene.playerShip.isAutopilot = false;
          this.spaceScene.playerShip.velocity.set(0, 0, 0);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('mousemove', (e) => {
      if (this.spaceScene.photoMode && this.photoDragging) {
        const dx = e.clientX - this.lastDragX;
        const dy = e.clientY - this.lastDragY;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        this.spaceScene.photoYaw -= dx * 0.008;
        this.spaceScene.photoPitch = Math.max(-1.35, Math.min(1.35, this.spaceScene.photoPitch + dy * 0.008));
        return;
      }

      this.mouseNormX = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouseNormY = (e.clientY / window.innerHeight) * 2 - 1;
      this.mouseActive = true;
    });

    window.addEventListener('mousedown', (e) => {
      if (this.spaceScene.photoMode) {
        this.photoDragging = true;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
      } else if (this.started && !this.activeModal && e.button === 2) {
        this.initiateQuantumScan();
      }
    });

    window.addEventListener('mouseup', () => {
      this.photoDragging = false;
    });

    window.addEventListener('contextmenu', (e) => {
      if (this.started && !this.activeModal) e.preventDefault();
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (this.spaceScene.photoMode) {
          e.preventDefault();
          this.spaceScene.photoDistance = Math.max(
            6,
            Math.min(60, this.spaceScene.photoDistance + e.deltaY * 0.02)
          );
        }
      },
      { passive: false }
    );
  }

  private toggleModal(id: string): void {
    if (this.spaceScene.photoMode) this.togglePhotoMode();
    if (this.activeModal === id) {
      this.closeModals();
      return;
    }
    this.closeModals();
    this.activeModal = id;
    document.getElementById(id)!.classList.remove('hidden');

    if (id === 'modal-galaxy') {
      const range = this.getWarpRange();
      document.getElementById('map-warp-range')!.textContent = `${range} LY`;
      this.galaxyMap.setData(
        this.universe.galaxyNodes,
        this.currentSystem.node.id,
        this.state.visitedSystems,
        range
      );
      this.hud.renderGalaxyBookmarks(
        this.universe.galaxyNodes,
        this.state.visitedSystems,
        (node) => {
          this.galaxyMap.selectNode(node);
          this.sound.playTargetLock();
        }
      );
      this.galaxyMap.open();
    } else if (id === 'modal-codex') {
      this.hud.renderCodex(this.state.discoveries);
    } else if (id === 'modal-upgrades') {
      this.hud.renderUpgrades(this.state.upgrades, this.state.aetherData, (key, cost) =>
        this.buyUpgrade(key, cost)
      );
    }
  }

  private closeModals(): void {
    if (this.activeModal === 'modal-galaxy') {
      this.galaxyMap.close();
    }
    document.querySelectorAll('.modal-overlay').forEach((el) => el.classList.add('hidden'));
    this.activeModal = null;
  }

  private togglePhotoMode(): void {
    if (!this.started) return;
    if (this.activeModal) this.closeModals();
    this.spaceScene.photoMode = !this.spaceScene.photoMode;
    this.hud.setPhotoMode(this.spaceScene.photoMode);
    if (this.spaceScene.photoMode) {
      this.hud.setCockpitOverlay(false);
    } else {
      this.hud.setCockpitOverlay(this.spaceScene.firstPerson);
    }
  }

  private buyUpgrade(key: keyof ShipUpgrades, cost: number): void {
    if (this.state.aetherData < cost || this.state.upgrades[key] >= 5) return;
    this.state.aetherData -= cost;
    this.state.upgrades[key] += 1;
    this.applyUpgradesToShip();
    this.saveState();
    this.sound.playDiscoveryFanfare(false);
    this.hud.updateBalances(this.state.aetherData, Object.keys(this.state.discoveries).length);
    this.hud.renderUpgrades(this.state.upgrades, this.state.aetherData, (k, c) =>
      this.buyUpgrade(k, c)
    );
  }

  private cycleTarget(): void {
    const list = this.spaceScene.targetables;
    if (list.length === 0) return;
    const idx = this.selectedTarget ? list.findIndex((t) => t.id === this.selectedTarget!.id) : -1;
    const next = list[(idx + 1) % list.length];
    this.selectTarget(next, true);
  }

  private togglePulseCruise(): void {
    if (!this.selectedTarget || this.warping) return;
    this.spaceScene.playerShip.isAutopilot = !this.spaceScene.playerShip.isAutopilot;
    this.sound.playTargetLock();
  }

  private initiateQuantumScan(): void {
    if (this.warping) return;
    this.spaceScene.triggerScannerPulse();
    this.sound.playScanPulse();

    // If no target is selected, auto-lock closest unscanned object within scan range
    if (!this.selectedTarget) {
      const shipPos = this.spaceScene.playerShip.group.position;
      let best: TargetableObject | null = null;
      let bestDist = Infinity;
      for (const obj of this.spaceScene.targetables) {
        const wp = obj.getWorldPosition();
        const d = shipPos.distanceTo(new THREE.Vector3(wp.x, wp.y, wp.z));
        if (d < bestDist) {
          bestDist = d;
          best = obj;
        }
      }
      if (best) this.selectTarget(best, false);
    }

    if (!this.selectedTarget) return;

    const wp = this.selectedTarget.getWorldPosition();
    const dist = this.spaceScene.playerShip.group.position.distanceTo(
      new THREE.Vector3(wp.x, wp.y, wp.z)
    );
    const maxScan = this.getScanRange();

    if (dist <= maxScan) {
      this.scanningTarget = this.selectedTarget;
      this.scanProgress = 0.01;
    } else {
      this.hud.showDiscoveryBanner(
        'QUANTUM SCANNER OUT OF RANGE',
        this.selectedTarget.name,
        `Move within ${maxScan} u (press G for Pulse Cruise) or upgrade Quantum Scanner.`,
        `CURRENT DIST: ${Math.round(dist)} u`
      );
    }
  }

  private completeScan(target: TargetableObject): void {
    this.scanningTarget = null;
    this.scanProgress = 0;
    this.hud.updateScanProgress(null);
    this.spaceScene.playerShip.setScanConeIntensity(0);

    const alreadyScanned = Boolean(this.state.discoveries[target.id]);
    const mult = this.getDataMultiplier();

    if (target.planetData) {
      const p = target.planetData;
      const reward = alreadyScanned ? 0 : Math.round(p.scanReward * mult);
      if (!alreadyScanned) {
        this.state.aetherData += reward;
        this.state.discoveries[target.id] = {
          id: target.id,
          category: 'planet',
          name: p.name,
          subtitle: p.biomeLabel,
          systemName: this.currentSystem.node.name,
          systemId: this.currentSystem.node.id,
          lore: p.lore,
          stats: {
            GRAVITY: `${p.gravityG} G`,
            TEMP: `${p.tempKelvin} K`,
            ATMO: p.atmosphereComp,
            BIOSPHERE: p.biosphere
          },
          reward,
          timestamp: Date.now(),
          accentColor: target.colorHex
        };
        this.saveState();
        this.refreshSystemListUI();
      }
      this.sound.playDiscoveryFanfare(false);
      this.hud.showDiscoveryBanner(
        alreadyScanned ? 'PLANETARY ARCHIVE RECALLED' : 'WORLD SURVEY COMPLETE',
        p.name,
        p.lore,
        alreadyScanned ? `BIOSPHERE: ${p.biosphere}` : `+${reward} AETHER DATA`
      );
    } else if (target.anomalyData) {
      const a = target.anomalyData;
      const reward = alreadyScanned ? 0 : Math.round(a.scanReward * mult);
      if (!alreadyScanned) {
        this.state.aetherData += reward;
        this.state.discoveries[target.id] = {
          id: target.id,
          category: 'anomaly',
          name: a.name,
          subtitle: a.kindLabel,
          systemName: this.currentSystem.node.name,
          systemId: this.currentSystem.node.id,
          lore: a.lore,
          transmission: a.transmission,
          stats: {
            CLASS: a.kindLabel,
            SECTOR: this.currentSystem.node.sectorName
          },
          reward,
          timestamp: Date.now(),
          accentColor: a.colorHex
        };
        this.saveState();
        this.refreshSystemListUI();
      }
      this.sound.playDiscoveryFanfare(true);
      this.hud.showDiscoveryBanner(
        `DECODED TRANSMISSION — ${a.kindLabel}`,
        a.name,
        `${a.transmission} — ${a.lore}`,
        alreadyScanned ? 'STORED IN XENOCODEX' : `+${reward} AETHER DATA`
      );
    } else {
      // Star scan
      const reward = alreadyScanned ? 0 : Math.round(140 * mult);
      if (!alreadyScanned) {
        this.state.aetherData += reward;
        this.state.discoveries[target.id] = {
          id: target.id,
          category: 'system',
          name: `${target.name} CORE`,
          subtitle: target.subtitle,
          systemName: this.currentSystem.node.name,
          systemId: this.currentSystem.node.id,
          lore: `Direct spectroscopic sweep of ${target.name} reveals exotic heavy-element resonance matching Precursor stellar cartography.`,
          stats: {
            CLASS: target.subtitle,
            RADIUS: `${Math.round(target.radius)} u`
          },
          reward,
          timestamp: Date.now(),
          accentColor: target.colorHex
        };
        this.saveState();
        this.refreshSystemListUI();
      }
      this.sound.playDiscoveryFanfare(false);
      this.hud.showDiscoveryBanner(
        'STELLAR SPECTROSCOPY COMPLETE',
        target.name,
        `${target.subtitle} harmonic profile catalogued in the Xenocodex.`,
        alreadyScanned ? 'ALREADY ARCHIVED' : `+${reward} AETHER DATA`
      );
    }

    this.hud.updateBalances(this.state.aetherData, Object.keys(this.state.discoveries).length);
  }

  private initiateWarp(destination: GalaxyStarNode): void {
    if (this.warping) return;
    this.warping = true;
    this.warpTimer = 0;
    this.warpSwapped = false;
    this.pendingWarpNode = destination;
    this.spaceScene.playerShip.isAutopilot = false;
    this.scanningTarget = null;
    this.hud.updateScanProgress(null);
    this.sound.playWarpJump();
    this.hud.showDiscoveryBanner(
      'HYPERDRIVE ENGAGED',
      `WARPING TO ${destination.name}`,
      `${destination.starClass} // ${destination.sectorName}`,
      'HOLD STEADY'
    );
  }

  private readFlightInput(): FlightInput {
    if (!this.started || this.activeModal || this.spaceScene.photoMode || this.warping) {
      return {
        forward: 0,
        strafe: 0,
        vertical: 0,
        roll: 0,
        yaw: 0,
        pitch: 0,
        boost: false,
        brake: false
      };
    }

    const forward =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const strafe = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const vertical = (this.keys.has('KeyR') ? 1 : 0) - (this.keys.has('KeyV') ? 1 : 0);
    const roll = (this.keys.has('KeyQ') ? 1 : 0) - (this.keys.has('KeyE') ? 1 : 0);

    // Smooth cursor-gimbal steering with gentle deadzone in center
    let yaw = 0;
    let pitch = 0;
    if (this.mouseActive) {
      const deadzone = 0.08;
      const dx = Math.abs(this.mouseNormX) > deadzone ? (this.mouseNormX - Math.sign(this.mouseNormX) * deadzone) / (1 - deadzone) : 0;
      const dy = Math.abs(this.mouseNormY) > deadzone ? (this.mouseNormY - Math.sign(this.mouseNormY) * deadzone) / (1 - deadzone) : 0;
      yaw = -dx * Math.abs(dx) * 0.95;
      pitch = -dy * Math.abs(dy) * 0.85;
    }

    // Arrow left/right also steer yaw
    if (this.keys.has('ArrowLeft')) yaw += 0.9;
    if (this.keys.has('ArrowRight')) yaw -= 0.9;

    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const brake = this.keys.has('Space');

    // Manual thrust overrides Pulse Cruise autopilot
    if (forward !== 0 || strafe !== 0 || brake) {
      this.spaceScene.playerShip.isAutopilot = false;
    }

    return { forward, strafe, vertical, roll, yaw, pitch, boost, brake };
  }

  private loop = (now: number): void => {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsedTime += dt;
    if (this.wormholeCooldown > 0) this.wormholeCooldown -= dt;

    // Warp sequence animation
    let warpIntensity = 0;
    if (this.warping) {
      this.warpTimer += dt;
      const t = this.warpTimer / this.warpDuration;
      if (t < 0.5) {
        warpIntensity = Math.pow(t * 2, 1.5);
        this.hud.setWarpFlash(Math.max(0, (t - 0.36) / 0.14));
      } else {
        if (!this.warpSwapped && this.pendingWarpNode) {
          this.warpSwapped = true;
          this.enterSystem(this.pendingWarpNode.id, true);
        }
        warpIntensity = Math.pow(Math.max(0, 1 - (t - 0.5) * 2), 1.4);
        this.hud.setWarpFlash(Math.max(0, 1 - (t - 0.5) / 0.22));
      }
      if (t >= 1.0) {
        this.warping = false;
        this.pendingWarpNode = null;
        this.hud.setWarpFlash(0);
        warpIntensity = 0;
      }
    }

    // Flight & Autopilot
    const input = this.readFlightInput();
    let autopilotTarget: { pos: THREE.Vector3; stopDist: number; name: string } | null = null;
    if (this.spaceScene.playerShip.isAutopilot && this.selectedTarget) {
      const wp = this.selectedTarget.getWorldPosition();
      const stopDist =
        this.selectedTarget.kind === 'planet'
          ? this.selectedTarget.radius * 2.35 + 18
          : this.selectedTarget.kind === 'star'
            ? this.selectedTarget.radius * 3.1 + 40
            : this.selectedTarget.radius * 1.8 + 18;
      autopilotTarget = {
        pos: new THREE.Vector3(wp.x, wp.y, wp.z),
        stopDist,
        name: this.selectedTarget.name
      };
    }

    const speed = this.spaceScene.playerShip.updateFlight(
      dt,
      input,
      autopilotTarget,
      this.elapsedTime
    );

    // Planetary proximity, atmospheric dive & soft surface floor
    const proximity = this.spaceScene.resolvePlanetaryProximity();
    if (this.started && !this.spaceScene.photoMode) {
      this.hud.updateProximityPanel(proximity);
    }

    // Check Wormhole Transit!
    if (this.started && !this.warping && this.wormholeCooldown <= 0) {
      const wormhole = this.spaceScene.checkWormholeTransit();
      if (wormhole && wormhole.destinationSeed) {
        this.wormholeCooldown = 6.0;
        const destNode = this.universe.getOrCreateCustomNode(wormhole.destinationSeed);
        this.initiateWarp(destNode);
      }
    }

    // Active Quantum Scan Progress
    if (this.scanningTarget && !this.warping) {
      const wp = this.scanningTarget.getWorldPosition();
      const dist = this.spaceScene.playerShip.group.position.distanceTo(
        new THREE.Vector3(wp.x, wp.y, wp.z)
      );
      if (dist > this.getScanRange() * 1.15) {
        this.scanningTarget = null;
        this.scanProgress = 0;
        this.hud.updateScanProgress(null);
        this.spaceScene.playerShip.setScanConeIntensity(0);
      } else {
        const scanSpeed = 0.65 + (this.state.upgrades.scanner - 1) * 0.16;
        this.scanProgress += dt * scanSpeed;
        this.hud.updateScanProgress(this.scanProgress);
        this.spaceScene.playerShip.setScanConeIntensity(0.7 + 0.3 * Math.sin(this.elapsedTime * 16));
        if (this.scanProgress >= 1.0) {
          this.completeScan(this.scanningTarget);
        }
      }
    } else {
      this.spaceScene.playerShip.setScanConeIntensity(0);
    }

    // Audio engine update
    if (this.started) {
      this.sound.updateEngine(
        speed / (140 * this.spaceScene.playerShip.thrustMultiplier),
        this.spaceScene.playerShip.isBoosting || warpIntensity > 0.1
      );
    }

    // Render 3D scene
    this.spaceScene.update(dt, this.elapsedTime, warpIntensity);

    // Update live HUD readouts & 3D projected world brackets
    if (this.started && !this.spaceScene.photoMode) {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.spaceScene.playerShip.group.quaternion);
      const heading = ((Math.atan2(fwd.x, -fwd.z) * 180) / Math.PI + 360) % 360;
      this.hud.updateFlightTelemetry(
        speed,
        340 * this.spaceScene.playerShip.thrustMultiplier,
        this.spaceScene.playerShip.boostEnergy,
        heading,
        this.spaceScene.playerShip.autopilotStatus,
        this.activeModal ? 0 : this.mouseNormX,
        this.activeModal ? 0 : this.mouseNormY
      );

      if (this.selectedTarget) {
        const wp = this.selectedTarget.getWorldPosition();
        const dist = this.spaceScene.playerShip.group.position.distanceTo(
          new THREE.Vector3(wp.x, wp.y, wp.z)
        );
        this.hud.updateTargetPanel(
          this.selectedTarget,
          dist,
          Boolean(this.state.discoveries[this.selectedTarget.id])
        );
      } else {
        this.hud.updateTargetPanel(null, 0, false);
      }

      this.hud.updateWorldMarkers(
        this.spaceScene.targetables,
        this.selectedTarget?.id ?? null,
        this.state.discoveries,
        this.spaceScene.camera,
        this.spaceScene.playerShip.group.position
      );
    }

    requestAnimationFrame(this.loop);
  };
}

import * as THREE from 'three';
import {
  DiscoveryEntry,
  GalaxyStarNode,
  PlanetData,
  ShipUpgrades,
  StarSystemData,
  TargetableObject
} from '../engine/types';

export interface UpgradeSpec {
  key: keyof ShipUpgrades;
  name: string;
  desc: string;
  baseCost: number;
  effectText: (level: number) => string;
}

export const UPGRADE_SPECS: UpgradeSpec[] = [
  {
    key: 'hyperdrive',
    name: 'VEIL HYPERDRIVE CORE',
    desc: 'Expands interstellar warp jump range across galactic spiral arms.',
    baseCost: 220,
    effectText: (lvl) => `Jump Range: ${25 + lvl * 18} LY`
  },
  {
    key: 'thrusters',
    name: 'AETHER ION THRUSTERS',
    desc: 'Boosts sub-light cruise speed, afterburner output, and Pulse Cruise velocity.',
    baseCost: 180,
    effectText: (lvl) => `Thrust Output: ${Math.round((0.85 + lvl * 0.22) * 100)}%`
  },
  {
    key: 'scanner',
    name: 'QUANTUM DEEP SCANNER',
    desc: 'Extends quantum analysis range and accelerates target scan speed.',
    baseCost: 200,
    effectText: (lvl) => `Scan Range: ${1200 + lvl * 650} u`
  },
  {
    key: 'veilDecoder',
    name: 'PRECURSOR VEIL DECODER',
    desc: 'Amplifies Aether Data harvested from alien anomalies, relics, and worlds.',
    baseCost: 260,
    effectText: (lvl) => `Data Yield: +${(lvl - 1) * 25}%`
  }
];

export class HUD {
  private hudEl = document.getElementById('hud')!;
  private reticleEl = document.getElementById('flight-reticle')!;
  private cursorGimbalEl = document.getElementById('cursor-gimbal')!;
  private markersEl = document.getElementById('world-markers')!;
  private cockpitOverlay = document.getElementById('cockpit-overlay')!;
  private warpFlashEl = document.getElementById('warp-flash')!;
  private atmoTintEl = document.getElementById('atmo-tint')!;
  private photoBarEl = document.getElementById('photo-mode-bar')!;

  private systemNameEl = document.getElementById('hud-system-name')!;
  private starClassEl = document.getElementById('hud-star-class')!;
  private systemCoordsEl = document.getElementById('hud-system-coords')!;
  private headingEl = document.getElementById('hud-heading')!;
  private discCountEl = document.getElementById('hud-discoveries-count')!;
  private aetherDataEl = document.getElementById('hud-aether-data')!;
  private bodyCountEl = document.getElementById('hud-body-count')!;
  private bodyListEl = document.getElementById('system-body-list')!;

  private targetPanelEl = document.getElementById('target-panel')!;
  private targetTypeEl = document.getElementById('target-type-label')!;
  private targetScanBadgeEl = document.getElementById('target-scan-badge')!;
  private targetNameEl = document.getElementById('target-name')!;
  private targetSubtitleEl = document.getElementById('target-subtitle')!;
  private targetStatsEl = document.getElementById('target-stats')!;

  private proxPanelEl = document.getElementById('proximity-panel')!;
  private proxNameEl = document.getElementById('prox-planet-name')!;
  private proxAltEl = document.getElementById('prox-alt')!;
  private proxGravEl = document.getElementById('prox-grav')!;
  private proxTempEl = document.getElementById('prox-temp')!;
  private proxAtmoEl = document.getElementById('prox-atmo')!;

  private speedEl = document.getElementById('hud-speed')!;
  private barSpeedEl = document.getElementById('bar-speed')!;
  private boostEl = document.getElementById('hud-boost')!;
  private barBoostEl = document.getElementById('bar-boost')!;
  private flightModeEl = document.getElementById('hud-flight-mode')!;

  private scanArcWrap = document.getElementById('scan-arc-wrap')!;
  private scanCircle = document.getElementById('scan-progress-circle')!;
  private scanPctEl = document.getElementById('scan-pct')!;

  private discBanner = document.getElementById('discovery-banner')!;
  private discEyebrow = document.getElementById('disc-eyebrow')!;
  private discTitle = document.getElementById('disc-title')!;
  private discDesc = document.getElementById('disc-desc')!;
  private discReward = document.getElementById('disc-reward')!;
  private bannerTimeout: number | null = null;

  private markerNodes = new Map<string, HTMLDivElement>();
  private codexFilter: 'all' | 'system' | 'planet' | 'anomaly' = 'all';

  showGameplayHUD(visible: boolean): void {
    this.hudEl.classList.toggle('hidden', !visible);
    this.reticleEl.classList.toggle('hidden', !visible);
    this.markersEl.classList.toggle('hidden', !visible);
  }

  setPhotoMode(active: boolean): void {
    this.hudEl.classList.toggle('hidden', active);
    this.reticleEl.classList.toggle('hidden', active);
    this.markersEl.classList.toggle('hidden', active);
    this.photoBarEl.classList.toggle('hidden', !active);
  }

  setCockpitOverlay(active: boolean): void {
    this.cockpitOverlay.classList.toggle('hidden', !active);
  }

  setWarpFlash(opacity: number): void {
    this.warpFlashEl.style.opacity = String(Math.max(0, Math.min(1, opacity)));
  }

  setAtmoTint(color: [number, number, number] | null, strength: number): void {
    if (!color || strength <= 0.01) {
      this.atmoTintEl.style.opacity = '0';
      return;
    }
    const r = Math.round(color[0] * 255);
    const g = Math.round(color[1] * 255);
    const b = Math.round(color[2] * 255);
    this.atmoTintEl.style.background = `radial-gradient(circle at center, transparent 42%, rgba(${r},${g},${b},0.48) 100%)`;
    this.atmoTintEl.style.opacity = String(Math.min(0.85, strength));
  }

  updateSystemHeader(system: StarSystemData): void {
    this.systemNameEl.textContent = system.node.name;
    this.starClassEl.textContent = system.node.starClass;
    this.starClassEl.style.borderColor = system.node.colorHex;
    this.starClassEl.style.color = system.node.colorHex;
    const distFromOrigin = Math.hypot(system.node.x, system.node.y, system.node.z).toFixed(1);
    this.systemCoordsEl.textContent = `${system.node.sectorName.toUpperCase()} // ${distFromOrigin} LY FROM PRIME`;
  }

  updateBalances(aetherData: number, discoveryCount: number): void {
    this.aetherDataEl.textContent = `${aetherData.toLocaleString()} AD`;
    this.discCountEl.textContent = String(discoveryCount);
    const upgBal = document.getElementById('upg-aether-balance');
    if (upgBal) upgBal.textContent = `${aetherData.toLocaleString()} AD`;
  }

  rebuildSystemList(
    targetables: TargetableObject[],
    selectedId: string | null,
    discoveries: Record<string, DiscoveryEntry>,
    onSelect: (obj: TargetableObject) => void
  ): void {
    this.bodyCountEl.textContent = `${targetables.length} SIGNALS`;
    this.bodyListEl.innerHTML = '';

    for (const obj of targetables) {
      const scanned = Boolean(discoveries[obj.id]);
      const btn = document.createElement('button');
      btn.className = `body-item${obj.id === selectedId ? ' selected' : ''}${obj.kind === 'anomaly' ? ' is-anomaly' : ''}`;
      btn.dataset.id = obj.id;
      const icon = obj.kind === 'star' ? '✦' : obj.kind === 'anomaly' ? '◈' : '●';
      btn.innerHTML = `
        <span class="body-dot" style="color:${obj.colorHex}">${icon}</span>
        <span class="body-info">
          <span class="body-title">${obj.name}</span>
          <span class="body-sub">${obj.subtitle}</span>
        </span>
        <span class="body-status ${scanned ? 'done' : ''}">${scanned ? '✓' : '○'}</span>
      `;
      btn.addEventListener('click', () => onSelect(obj));
      this.bodyListEl.appendChild(btn);
    }

    // Reset 3D marker DOM nodes for new system
    this.markersEl.innerHTML = '';
    this.markerNodes.clear();
    for (const obj of targetables) {
      const el = document.createElement('div');
      el.className = `world-marker kind-${obj.kind}`;
      el.style.display = 'none';
      el.innerHTML = `
        <div class="wm-diamond" style="border-color:${obj.colorHex}"></div>
        <div class="wm-label">
          <span class="wm-name">${obj.name}</span>
          <span class="wm-dist">0 u</span>
        </div>
      `;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelect(obj);
      });
      this.markersEl.appendChild(el);
      this.markerNodes.set(obj.id, el);
    }
  }

  highlightSelectedInList(selectedId: string | null): void {
    const items = this.bodyListEl.querySelectorAll('.body-item');
    items.forEach((el) => {
      el.classList.toggle('selected', (el as HTMLElement).dataset.id === selectedId);
    });
  }

  updateTargetPanel(
    target: TargetableObject | null,
    distance: number,
    scanned: boolean
  ): void {
    if (!target) {
      this.targetPanelEl.classList.add('hidden');
      return;
    }
    this.targetPanelEl.classList.remove('hidden');
    this.targetTypeEl.textContent =
      target.kind === 'anomaly'
        ? 'ANOMALY SIGNAL'
        : target.kind === 'star'
          ? 'STELLAR BODY'
          : 'PLANETARY BODY';
    this.targetNameEl.textContent = target.name;
    this.targetSubtitleEl.textContent = target.subtitle;
    this.targetScanBadgeEl.textContent = scanned ? 'ANALYZED ✓' : 'UNSCANNED';
    this.targetScanBadgeEl.classList.toggle('scanned', scanned);

    const rows: Array<[string, string]> = [['DISTANCE', `${Math.round(distance)} u`]];
    if (target.planetData) {
      const p = target.planetData;
      rows.push(['GRAVITY', `${p.gravityG} G`]);
      rows.push(['TEMP', `${p.tempKelvin} K`]);
      rows.push(['BIOSPHERE', scanned ? p.biosphere : 'SCAN REQUIRED']);
      rows.push(['MOONS', String(p.moons.length)]);
    } else if (target.anomalyData) {
      rows.push(['CLASS', target.anomalyData.kindLabel]);
      rows.push([
        'SIGNAL',
        scanned ? 'DECODED IN CODEX' : 'ENCRYPTED — SCAN [F]'
      ]);
      if (target.anomalyData.kind === 'wormhole') {
        rows.push(['TRANSIT', 'FLY THROUGH APERTURE']);
      }
    } else {
      rows.push(['RADIUS', `${Math.round(target.radius)} u`]);
    }

    this.targetStatsEl.innerHTML = rows
      .map(
        ([k, v]) =>
          `<div class="tstat-row"><span class="label">${k}</span><span class="val">${v}</span></div>`
      )
      .join('');
  }

  updateProximityPanel(
    prox: { planet: PlanetData; altitude: number; atmoRatio: number } | null
  ): void {
    if (!prox) {
      this.proxPanelEl.classList.add('hidden');
      this.setAtmoTint(null, 0);
      return;
    }
    this.proxPanelEl.classList.remove('hidden');
    this.proxNameEl.textContent = prox.planet.name;
    this.proxAltEl.textContent = `${(prox.altitude * 12).toFixed(0)} km`;
    this.proxGravEl.textContent = `${prox.planet.gravityG} G`;
    this.proxTempEl.textContent = `${prox.planet.tempKelvin} K`;
    this.proxAtmoEl.textContent = prox.planet.atmosphereComp.split('·')[0].trim();

    if (prox.planet.hasAtmosphere) {
      this.setAtmoTint(prox.planet.atmosphereColor, prox.atmoRatio * 0.85);
    } else {
      this.setAtmoTint(null, 0);
    }
  }

  updateFlightTelemetry(
    speed: number,
    maxDisplaySpeed: number,
    boostEnergy: number,
    headingDeg: number,
    modeText: string,
    mouseNormX: number,
    mouseNormY: number
  ): void {
    this.speedEl.textContent = `${Math.round(speed * 18)} m/s`;
    this.barSpeedEl.style.width = `${Math.min(100, (speed / maxDisplaySpeed) * 100)}%`;
    this.boostEl.textContent = `${Math.round(boostEnergy * 100)}%`;
    this.barBoostEl.style.width = `${Math.round(boostEnergy * 100)}%`;
    this.headingEl.textContent = `${String(Math.round(headingDeg)).padStart(3, '0')}°`;
    this.flightModeEl.textContent = modeText;

    // Move subtle gimbal dot smoothly toward mouse aim
    const maxOffset = 75;
    this.cursorGimbalEl.style.transform = `translate(${mouseNormX * maxOffset}px, ${mouseNormY * maxOffset}px)`;
  }

  updateScanProgress(progress: number | null): void {
    if (progress === null || progress <= 0) {
      this.scanArcWrap.classList.add('hidden');
      return;
    }
    this.scanArcWrap.classList.remove('hidden');
    const circumference = 2 * Math.PI * 52;
    const offset = circumference * (1 - Math.min(1, progress));
    this.scanCircle.style.strokeDasharray = `${circumference}`;
    this.scanCircle.style.strokeDashoffset = `${offset}`;
    this.scanPctEl.textContent = `${Math.round(progress * 100)}%`;
  }

  updateWorldMarkers(
    targetables: TargetableObject[],
    selectedId: string | null,
    discoveries: Record<string, DiscoveryEntry>,
    camera: THREE.PerspectiveCamera,
    shipPos: THREE.Vector3
  ): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const margin = 46;
    const temp = new THREE.Vector3();

    for (const obj of targetables) {
      const el = this.markerNodes.get(obj.id);
      if (!el) continue;

      const wp = obj.getWorldPosition();
      temp.set(wp.x, wp.y, wp.z);
      const dist = shipPos.distanceTo(temp);
      const isSelected = obj.id === selectedId;

      const proj = temp.clone().project(camera);
      const inFront = proj.z < 1.0;

      let sx = (proj.x * 0.5 + 0.5) * w;
      let sy = (-proj.y * 0.5 + 0.5) * h;

      if (!inFront) {
        sx = w - sx;
        sy = h - sy;
      }

      const offscreen = !inFront || sx < margin || sx > w - margin || sy < margin || sy > h - margin;

      if (offscreen && !isSelected) {
        el.style.display = 'none';
        continue;
      }

      el.style.display = 'flex';
      if (offscreen) {
        // Clamp selected waypoint smoothly to screen edge so pilot always knows which way to turn
        const dx = sx - w / 2;
        const dy = sy - h / 2;
        const angle = Math.atan2(dy, dx);
        const rx = w / 2 - margin;
        const ry = h / 2 - margin;
        const scale = Math.min(Math.abs(rx / Math.cos(angle)), Math.abs(ry / Math.sin(angle)));
        sx = w / 2 + Math.cos(angle) * scale;
        sy = h / 2 + Math.sin(angle) * scale;
      }

      el.style.transform = `translate(${sx}px, ${sy}px)`;
      el.classList.toggle('is-selected', isSelected);
      el.classList.toggle('is-offscreen', offscreen);
      el.classList.toggle('is-scanned', Boolean(discoveries[obj.id]));

      const distEl = el.querySelector('.wm-dist');
      if (distEl) {
        distEl.textContent = dist > 999 ? `${(dist / 1000).toFixed(2)} ku` : `${Math.round(dist)} u`;
      }
    }
  }

  showDiscoveryBanner(eyebrow: string, title: string, desc: string, rewardText: string): void {
    this.discEyebrow.textContent = eyebrow;
    this.discTitle.textContent = title;
    this.discDesc.textContent = desc;
    this.discReward.textContent = rewardText;
    this.discBanner.classList.remove('hidden');
    this.discBanner.classList.remove('animate-in');
    void this.discBanner.offsetWidth;
    this.discBanner.classList.add('animate-in');

    if (this.bannerTimeout !== null) clearTimeout(this.bannerTimeout);
    this.bannerTimeout = window.setTimeout(() => {
      this.discBanner.classList.add('hidden');
    }, 6400);
  }

  updateGalaxySidebar(
    node: GalaxyStarNode,
    dist: number,
    inRange: boolean,
    isCurrent: boolean,
    visited: boolean
  ): void {
    document.getElementById('map-sel-name')!.textContent = node.name;
    const classEl = document.getElementById('map-sel-class')!;
    classEl.textContent = node.starClass;
    classEl.style.color = node.colorHex;

    const metaEl = document.getElementById('map-sel-meta')!;
    metaEl.innerHTML = `
      <div><span class="label">SECTOR</span><span class="val">${node.sectorName}</span></div>
      <div><span class="label">DISTANCE</span><span class="val">${dist.toFixed(1)} LY</span></div>
      <div><span class="label">STATUS</span><span class="val">${isCurrent ? 'CURRENT LOCATION' : visited ? 'CHARTED' : 'UNCHARTED'}</span></div>
      <div><span class="label">VEIL SIGNAL</span><span class="val ${node.hasAnomalySignal ? 'accent' : ''}">${node.hasAnomalySignal ? 'ANOMALY DETECTED ◈' : 'STANDARD'}</span></div>
    `;

    const jumpBtn = document.getElementById('btn-warp-jump') as HTMLButtonElement;
    if (isCurrent) {
      jumpBtn.disabled = true;
      jumpBtn.textContent = 'CURRENT SYSTEM';
    } else if (!inRange) {
      jumpBtn.disabled = true;
      jumpBtn.textContent = `OUT OF RANGE (${dist.toFixed(1)} LY)`;
    } else {
      jumpBtn.disabled = false;
      jumpBtn.textContent = `ENGAGE HYPERDRIVE (${dist.toFixed(1)} LY)`;
    }
  }

  renderGalaxyBookmarks(
    nodes: GalaxyStarNode[],
    visitedIds: string[],
    onPick: (node: GalaxyStarNode) => void
  ): void {
    const container = document.getElementById('map-bookmarks')!;
    container.innerHTML = '';
    const specials = nodes.filter(
      (n) =>
        visitedIds.includes(n.id) ||
        n.starClass === 'SINGULARITY' ||
        n.starClass === 'NEUTRON PULSAR'
    ).slice(0, 8);

    for (const node of specials) {
      const btn = document.createElement('button');
      btn.className = 'bookmark-item';
      btn.innerHTML = `
        <span class="bm-dot" style="background:${node.colorHex}"></span>
        <span class="bm-name">${node.name}</span>
        <span class="bm-tag">${node.starClass === 'SINGULARITY' ? 'BH' : node.starClass === 'NEUTRON PULSAR' ? 'PSR' : 'VISITED'}</span>
      `;
      btn.addEventListener('click', () => onPick(node));
      container.appendChild(btn);
    }
  }

  renderCodex(discoveries: Record<string, DiscoveryEntry>, filter?: 'all' | 'system' | 'planet' | 'anomaly'): void {
    if (filter) this.codexFilter = filter;
    const all = Object.values(discoveries).sort((a, b) => b.timestamp - a.timestamp);
    const list =
      this.codexFilter === 'all' ? all : all.filter((d) => d.category === this.codexFilter);

    document.getElementById('codex-stats-bar')!.textContent = `${all.length} DISCOVERIES LOGGED`;
    const grid = document.getElementById('codex-grid')!;

    if (list.length === 0) {
      grid.innerHTML = `
        <div class="codex-empty">
          No entries recorded in this category yet.<br/>
          Lock onto worlds or anomalies and press <kbd>F</kbd> to perform a Quantum Scan.
        </div>
      `;
      return;
    }

    grid.innerHTML = list
      .map((entry) => {
        const statsHtml = Object.entries(entry.stats)
          .map(([k, v]) => `<span><strong>${k}:</strong> ${v}</span>`)
          .join('');
        const txHtml = entry.transmission
          ? `<div class="codex-tx">${entry.transmission}</div>`
          : '';
        return `
          <article class="codex-card" style="border-top-color:${entry.accentColor}">
            <div class="codex-card-top">
              <span class="codex-cat" style="color:${entry.accentColor}">${entry.category.toUpperCase()}</span>
              <span class="codex-sys">${entry.systemName}</span>
            </div>
            <h3>${entry.name}</h3>
            <div class="codex-sub">${entry.subtitle}</div>
            ${txHtml}
            <p class="codex-lore">${entry.lore}</p>
            <div class="codex-stats">${statsHtml}</div>
          </article>
        `;
      })
      .join('');
  }

  renderUpgrades(
    upgrades: ShipUpgrades,
    aetherData: number,
    onBuy: (key: keyof ShipUpgrades, cost: number) => void
  ): void {
    document.getElementById('upg-aether-balance')!.textContent = `${aetherData.toLocaleString()} AD`;
    const grid = document.getElementById('upgrades-grid')!;
    grid.innerHTML = '';

    for (const spec of UPGRADE_SPECS) {
      const level = upgrades[spec.key];
      const maxLevel = 5;
      const cost = Math.round(spec.baseCost * Math.pow(1.65, level - 1));
      const canBuy = level < maxLevel && aetherData >= cost;

      const card = document.createElement('div');
      card.className = 'upgrade-card';
      const pips = Array.from({ length: maxLevel }, (_, i) =>
        `<span class="pip ${i < level ? 'filled' : ''}"></span>`
      ).join('');

      card.innerHTML = `
        <div class="upg-head">
          <h3>${spec.name}</h3>
          <span class="upg-lvl">MK ${level}</span>
        </div>
        <p class="upg-desc">${spec.desc}</p>
        <div class="upg-effect">${spec.effectText(level)}</div>
        <div class="upg-pips">${pips}</div>
        <button class="action-pill ${canBuy ? 'primary' : ''}" ${!canBuy ? 'disabled' : ''}>
          ${level >= maxLevel ? 'MAX LEVEL' : `UPGRADE — ${cost} AD`}
        </button>
      `;

      const btn = card.querySelector('button')!;
      if (canBuy) {
        btn.addEventListener('click', () => onBuy(spec.key, cost));
      }
      grid.appendChild(card);
    }
  }
}

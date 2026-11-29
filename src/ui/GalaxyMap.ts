import { GalaxyStarNode } from '../engine/types';
import { distanceBetweenNodes } from '../engine/universe';

interface ProjectedStar {
  node: GalaxyStarNode;
  sx: number;
  sy: number;
  depth: number;
  size: number;
}

export class GalaxyMap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private nodes: GalaxyStarNode[] = [];
  private currentNodeId = '';
  private selectedNode: GalaxyStarNode | null = null;
  private hoveredNode: GalaxyStarNode | null = null;
  private visitedSet = new Set<string>();
  private warpRange = 35;

  private rotY = 0.35;
  private rotX = 0.62;
  private zoom = 2.45;
  private panX = 0;
  private panY = 0;

  private isDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private dragMoved = false;

  private projected: ProjectedStar[] = [];
  private rafId: number | null = null;
  private active = false;
  private onSelectCallback: (node: GalaxyStarNode, dist: number, inRange: boolean) => void;

  constructor(
    canvas: HTMLCanvasElement,
    onSelect: (node: GalaxyStarNode, dist: number, inRange: boolean) => void
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.onSelectCallback = onSelect;
    this.bindEvents();
  }

  private bindEvents(): void {
    this.canvas.addEventListener('mousedown', (e) => {
      this.isDragging = true;
      this.dragMoved = false;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.active) return;
      const rect = this.canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      if (this.isDragging) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        if (Math.abs(dx) + Math.abs(dy) > 3) this.dragMoved = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;

        if (e.shiftKey || e.button === 2) {
          this.panX += dx;
          this.panY += dy;
        } else {
          this.rotY += dx * 0.008;
          this.rotX = Math.max(-1.35, Math.min(1.35, this.rotX + dy * 0.008));
        }
      } else {
        this.hoveredNode = this.hitTest(mx, my);
        this.canvas.style.cursor = this.hoveredNode ? 'pointer' : 'grab';
      }
    });

    window.addEventListener('mouseup', () => {
      this.isDragging = false;
    });

    this.canvas.addEventListener('click', (e) => {
      if (this.dragMoved) return;
      const rect = this.canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const hit = this.hitTest(mx, my);
      if (hit) {
        this.selectNode(hit);
      }
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return;
        e.preventDefault();
        const factor = e.deltaY > 0 ? 0.9 : 1.12;
        this.zoom = Math.max(0.85, Math.min(8.5, this.zoom * factor));
      },
      { passive: false }
    );
  }

  setData(
    nodes: GalaxyStarNode[],
    currentNodeId: string,
    visitedIds: string[],
    warpRange: number
  ): void {
    this.nodes = nodes;
    this.currentNodeId = currentNodeId;
    this.visitedSet = new Set(visitedIds);
    this.warpRange = warpRange;
    const current = this.nodes.find((n) => n.id === currentNodeId) ?? this.nodes[0];
    if (!this.selectedNode || !this.nodes.some((n) => n.id === this.selectedNode?.id)) {
      this.selectedNode = current;
    }
  }

  selectNode(node: GalaxyStarNode): void {
    this.selectedNode = node;
    const current = this.nodes.find((n) => n.id === this.currentNodeId);
    const dist = current ? distanceBetweenNodes(current, node) : 0;
    const inRange = node.id !== this.currentNodeId && dist <= this.warpRange + 0.01;
    this.onSelectCallback(node, dist, inRange);
  }

  getSelectedNode(): GalaxyStarNode | null {
    return this.selectedNode;
  }

  focusRandomAnomaly(): GalaxyStarNode | null {
    const current = this.nodes.find((n) => n.id === this.currentNodeId);
    if (!current) return null;
    const candidates = this.nodes
      .filter((n) => n.id !== this.currentNodeId && n.hasAnomalySignal)
      .map((n) => ({ node: n, dist: distanceBetweenNodes(current, n) }))
      .sort((a, b) => a.dist - b.dist);

    const inRangeUnvisited = candidates.find(
      (c) => c.dist <= this.warpRange && !this.visitedSet.has(c.node.id)
    );
    const pick = inRangeUnvisited ?? candidates.find((c) => !this.visitedSet.has(c.node.id)) ?? candidates[0];
    if (pick) {
      this.selectNode(pick.node);
      return pick.node;
    }
    return null;
  }

  open(): void {
    this.active = true;
    this.resize();
    if (this.selectedNode) {
      this.selectNode(this.selectedNode);
    }
    const loop = (t: number) => {
      if (!this.active) return;
      this.render(t * 0.001);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  close(): void {
    this.active = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = Math.min(window.devicePixelRatio, 2);
    const w = parent.clientWidth || 800;
    const h = parent.clientHeight || 520;
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private projectPoint(
    x: number,
    y: number,
    z: number,
    cx: number,
    cy: number
  ): { sx: number; sy: number; depth: number; scale: number } {
    const cosY = Math.cos(this.rotY);
    const sinY = Math.sin(this.rotY);
    const cosX = Math.cos(this.rotX);
    const sinX = Math.sin(this.rotX);

    const x1 = x * cosY - z * sinY;
    const z1 = x * sinY + z * cosY;
    const y2 = y * cosX - z1 * sinX;
    const z2 = y * sinX + z1 * cosX;

    const fov = 560;
    const dist = fov + z2 + 240;
    const scale = (fov / Math.max(80, dist)) * this.zoom;
    return {
      sx: cx + this.panX + x1 * scale,
      sy: cy + this.panY + y2 * scale,
      depth: z2,
      scale
    };
  }

  private hitTest(mx: number, my: number): GalaxyStarNode | null {
    let best: GalaxyStarNode | null = null;
    let bestDist = 18;
    for (const p of this.projected) {
      const d = Math.hypot(p.sx - mx, p.sy - my);
      if (d < bestDist) {
        bestDist = d;
        best = p.node;
      }
    }
    return best;
  }

  private render(time: number): void {
    const ctx = this.ctx;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w === 0 || h === 0) return;

    const cx = w * 0.5;
    const cy = h * 0.5;

    ctx.clearRect(0, 0, w, h);

    // Deep galactic backdrop gradient
    const bgGrad = ctx.createRadialGradient(cx + this.panX, cy + this.panY, 10, cx + this.panX, cy + this.panY, Math.max(w, h) * 0.65);
    bgGrad.addColorStop(0, 'rgba(38, 62, 118, 0.34)');
    bgGrad.addColorStop(0.42, 'rgba(30, 18, 68, 0.24)');
    bgGrad.addColorStop(1, 'rgba(4, 7, 15, 0.96)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Draw subtle galactic polar grid rings on Y=0 plane
    ctx.strokeStyle = 'rgba(100, 210, 255, 0.08)';
    ctx.lineWidth = 1;
    for (const r of [35, 75, 115, 155]) {
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const pt = this.projectPoint(Math.cos(a) * r, 0, Math.sin(a) * r, cx, cy);
        if (i === 0) ctx.moveTo(pt.sx, pt.sy);
        else ctx.lineTo(pt.sx, pt.sy);
      }
      ctx.stroke();
    }

    const currentNode = this.nodes.find((n) => n.id === this.currentNodeId);

    // Draw Hyperdrive Range ring around current star
    if (currentNode) {
      ctx.strokeStyle = 'rgba(56, 232, 255, 0.32)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const pt = this.projectPoint(
          currentNode.x + Math.cos(a) * this.warpRange,
          currentNode.y,
          currentNode.z + Math.sin(a) * this.warpRange,
          cx,
          cy
        );
        if (i === 0) ctx.moveTo(pt.sx, pt.sy);
        else ctx.lineTo(pt.sx, pt.sy);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Project all star nodes
    this.projected = this.nodes.map((node) => {
      const p = this.projectPoint(node.x, node.y, node.z, cx, cy);
      return {
        node,
        sx: p.sx,
        sy: p.sy,
        depth: p.depth,
        size: Math.max(2.1, Math.min(7.5, p.scale * 1.45 * node.luminosity))
      };
    });

    // Sort back-to-front
    this.projected.sort((a, b) => b.depth - a.depth);

    // Draw warp jump trajectory line between current and selected star
    if (currentNode && this.selectedNode && this.selectedNode.id !== currentNode.id) {
      const pA = this.projectPoint(currentNode.x, currentNode.y, currentNode.z, cx, cy);
      const pB = this.projectPoint(
        this.selectedNode.x,
        this.selectedNode.y,
        this.selectedNode.z,
        cx,
        cy
      );
      const dist = distanceBetweenNodes(currentNode, this.selectedNode);
      const inRange = dist <= this.warpRange + 0.01;

      ctx.save();
      ctx.strokeStyle = inRange ? 'rgba(72, 235, 255, 0.85)' : 'rgba(255, 110, 110, 0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -time * 24;
      ctx.beginPath();
      ctx.moveTo(pA.sx, pA.sy);
      ctx.lineTo(pB.sx, pB.sy);
      ctx.stroke();
      ctx.restore();
    }

    // Draw each star
    for (const p of this.projected) {
      const { node, sx, sy, size } = p;
      const isCurrent = node.id === this.currentNodeId;
      const isSelected = this.selectedNode?.id === node.id;
      const isHovered = this.hoveredNode?.id === node.id;
      const isVisited = this.visitedSet.has(node.id);
      const isBH = node.starClass === 'SINGULARITY';
      const isPulsar = node.starClass === 'NEUTRON PULSAR';

      // Soft star bloom glow
      const glowR = size * (isCurrent || isSelected ? 4.4 : 2.8);
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, glowR);
      g.addColorStop(0, node.colorHex);
      g.addColorStop(0.35, `${node.colorHex}55`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, glowR, 0, Math.PI * 2);
      ctx.fill();

      // Core dot (black holes have dark center + glowing orange ring!)
      if (isBH) {
        ctx.fillStyle = '#05050a';
        ctx.beginPath();
        ctx.arc(sx, sy, size * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ff8c38';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(sx, sy, size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pulsar cross flash
      if (isPulsar) {
        ctx.strokeStyle = 'rgba(110, 238, 255, 0.75)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx - size * 2.1, sy);
        ctx.lineTo(sx + size * 2.1, sy);
        ctx.moveTo(sx, sy - size * 2.1);
        ctx.lineTo(sx, sy + size * 2.1);
        ctx.stroke();
      }

      // Anomaly pulse ring
      if (node.hasAnomalySignal) {
        const pulse = (time * 0.8 + (node.seed % 10)) % 1;
        ctx.strokeStyle = `rgba(199, 125, 255, ${(1 - pulse) * 0.55})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, size + pulse * 13, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Visited checkmark ring
      if (isVisited && !isCurrent) {
        ctx.strokeStyle = 'rgba(100, 240, 185, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(sx, sy, size + 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Current location double beacon
      if (isCurrent) {
        ctx.strokeStyle = '#38f2ff';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(sx, sy, size + 6 + Math.sin(time * 3) * 1.4, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Selected bracket
      if (isSelected) {
        const r = size + 9;
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Labels for current, selected, hovered, or special nearby stars
      if (isCurrent || isSelected || isHovered) {
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.fillStyle = isCurrent ? '#38f2ff' : isSelected ? '#ffd166' : '#e2f1ff';
        ctx.fillText(node.name, sx + size + 10, sy + 3);
      }
    }
  }
}

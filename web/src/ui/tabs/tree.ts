import { ActiveSkills, PassiveNode, PassiveNodeKind, PassiveStat, PassiveStatCount, PassiveStats } from "../../core/passiveTree";
import type { App, Tab } from "../app";
import { button, clear, el, fmt, setText } from "../dom";

const SVG = "http://www.w3.org/2000/svg";
const Unit = 64;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

function radius(kind: PassiveNodeKind): number {
  switch (kind) {
    case PassiveNodeKind.Start: return 17;
    case PassiveNodeKind.Notable: return 14;
    case PassiveNodeKind.Skill: return 13;
    case PassiveNodeKind.Keystone: return 20;
    default: return 9;
  }
}

function kindName(kind: PassiveNodeKind): string {
  return ["Starting point", "Passive", "Notable passive", "Active skill", "Keystone"][kind];
}

/**
 * Path of Exile-style passive tree. Drag to pan, scroll to zoom, hover to inspect (with the path to the node
 * highlighted), click to allocate (the whole path if needed), right-click to refund.
 */
export class TreeTab implements Tab {
  readonly id = "tree";
  readonly label = "Skill tree";
  readonly root = el("section", "tree-tab");
  private readonly svgRoot = svg("svg", { class: "tree-svg" });
  private readonly linkLayer = svg("g");
  private readonly nodeLayer = svg("g");
  private readonly nodes = new Map<string, SVGElement>();
  private readonly links: { a: string; b: string; line: SVGLineElement }[] = [];
  private readonly pointsLabel = el("div", "points-label");
  private readonly nodeTitle = el("div", "panel-title");
  private readonly nodeBody = el("div", "quest-text");
  private readonly allocateBtn: HTMLButtonElement;
  private readonly refundBtn: HTMLButtonElement;
  private readonly resetBtn: HTMLButtonElement;
  private readonly totals = el("div", "quest-text");
  private readonly prestigeInfo = el("div", "quest-text");
  private readonly prestigeBtn: HTMLButtonElement;
  private hovered: string | null = null;
  private selected: string | null = null;
  private preview = new Set<string>();
  private view = { x: -560, y: -560, w: 1120, h: 1120 };
  private confirmReset = false;
  private confirmPrestige = false;

  constructor(private readonly app: App) {
    const g = app.game;
    const def = g.content.tree;
    this.svgRoot.append(this.linkLayer, this.nodeLayer);
    for (const n of def.all) {
      for (const l of n.links) {
        if (n.id > l) continue;
        const o = def.get(l)!;
        const line = svg("line", { x1: n.x * Unit, y1: n.y * Unit, x2: o.x * Unit, y2: o.y * Unit, class: "tree-link" });
        this.links.push({ a: n.id, b: l, line });
        this.linkLayer.appendChild(line);
      }
    }
    for (const n of def.all) this.nodeLayer.appendChild(this.makeNode(n));

    this.allocateBtn = button("Allocate", () => this.selected && g.allocatePassive(this.selected), "btn-primary");
    this.refundBtn = button("Refund", () => this.selected && g.refundPassive(this.selected));
    this.resetBtn = button("Reset tree", () => this.onReset(), "btn-small btn-danger");
    this.prestigeBtn = button("Prestige", () => this.onPrestige(), "btn-primary");

    const viewport = el("div", "tree-viewport", this.svgRoot);
    this.wirePanZoom(viewport);
    this.root.append(
      el("div", "panel tree-main",
        el("div", "panel-head", el("div", "panel-title", "Skill tree"), this.pointsLabel, el("span", "grow"),
          button("-", () => this.zoom(1.2), "btn-small btn-square"), button("+", () => this.zoom(1 / 1.2), "btn-small btn-square"),
          button("Centre", () => this.centre(), "btn-small"), this.resetBtn),
        viewport),
      el("div", "panel tree-side",
        this.nodeTitle, this.nodeBody, el("div", "button-row", this.allocateBtn, this.refundBtn),
        el("div", "section-title", "Your passives"), this.totals,
        el("div", "section-title", "Prestige"), this.prestigeInfo, el("div", "button-row", this.prestigeBtn)));
    this.applyView();
  }

  badge(): string {
    const p = this.app.game.tree.points;
    return p > 0 ? ` (${p})` : "";
  }

  private makeNode(n: PassiveNode): SVGElement {
    const r = radius(n.kind);
    const x = n.x * Unit, y = n.y * Unit;
    const shape: SVGElement = n.kind === PassiveNodeKind.Skill
      ? svg("rect", { x: x - r, y: y - r, width: 2 * r, height: 2 * r, rx: 4, transform: `rotate(45 ${x} ${y})` })
      : svg("circle", { cx: x, cy: y, r });
    shape.setAttribute("class", `tree-node kind-${PassiveNodeKind[n.kind].toLowerCase()} branch-${n.branch || "start"}`);
    shape.addEventListener("pointerenter", () => this.setHovered(n.id));
    shape.addEventListener("pointerleave", () => {
      if (this.hovered === n.id) this.setHovered(null);
    });
    shape.addEventListener("click", e => {
      if (this.dragMoved) return;
      e.stopPropagation();
      this.selected = n.id;
      if (!this.app.game.tree.isAllocated(n.id)) this.app.game.allocatePassive(n.id);
      this.app.markDirty();
    });
    shape.addEventListener("contextmenu", e => {
      e.preventDefault();
      this.selected = n.id;
      if (this.app.game.tree.isAllocated(n.id)) this.app.game.refundPassive(n.id);
      this.app.markDirty();
    });
    this.nodes.set(n.id, shape);
    return shape;
  }

  private setHovered(id: string | null): void {
    this.hovered = id;
    this.preview = new Set(id && !this.app.game.tree.isAllocated(id) ? this.app.game.tree.pathTo(id) : []);
    this.paint();
    this.showNode(id ?? this.selected);
  }

  // ------------------------------------------------------------------ pan and zoom

  private dragStart: { x: number; y: number; vx: number; vy: number } | null = null;
  private dragMoved = false;

  private wirePanZoom(viewport: HTMLElement): void {
    viewport.addEventListener("pointerdown", e => {
      if (e.button !== 0 && e.button !== 1) return;
      this.dragStart = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y };
      this.dragMoved = false;
    });
    viewport.addEventListener("pointermove", e => {
      if (!this.dragStart) return;
      const dx = e.clientX - this.dragStart.x, dy = e.clientY - this.dragStart.y;
      if (!this.dragMoved && dx * dx + dy * dy < 25) return;
      if (!this.dragMoved) viewport.setPointerCapture(e.pointerId);
      this.dragMoved = true;
      const scale = this.view.w / Math.max(1, viewport.clientWidth);
      this.view.x = this.dragStart.vx - dx * scale;
      this.view.y = this.dragStart.vy - dy * scale;
      this.applyView();
    });
    const end = (e: PointerEvent) => {
      if (viewport.hasPointerCapture(e.pointerId)) viewport.releasePointerCapture(e.pointerId);
      this.dragStart = null;
      setTimeout(() => (this.dragMoved = false), 0);
    };
    viewport.addEventListener("pointerup", end);
    viewport.addEventListener("pointercancel", end);
    viewport.addEventListener("wheel", e => {
      e.preventDefault();
      const rect = viewport.getBoundingClientRect();
      this.zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12, (e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
    }, { passive: false });
    viewport.addEventListener("contextmenu", e => e.preventDefault());
  }

  private zoom(factor: number, fx = 0.5, fy = 0.5): void {
    const w = Math.max(300, Math.min(2000, this.view.w * factor));
    const h = (w / this.view.w) * this.view.h;
    this.view.x += (this.view.w - w) * fx;
    this.view.y += (this.view.h - h) * fy;
    this.view.w = w;
    this.view.h = h;
    this.applyView();
  }

  private centre(): void {
    this.view = { x: -560, y: -560, w: 1120, h: 1120 };
    this.applyView();
  }

  private applyView(): void {
    this.svgRoot.setAttribute("viewBox", `${this.view.x} ${this.view.y} ${this.view.w} ${this.view.h}`);
  }

  // ------------------------------------------------------------------ drawing and details

  private paint(): void {
    const tree = this.app.game.tree;
    for (const [id, shape] of this.nodes) {
      const allocated = tree.isAllocated(id);
      shape.classList.toggle("allocated", allocated);
      shape.classList.toggle("reachable", !allocated && tree.isReachable(id));
      shape.classList.toggle("path", this.preview.has(id));
      shape.classList.toggle("hovered", id === this.hovered);
    }
    for (const l of this.links) {
      const a = tree.isAllocated(l.a), b = tree.isAllocated(l.b);
      const pa = a || this.preview.has(l.a), pb = b || this.preview.has(l.b);
      const cls = a && b ? "tree-link on" : this.preview.size > 0 && pa && pb ? "tree-link path" : a || b ? "tree-link near" : "tree-link";
      if (l.line.getAttribute("class") !== cls) l.line.setAttribute("class", cls);
    }
  }

  refresh(): void {
    const g = this.app.game;
    const tree = g.tree;
    setText(this.pointsLabel, `${tree.points} skill point${tree.points === 1 ? "" : "s"} unspent · ${tree.allocatedCount} nodes allocated`);
    if (!this.confirmReset) setText(this.resetBtn, "Reset tree");
    this.resetBtn.disabled = tree.allocatedCount === 0;
    this.preview = new Set(this.hovered && !tree.isAllocated(this.hovered) ? tree.pathTo(this.hovered) : []);
    this.paint();
    this.showNode(this.hovered ?? this.selected);

    clear(this.totals);
    const lines: string[] = [];
    for (let i = 0; i < PassiveStatCount; i++) {
      const v = tree.value(i as PassiveStat);
      if (Math.abs(v) < 1e-9) continue;
      lines.push((PassiveStats.isKeystone(i) ? "Keystone: " : "") + PassiveStats.describe(i, v));
    }
    const skills = g.unlockedActiveSkills.map(s => s.name);
    if (skills.length) lines.push("Active skills: " + skills.join(", "));
    if (!lines.length) lines.push("Nothing yet. Start from the centre.");
    for (const l of lines) this.totals.appendChild(el("div", null, l));

    setText(this.prestigeInfo, `Prestige level ${g.prestigeLevel}. Next prestige needs a total skill level of ${g.prestigeRequirement} (you have ${g.skills.totalLevel}).\n`
      + "Prestiging resets your skills, passive tree, items, bank, gold, storage containers and workers. Your character (name, abilities and character level) "
      + `and your quests are kept. Each prestige permanently adds +10% skill XP, +5% sell prices and ${3} starting skill points.`);
    this.prestigeBtn.disabled = !g.canPrestige;
    if (!this.confirmPrestige) setText(this.prestigeBtn, `Prestige (to level ${g.prestigeLevel + 1})`);
  }

  private showNode(id: string | null): void {
    const g = this.app.game;
    const tree = g.tree;
    const node = g.content.tree.get(id);
    if (!node) {
      setText(this.nodeTitle, "Passive tree");
      setText(this.nodeBody, "Every skill level-up gives 1 skill point. Spend them on nodes connected to your tree, starting from the centre.\n\n"
        + `Hover a node to see it. Click to allocate it: if it isn't connected yet, the cheapest path to it is taken too. Right-click to refund (costs ${g.refundCost} gold).\n\n`
        + "Small nodes cost 1, notables 3, active skills 4, keystones 6. Drag to pan, scroll to zoom.");
      this.allocateBtn.classList.add("hidden");
      this.refundBtn.classList.add("hidden");
      return;
    }
    const allocated = tree.isAllocated(node.id);
    setText(this.nodeTitle, node.name);
    const parts = [kindName(node.kind) + (node.kind !== PassiveNodeKind.Start ? `  ·  ${node.cost} point${node.cost > 1 ? "s" : ""}` : ""), ""];
    for (const m of node.mods) parts.push(PassiveStats.describe(m.stat, m.value));
    if (node.activeSkillId) {
      const s = ActiveSkills.get(node.activeSkillId)!;
      parts.push(`Unlocks the active skill ${s.name}: ${s.description} Cooldown ${s.cooldown}s.`);
    }
    if (node.kind === PassiveNodeKind.Start) parts.push("Where every path begins.");
    parts.push("");
    let path: string[] = [];
    if (allocated) parts.push(node.kind === PassiveNodeKind.Start ? "Always allocated." : "Allocated.");
    else {
      path = tree.pathTo(node.id);
      const cost = tree.pathCost(path);
      if (path.length === 0) parts.push("Can't be reached.");
      else if (path.length === 1) parts.push(`Connected. Costs ${cost}.`);
      else parts.push(`Not connected: allocating takes ${path.length} nodes for ${cost} points.`);
      if (cost > tree.points) parts.push(`You have ${tree.points}.`);
    }
    setText(this.nodeBody, parts.join("\n"));
    this.allocateBtn.classList.toggle("hidden", allocated);
    this.allocateBtn.disabled = path.length === 0 || tree.pathCost(path) > tree.points;
    this.refundBtn.classList.toggle("hidden", !allocated || node.kind === PassiveNodeKind.Start);
    setText(this.refundBtn, `Refund (${fmt(g.refundCost)} gold)`);
    this.refundBtn.disabled = !tree.canRefund(node.id) || g.gold < g.refundCost;
    if (id === this.hovered && this.selected !== id) this.selected = id;
  }

  private onReset(): void {
    const g = this.app.game;
    if (!this.confirmReset) {
      this.confirmReset = true;
      setText(this.resetBtn, `Click again: ${fmt(g.resetTreeCost)} gold`);
      setTimeout(() => {
        this.confirmReset = false;
        this.app.markDirty();
      }, 4000);
      return;
    }
    this.confirmReset = false;
    g.resetTree();
  }

  private onPrestige(): void {
    if (!this.confirmPrestige) {
      this.confirmPrestige = true;
      setText(this.prestigeBtn, "Click again to prestige");
      setTimeout(() => {
        this.confirmPrestige = false;
        this.app.markDirty();
      }, 4000);
      return;
    }
    this.confirmPrestige = false;
    this.app.game.prestige();
  }
}

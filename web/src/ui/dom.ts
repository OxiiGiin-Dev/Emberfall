// Tiny DOM helpers: element builders, a rich tooltip, a context menu and drag-and-drop wiring.

type Child = Node | string | number | null | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const c of children) append(e, c);
  return e;
}

export function append(parent: Node, child: Child): void {
  if (child === null || child === undefined || child === false) return;
  parent.appendChild(typeof child === "string" || typeof child === "number" ? document.createTextNode(String(child)) : child);
}

export function button(label: string, onClick: (e: MouseEvent) => void, cls = ""): HTMLButtonElement {
  const b = el("button", "btn " + cls, label);
  b.type = "button";
  b.addEventListener("click", e => {
    e.stopPropagation();
    onClick(e);
  });
  return b;
}

/** Sets text only when it changed (avoids layout churn in per-frame updates). */
export function setText(e: HTMLElement, text: string): void {
  if (e.textContent !== text) e.textContent = text;
}

export function clear(e: HTMLElement): void {
  while (e.firstChild) e.removeChild(e.firstChild);
}

export function toggle(e: Element, cls: string, on: boolean): void {
  e.classList.toggle(cls, on);
}

/** A horizontal progress bar with a label. */
export class Bar {
  readonly root: HTMLDivElement;
  private readonly fill: HTMLDivElement;
  private readonly label: HTMLSpanElement;
  private last = -1;

  constructor(cls = "") {
    this.fill = el("div", "bar-fill");
    this.label = el("span", "bar-label");
    this.root = el("div", "bar " + cls, this.fill, this.label);
  }

  set(value: number, text = ""): void {
    const v = Math.max(0, Math.min(1, value));
    if (Math.abs(v - this.last) > 0.001) {
      this.fill.style.width = (v * 100).toFixed(2) + "%";
      this.last = v;
    }
    setText(this.label, text);
  }
}

// ---------------------------------------------------------------------------- tooltip

let tooltipEl: HTMLDivElement | null = null;
let tooltipSource: (() => string | HTMLElement | null) | null = null;

function ensureTooltip(): HTMLDivElement {
  if (!tooltipEl) {
    tooltipEl = el("div", "tooltip hidden");
    document.body.appendChild(tooltipEl);
  }
  return tooltipEl;
}

/** Shows a floating tooltip near the pointer while hovering target. content is evaluated on show. */
export function tooltip(target: HTMLElement, content: () => string | HTMLElement | null): void {
  target.addEventListener("pointerenter", e => {
    if (e.pointerType === "touch") return;
    tooltipSource = content;
    showTooltip(e.clientX, e.clientY);
  });
  target.addEventListener("pointermove", e => {
    if (tooltipSource === content) positionTooltip(e.clientX, e.clientY);
  });
  target.addEventListener("pointerleave", () => {
    if (tooltipSource === content) hideTooltip();
  });
}

function showTooltip(x: number, y: number): void {
  const t = ensureTooltip();
  const c = tooltipSource ? tooltipSource() : null;
  if (!c) {
    hideTooltip();
    return;
  }
  clear(t);
  if (typeof c === "string") t.textContent = c;
  else t.appendChild(c);
  t.classList.remove("hidden");
  positionTooltip(x, y);
}

function positionTooltip(x: number, y: number): void {
  const t = ensureTooltip();
  const pad = 14;
  const w = t.offsetWidth, h = t.offsetHeight;
  let left = x + pad, top = y + pad;
  if (left + w > window.innerWidth - 4) left = x - w - pad;
  if (top + h > window.innerHeight - 4) top = y - h - pad;
  t.style.left = Math.max(4, left) + "px";
  t.style.top = Math.max(4, top) + "px";
}

export function hideTooltip(): void {
  tooltipSource = null;
  tooltipEl?.classList.add("hidden");
}

// ---------------------------------------------------------------------------- context menu

export interface MenuItem {
  label: string;
  action: () => void;
  disabled?: boolean;
}

let menuEl: HTMLDivElement | null = null;

export function openMenu(x: number, y: number, title: string, items: MenuItem[]): void {
  closeMenu();
  hideTooltip();
  const m = el("div", "context-menu", el("div", "context-title", title));
  for (const item of items) {
    const b = el("button", "context-item" + (item.disabled ? " disabled" : ""), item.label);
    b.type = "button";
    b.disabled = !!item.disabled;
    b.addEventListener("click", e => {
      e.stopPropagation();
      closeMenu();
      item.action();
    });
    m.appendChild(b);
  }
  document.body.appendChild(m);
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 4)) + "px";
  m.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 4)) + "px";
  menuEl = m;
}

export function closeMenu(): void {
  menuEl?.remove();
  menuEl = null;
}

document.addEventListener("pointerdown", e => {
  if (menuEl && !menuEl.contains(e.target as Node)) closeMenu();
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape") closeMenu();
});

// ---------------------------------------------------------------------------- drag and drop

/** What's being dragged: where it came from and its index or slot. */
export interface DragPayload {
  area: "backpack" | "bank" | "equipment" | "toolbelt";
  index: number;
}

let dragging: DragPayload | null = null;

export function makeDraggable(e: HTMLElement, payload: () => DragPayload | null): void {
  e.draggable = true;
  e.addEventListener("dragstart", ev => {
    const p = payload();
    if (!p) {
      ev.preventDefault();
      return;
    }
    dragging = p;
    hideTooltip();
    ev.dataTransfer?.setData("text/plain", JSON.stringify(p));
    if (ev.dataTransfer) ev.dataTransfer.effectAllowed = "move";
    e.classList.add("dragging");
  });
  e.addEventListener("dragend", () => {
    dragging = null;
    e.classList.remove("dragging");
  });
}

export function makeDropTarget(e: HTMLElement, onDrop: (from: DragPayload) => void, accepts: (from: DragPayload) => boolean = () => true): void {
  e.addEventListener("dragover", ev => {
    if (dragging && accepts(dragging)) {
      ev.preventDefault();
      e.classList.add("drop-hover");
    }
  });
  e.addEventListener("dragleave", () => e.classList.remove("drop-hover"));
  e.addEventListener("drop", ev => {
    ev.preventDefault();
    e.classList.remove("drop-hover");
    const from = dragging;
    dragging = null;
    if (from && accepts(from)) onDrop(from);
  });
}

// ---------------------------------------------------------------------------- formatting

export const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

export function pct(v: number, digits = 0): string {
  return (v * 100).toFixed(digits) + "%";
}

export function signed(v: number): string {
  return (v >= 0 ? "+" : "") + v;
}

/** Short number for slot badges: 1.2K, 15M. */
export function shortCount(n: number): string {
  if (n < 10000) return String(n);
  if (n < 10_000_000) return Math.floor(n / 1000) + "K";
  return Math.floor(n / 1_000_000) + "M";
}

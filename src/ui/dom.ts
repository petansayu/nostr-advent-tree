/**
 * 要素を作る。子に文字列を渡すと textContent として入る（HTMLとしては解釈しない）。
 * ユーザーが書いた文字は必ずこの経路で表示すること。innerHTML は使わない。
 */
type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | EventListener | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

export function clear(el: Element) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

const stack: HTMLElement[] = [];
const closers = new Map<HTMLElement, () => void>();

/** 画面の上に重ねる層。閉じる関数を返す */
export function overlay(content: HTMLElement, opts: { onClose?: () => void; closable?: boolean; className?: string } = {}) {
  const closable = opts.closable ?? true;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    root.remove();
    stack.splice(stack.indexOf(root), 1);
    closers.delete(root);
    document.removeEventListener('keydown', onKey);
    opts.onClose?.();
  };
  // Esc は一番上の層だけを閉じる
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && closable && stack[stack.length - 1] === root) {
      e.stopImmediatePropagation();
      close();
    }
  };
  const panel = h('div', { class: `panel ${opts.className ?? ''}` }, content);
  const root = h('div', { class: 'overlay' }, panel);
  if (closable) {
    root.addEventListener('click', (e) => {
      if (e.target === root) close();
    });
    panel.prepend(h('button', { class: 'close', 'aria-label': '閉じる', onclick: close }, '×'));
  }
  document.addEventListener('keydown', onKey);
  document.body.append(root);
  stack.push(root);
  closers.set(root, close);
  return { close, panel };
}

/** 重ねた層をすべて閉じる（ミュートしたあと、古い表示を残さないため） */
export function closeAllOverlays() {
  for (const el of [...stack].reverse()) closers.get(el)?.();
}

export function shortNpub(npub: string): string {
  return `${npub.slice(0, 9)}...${npub.slice(-4)}`;
}

export function toast(text: string, ms = 3500) {
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}

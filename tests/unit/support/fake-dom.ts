export class FakeElement {
  readonly children: FakeElement[] = [];
  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, Array<(event: object) => void>>();
  readonly style = { cssText: '' };
  parent: FakeElement | null = null;
  hidden = false;
  value = '';
  type = '';
  readOnly = false;
  selected = false;
  selection: [number, number] | null = null;
  #text = '';

  constructor(readonly tagName: string) {}

  get textContent(): string {
    return this.children.length > 0 ? this.children.map((child) => child.textContent).join('') : this.#text;
  }

  set textContent(value: string | null) {
    for (const child of this.children) child.parent = null;
    this.children.length = 0;
    this.#text = value ?? '';
  }

  append(...nodes: FakeElement[]): void {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }

  remove(): void {
    if (!this.parent) return;
    const index = this.parent.children.indexOf(this);
    if (index >= 0) this.parent.children.splice(index, 1);
    this.parent = null;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  addEventListener(type: string, listener: (event: object) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, listener: (event: object) => void): void {
    const list = this.listeners.get(type) ?? [];
    const index = list.indexOf(listener);
    if (index >= 0) list.splice(index, 1);
  }

  dispatch(type: string, event: object = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }

  click(): void {
    this.dispatch('click');
  }

  select(): void {
    this.selected = true;
  }

  setSelectionRange(start: number, end: number): void {
    this.selection = [start, end];
  }

  find(predicate: (node: FakeElement) => boolean): FakeElement | null {
    if (predicate(this)) return this;
    for (const child of this.children) {
      const found = child.find(predicate);
      if (found) return found;
    }
    return null;
  }

  findAll(predicate: (node: FakeElement) => boolean): FakeElement[] {
    const own = predicate(this) ? [this] : [];
    return [...own, ...this.children.flatMap((child) => child.findAll(predicate))];
  }
}

export class FakePageDocument {
  readonly body = new FakeElement('body');
  readonly commands: Array<{ command: string; selectedValue: string | null }> = [];
  copyWorks = true;

  createElement(tag: string): FakeElement {
    return new FakeElement(tag);
  }

  execCommand(command: string): boolean {
    const area = this.body.find((node) => node.tagName === 'textarea' && node.selected);
    this.commands.push({ command, selectedValue: area ? area.value : null });
    return this.copyWorks;
  }

  asDocument(): Document {
    return this as unknown as Document;
  }
}

export function byText(root: FakeElement, text: string): FakeElement {
  const found = root.find((node) => node.tagName === 'button' && node.textContent === text);
  if (!found) throw new Error(`No hay botón con el texto «${text}»`);
  return found;
}

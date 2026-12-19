export function requiredChild(parent: ParentNode, selector: string): HTMLElement {
  const child = parent.querySelector<HTMLElement>(selector);
  if (!child) throw new Error(`Missing template child ${selector}`);
  return child;
}

// Required nodes belong to the static template. Optional controls use nullable lookups.
export function requiredElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing template element #${id}`);
  return element;
}

export function requiredControl<T extends HTMLElement>(id: string, type: {new(): T}): T {
  const element = requiredElement(id);
  if (!(element instanceof type)) throw new Error(`Unexpected element type for #${id}`);
  return element;
}

/** Each branch keeps one accent colour, keyed by its stable branch number (names can be edited). */
const PALETTE_SIZE = 7;

export function branchColor(branchNumber: number): string {
  const slot = ((Math.max(1, Math.trunc(branchNumber)) - 1) % PALETTE_SIZE) + 1;
  return `var(--branch-${slot})`;
}

export function branchInitial(name: string): string {
  return (name.trim().match(/[A-Za-z0-9]/)?.[0] ?? "M").toUpperCase();
}

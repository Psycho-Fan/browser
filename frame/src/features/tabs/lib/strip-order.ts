/** Resolve an insertion against the current projection. Undefined means leave
 * the order alone, null appends. Only ordinary top-level rows may move. */
export function stripInsertion(
  order: readonly string[],
  dragged: string,
  target: string,
  after: boolean,
): string | null | undefined {
  const from = order.indexOf(dragged);
  const to = order.indexOf(target);
  if (from < 0 || to < 0 || from === to || new Set(order).size !== order.length) return;
  const slot = to + Number(after);
  if (slot === from || slot === from + 1) return;
  return order[slot] ?? null;
}

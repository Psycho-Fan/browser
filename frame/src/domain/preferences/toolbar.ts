export const toolbarActions = ["extensions", "downloads", "media", "account", "settings"] as const;
export type ToolbarAction = (typeof toolbarActions)[number];

export function toolbarOrder(value: string): ToolbarAction[] {
  if (value === "none") return [];
  const order = value
    .split(",")
    .filter((id): id is ToolbarAction => toolbarActions.some((known) => known === id));
  return [...new Set(order)];
}

export function moveAction(order: ToolbarAction[], action: ToolbarAction, step: number) {
  const index = order.indexOf(action);
  const next = index + step;
  if (index < 0 || next < 0 || next >= order.length) return order;
  const result = order.slice();
  result.splice(index, 1);
  result.splice(next, 0, action);
  return result;
}

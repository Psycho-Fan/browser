import type { WebExtensionView } from "$shared/ipc/bindings";

/** Local matching only. Keep the query out of store URLs and native commands. */
export function extensionSearch(query: string) {
  const words = query.slice(0, 160).trim().toLowerCase().split(/\s+/u);
  return (...fields: string[]) => {
    const text = fields.join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  };
}

export function matchesExtensionState(
  extension: Pick<WebExtensionView, "state" | "enabled" | "held_update">,
  filter: string,
) {
  switch (filter) {
    case "all":
    case "installed":
      return true;
    case "enabled":
      return extension.enabled;
    case "disabled":
      return !extension.enabled;
    case "attention":
      return extension.state === "failed" || extension.held_update !== null;
    default:
      return false;
  }
}

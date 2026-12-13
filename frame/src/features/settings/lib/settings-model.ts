import { IS_WINDOWS } from "$shared/platform";
import { fields } from "./catalog";
import { extensionLink, showPreviews, shownSections } from "./settings-sections";

export { groups, sections, type SettingsSection } from "./settings-sections";
export { showPreviews, shownSections };
export const EXTENSIONS_TARGET = "browser:extensions";

function fieldText(field: (typeof fields)[keyof typeof fields]) {
  const options = "options" in field ? field.options.map((option) => option.label()) : [];
  return [field.label(), field.description(), ...options].join(" ");
}

export function searchSettings(query: string) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/u);
  const matches = (text: string) => words.every((word) => text.toLocaleLowerCase().includes(word));
  const offered = shownSections();
  const shown = new Set<string>(offered.map((section) => section.id));
  const preferences = Object.entries(fields)
    .filter(
      ([, field]) =>
        shown.has(field.section) &&
        (showPreviews || !("preview" in field)) &&
        (!("windowsOnly" in field) || IS_WINDOWS) &&
        matches(fieldText(field)),
    )
    .map(([id, field]) => ({
      id,
      section: field.section,
      label: field.label,
      description: field.description,
      target: id as string | null,
    }));
  const destinations = offered
    .filter(
      (section) =>
        matches(section.title()) && !preferences.some((field) => field.section === section.id),
    )
    .map((section) => ({
      id: `section:${section.id}`,
      section: section.id,
      label: section.title,
      description: section.description,
      target: null as string | null,
    }));
  const links = matches(extensionLink.title() + " " + extensionLink.description())
    ? [
        {
          id: `link:${extensionLink.id}`,
          section: "browser" as const,
          label: extensionLink.title,
          description: extensionLink.description,
          target: EXTENSIONS_TARGET as string | null,
        },
      ]
    : [];
  return [...destinations, ...links, ...preferences];
}
export function searchSections(query: string) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/u);
  return shownSections().filter((section) => {
    const text = [
      section.title(),
      section.description(),
      ...Object.values(fields)
        .filter(
          (f) =>
            f.section === section.id &&
            (showPreviews || !("preview" in f)) &&
            (!("windowsOnly" in f) || IS_WINDOWS),
        )
        .map(fieldText),
    ]
      .join(" ")
      .toLocaleLowerCase();
    return words.every((word) => text.includes(word));
  });
}

import type { LangCode } from "@/shared/types";
import { t, uiLanguage } from "@/shared/i18n";
import { createSearchableList } from "./searchable-list";

export interface LanguagePill {
  element: HTMLElement;
  /** Detach document-level listeners owned by this picker. */
  dispose(): void;
}

export function createLanguagePill(args: {
  target: LangCode;
  languages: LangCode[];
  onChange(target: LangCode): void;
  position?: "below" | "auto";
  specialEntries?: Array<{ code: LangCode; name: string }>;
  title?: (name: string) => string;
  buttonLabel?: string;
}): LanguagePill {
  const { target, languages, specialEntries = [] } = args;
  const specialCodes = new Set(specialEntries.map(({ code }) => code));
  const items = [
    ...specialEntries,
    ...(languages.length > 0 ? languages : [target])
      .filter((code) => !specialCodes.has(code))
      .map((code) => ({ code, name: languageName(code) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  ].map(({ code, name }) => ({
    id: code,
    label: name,
    keywords: `${code} ${nativeLanguageName(code)}`,
  }));

  const currentName =
    specialEntries.find(({ code }) => code === target)?.name ??
    languageName(target);
  const title = args.title
    ? args.title(currentName)
    : t("languageTargetTitle", currentName);

  const list = createSearchableList({
    label: title,
    searchLabel: t("languageSearchLabel"),
    position: args.position,
    onSelect: args.onChange,
  });
  list.button.title = title;
  list.button.setAttribute("aria-label", title);
  list.button.classList.toggle("is-compact", Boolean(args.buttonLabel));
  list.buttonText.textContent = args.buttonLabel ?? currentName;
  list.setItems(items, target);
  return list;
}

export function languageName(code: string): string {
  try {
    const display = new Intl.DisplayNames([uiLanguage()], {
      type: "language",
    });
    return display.of(code) ?? code;
  } catch {
    return code;
  }
}

function nativeLanguageName(code: string): string {
  try {
    const display = new Intl.DisplayNames([code], { type: "language" });
    return display.of(code) ?? code;
  } catch {
    return code;
  }
}

import { t } from "@/shared/i18n";
import { CHEVRON_ICON } from "./icons";

let nextListId = 0;

export interface SearchableListItem {
  id: string;
  label: string;
  /** More text the search matches, besides the label. */
  keywords?: string;
}

export interface SearchableList {
  element: HTMLElement;
  button: HTMLButtonElement;
  buttonText: HTMLElement;
  /** Replaces the items. An open list stays open and keeps its search text. */
  setItems(items: SearchableListItem[], selectedId: string): void;
  /** Detach document-level listeners owned by this list. */
  dispose(): void;
}

/** A button that opens a list with a search box. The caller names the button. */
export function createSearchableList(args: {
  /** Accessible name of the list. */
  label: string;
  searchLabel: string;
  /** "auto" opens above the button when there is no room below it. "scroll"
   * scrolls the page to show the list. */
  position?: "below" | "auto" | "scroll";
  /** Called when the user picks an item that isn't already selected. */
  onSelect(id: string): void;
}): SearchableList {
  const wrapper = document.createElement("div");
  wrapper.className = "ocr-translate-popup-langpill";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "ocr-translate-popup-langpill-button";
  button.setAttribute("aria-haspopup", "listbox");
  const buttonText = document.createElement("span");
  const chevron = document.createElement("span");
  chevron.className = "ocr-translate-popup-langpill-chevron";
  chevron.innerHTML = CHEVRON_ICON;
  button.append(buttonText, chevron);

  const search = document.createElement("input");
  search.type = "text";
  search.className = "ocr-translate-popup-langpill-search";
  search.placeholder = t("languageSearchPlaceholder");
  search.autocomplete = "off";
  search.spellcheck = false;
  search.setAttribute("role", "combobox");
  search.setAttribute("aria-label", args.searchLabel);
  search.setAttribute("aria-autocomplete", "list");

  const message = document.createElement("div");
  message.className = "ocr-translate-popup-langpill-message";
  message.textContent = t("searchNothingFound");
  message.hidden = true;

  const itemsBox = document.createElement("div");
  itemsBox.id = `ocr-list-${nextListId++}`;
  itemsBox.className = "ocr-translate-popup-langpill-items";
  // Browsers make a scrolling box a Tab stop unless told otherwise.
  itemsBox.tabIndex = -1;
  itemsBox.setAttribute("role", "listbox");
  itemsBox.setAttribute("aria-label", args.label);
  button.setAttribute("aria-controls", itemsBox.id);
  search.setAttribute("aria-controls", itemsBox.id);

  const list = document.createElement("div");
  list.className = "ocr-translate-popup-langpill-list";
  list.append(search, message, itemsBox);
  wrapper.append(button, list);

  let entries: Array<{ element: HTMLElement; haystack: string }> = [];
  let selected: HTMLElement | undefined;
  let active: HTMLElement | undefined;

  const setOpen = (isOpen: boolean): void => {
    list.hidden = !isOpen;
    button.setAttribute("aria-expanded", String(isOpen));
    search.setAttribute("aria-expanded", String(isOpen));
    wrapper.classList.remove("is-open-above");
  };

  const setActive = (item: HTMLElement | undefined): void => {
    active?.classList.remove("is-active");
    active = item;
    if (!item) {
      search.removeAttribute("aria-activedescendant");
      return;
    }
    item.classList.add("is-active");
    search.setAttribute("aria-activedescendant", item.id);
    if (!list.hidden) item.scrollIntoView({ block: "nearest" });
  };

  const visibleItems = (): HTMLElement[] =>
    entries.map(({ element }) => element).filter((item) => !item.hidden);

  const applyFilter = (): void => {
    // Match each word on its own, so "maker small" finds "maker/model-small".
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const { element, haystack } of entries) {
      element.hidden = !words.every((word) => haystack.includes(word));
    }
    const visible = visibleItems();
    setActive((words.length === 0 ? selected : undefined) ?? visible[0]);
    message.hidden = visible.length > 0;
  };

  const open = (): void => {
    search.value = "";
    applyFilter();
    setOpen(true);
    // Choose the side first, so nothing below scrolls the page needlessly.
    if (
      args.position === "auto" &&
      list.getBoundingClientRect().bottom > window.innerHeight - 8
    ) {
      wrapper.classList.add("is-open-above");
    }
    search.focus();
    setActive(active);
    if (args.position === "scroll") list.scrollIntoView({ block: "nearest" });
  };

  const closeToButton = (): void => {
    setOpen(false);
    button.focus();
  };

  search.addEventListener("input", applyFilter);
  button.addEventListener("click", () => {
    if (list.hidden) open();
    else setOpen(false);
  });

  wrapper.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      if (list.hidden) {
        open();
        return;
      }
      const visible = visibleItems();
      const index = active ? visible.indexOf(active) : -1;
      const next = index + (event.key === "ArrowDown" ? 1 : -1);
      setActive(visible[Math.max(0, Math.min(visible.length - 1, next))]);
      search.focus();
    } else if (list.hidden) {
      return;
    } else if (event.key === "Enter" && event.target !== button) {
      event.preventDefault();
      event.stopPropagation();
      active?.click();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeToButton();
    } else if (event.key === "Tab") {
      // The browser then moves on from the button.
      closeToButton();
    }
  });

  const handleOutsideClick = (event: MouseEvent): void => {
    if (!list.hidden && !event.composedPath().includes(wrapper)) {
      setOpen(false);
    }
  };
  document.addEventListener("click", handleOutsideClick);
  setOpen(false);

  return {
    element: wrapper,
    button,
    buttonText,
    setItems: (items, selectedId) => {
      selected = undefined;
      entries = items.map(({ id, label, keywords = "" }, index) => {
        const element = document.createElement("button");
        element.type = "button";
        element.id = `${itemsBox.id}-${index}`;
        element.className = "ocr-translate-popup-langpill-item";
        element.tabIndex = -1;
        element.textContent = label;
        element.setAttribute("role", "option");
        element.setAttribute("aria-selected", String(id === selectedId));
        if (id === selectedId) {
          element.classList.add("is-selected");
          selected = element;
        }
        element.addEventListener("click", () => {
          closeToButton();
          if (id !== selectedId) args.onSelect(id);
        });
        return { element, haystack: `${label} ${keywords}`.toLowerCase() };
      });
      itemsBox.replaceChildren(...entries.map(({ element }) => element));
      applyFilter();
    },
    dispose: () => document.removeEventListener("click", handleOutsideClick),
  };
}

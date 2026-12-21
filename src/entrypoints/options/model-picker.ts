import { createSearchableList } from "@/entrypoints/content/searchable-list";
import { t } from "@/shared/i18n";

/**
 * Replaces the model select with a searchable list. The select stays hidden as
 * the form value and fires `change` on pick. Returns a function that rebuilds the
 * list from the select's options.
 */
export function mountModelPicker(args: {
  select: HTMLSelectElement;
  label: HTMLElement;
}): () => void {
  const { select, label } = args;
  const list = createSearchableList({
    label: label.textContent ?? "",
    searchLabel: t("optionsSearchModels"),
    position: "scroll",
    onSelect: (model) => {
      select.value = model;
      refresh();
      select.dispatchEvent(new Event("change", { bubbles: true }));
    },
  });
  list.button.id = "llm-model-button";
  list.button.setAttribute("aria-labelledby", `${label.id} ${list.button.id}`);
  list.buttonText.className = "llm-model-name";

  const refresh = (): void => {
    list.buttonText.textContent = select.selectedOptions[0]?.textContent ?? "";
    const items = Array.from(select.options, (option) => ({
      id: option.value,
      label: option.textContent ?? option.value,
    }));
    // The empty option only names the unset state on the button.
    list.setItems(items.filter(({ id }) => id), select.value);
  };

  select.hidden = true;
  select.after(list.element);
  refresh();
  return refresh;
}

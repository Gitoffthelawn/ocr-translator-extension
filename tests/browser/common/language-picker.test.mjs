import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { chromium, firefox } from "@playwright/test";
import { transformWithOxc } from "vite";

const contentDir = new URL("../../../src/entrypoints/content/", import.meta.url);
const read = (name) => readFile(new URL(name, contentDir), "utf8");
const css = await read("style.css");
const { code } = await transformWithOxc(
  [
    "const t = (key: string) => key; const uiLanguage = () => 'en';",
    await read("icons.ts"),
    await read("searchable-list.ts"),
    await read("language-picker.ts"),
  ]
    .join("\n")
    .replace(/^import .*;\n/gm, ""),
  "language-picker.ts",
);

const setupScript = `${code}
  window.picked = [];
  window.pageKeys = [];
  document.addEventListener("keydown", (event) => window.pageKeys.push(event.key));
  const root = document.querySelector("#ui").attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = ${JSON.stringify(css)};
  const button = (id) => Object.assign(document.createElement("button"), { id, textContent: id });
  const picker = createLanguagePill({
    target: "de",
    languages: ["uk", "zh-Hant", "zh-Hans", "de", "fr", "ja", "ko", "es", "pt", "it", "pl"],
    position: "auto",
    onChange: (code) => window.picked.push(code),
  });
  root.append(style, button("before"), picker.element, button("after"));
`;

for (const [name, browserType] of Object.entries({ chromium, firefox })) {
  test(`${name}: the language picker searches and works from the keyboard`, async () => {
    const browser = await browserType.launch({
      headless: true,
      executablePath: process.env[`${name.toUpperCase()}_TEST_EXECUTABLE`],
    });
    try {
      const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
      page.setDefaultTimeout(5_000);
      await page.setContent("<div id='ui'></div><button id='page'>Page</button>");
      await page.addScriptTag({ type: "module", content: setupScript });

      const pill = page.locator(".ocr-translate-popup-langpill");
      const button = pill.locator(".ocr-translate-popup-langpill-button");
      const search = page.getByRole("combobox");
      const options = page.getByRole("option");
      const active = pill.locator(".is-active");
      const state = () => page.evaluate(() => ({
        picked: window.picked,
        pageKeys: window.pageKeys,
        focused: document.querySelector("#ui").shadowRoot.activeElement?.className ||
          document.querySelector("#ui").shadowRoot.activeElement?.id,
      }));
      const buttonClass = "ocr-translate-popup-langpill-button";

      // Opens on the current language.
      await button.click();
      assert.equal(await options.count(), 11);
      assert.equal(await active.textContent(), "German");
      assert.equal(await active.getAttribute("aria-selected"), "true");

      // Words match separately, and in the language's own name.
      await search.fill("trad chinese");
      assert.deepEqual(await options.allTextContents(), ["Traditional Chinese"]);
      await search.fill("français");
      assert.deepEqual(await options.allTextContents(), ["French"]);
      const message = pill.locator(".ocr-translate-popup-langpill-message");
      assert.equal(await message.isVisible(), false);
      await search.fill("missing");
      assert.equal(await options.count(), 0);
      assert.equal(await message.textContent(), "searchNothingFound");

      // Escape closes only the list. The page doesn't see the key.
      await search.press("Escape");
      assert.equal(await search.isVisible(), false);
      assert.equal((await state()).focused, buttonClass);
      assert.ok(!(await state()).pageKeys.includes("Escape"));

      // The old search is cleared. Enter on the current language changes nothing.
      await button.press("ArrowDown");
      assert.equal(await options.count(), 11);
      await search.press("Enter");
      assert.deepEqual((await state()).picked, []);
      await button.press("ArrowDown");
      await search.press("ArrowDown");
      assert.equal(await active.textContent(), "Italian");
      await search.press("Enter");
      assert.deepEqual((await state()).picked, ["it"]);
      assert.equal((await state()).focused, buttonClass);

      // Tab leaves the picker instead of going through every language.
      await button.press("ArrowDown");
      await search.press("Tab");
      assert.equal(await search.isVisible(), false);
      assert.equal((await state()).focused, "after");
      await button.click();
      await search.press("Shift+Tab");
      assert.equal(await search.isVisible(), false);
      assert.equal((await state()).focused, "before");

      // Some pages pull focus back. The list must stay usable there.
      await page.evaluate(() => {
        const pageButton = document.querySelector("#page");
        document.addEventListener("focusin", (event) => {
          if (event.target !== pageButton) pageButton.focus();
        });
      });
      await button.click();
      await options.filter({ hasText: "Korean" }).click();
      assert.deepEqual((await state()).picked, ["it", "ko"]);

      // Opens above the button near the bottom of the window.
      await page.evaluate(() => {
        document.querySelector("#ui").style.cssText = "position: fixed; bottom: 0";
      });
      await button.click();
      const listBox = await page.locator(".ocr-translate-popup-langpill-list").boundingBox();
      assert.ok(listBox.y + listBox.height <= (await button.boundingBox()).y);
      await page.locator("#page").click();
      assert.equal(await search.isVisible(), false);
    } finally {
      await browser.close();
    }
  });
}

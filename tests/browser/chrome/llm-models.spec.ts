import { chromium, expect, test } from "@playwright/test";
import { resolve } from "node:path";
import type { Settings } from "../../../src/shared/types";
import en from "../../../src/public/_locales/en/messages.json" with { type: "json" };

declare const chrome: typeof import("wxt/browser").browser;

test("the model picker searches the fetched models", async () => {
  const extensionPath = resolve(".output/chrome-mv3");
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const context = await chromium.launchPersistentContext("", {
    ...(executablePath ? { executablePath } : { channel: "chromium" }),
    headless: true,
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await worker.evaluate(() => chrome.storage.local.set({
      uiLocale: "en",
      settings: {
        ocr: { providerId: "paddle", sourceLang: "auto" },
        translation: {
          providerId: "openai",
          targetLang: "en",
          llm: { baseUrl: "http://first.test/v1", model: "maker/large-2" },
        },
      },
    }));
    const requests: string[] = [];
    let secondIsUp = false;
    await context.route("**/v1/models", (route) => {
      const host = new URL(route.request().url()).host;
      requests.push(host);
      if (host === "first.test") {
        const ids = Array.from({ length: 300 }, (_, i) => `filler/model-${i}`);
        ids.push("maker/large-2", "maker/small-2", "maker/small-2:batch", "other/small-3");
        return route.fulfill({ json: { data: ids.map((id) => ({ id })) } });
      }
      return secondIsUp
        ? route.fulfill({ json: { data: [{ id: "second-model" }] } })
        : route.fulfill({ status: 500, json: { error: { message: "Not ready" } } });
    });

    await context.route("**/v1/chat/completions", (route) =>
      route.fulfill({ json: { choices: [{ message: { content: "OK" } }] } }));

    const options = await context.newPage();
    // Too short to fit the open list without scrolling.
    await options.setViewportSize({ width: 1000, height: 700 });
    await options.goto(`chrome-extension://${new URL(worker.url()).host}/options.html#translation`);
    const button = options.getByRole("button", { name: new RegExp(`^${en.optionsModel.message} `) });
    const search = options.getByRole("combobox", { name: en.optionsSearchModels.message });
    const models = options.locator(".llm-model-row").getByRole("option");
    const fetchModels = options.getByRole("button", { name: en.optionsFetchModels.message });
    const status = options.locator(".llm-models-status");
    const message = options.locator(".llm-model-row .ocr-translate-popup-langpill-message");
    await expect(button).toHaveText("maker/large-2");

    // Only the button fetches models. Batch-only ones are left out.
    await button.click();
    await expect(models).toHaveText(["maker/large-2"]);
    expect(requests).toEqual([]);
    await fetchModels.click();
    await expect(status).toHaveText(en.optionsModelsFound.message.replace("$1", "303"));
    await expect(search).toBeHidden();

    // The connection result has its own place and leaves the fetch status alone.
    await options.getByRole("button", { name: en.optionsTestConnection.message }).click();
    await expect(options.locator(".llm-connection-status")).toHaveText(en.commonConnected.message);
    await expect(status).toHaveText(en.optionsModelsFound.message.replace("$1", "303"));

    await button.click();
    await expect(models).toHaveCount(303);
    await expect(search).toBeFocused();
    await expect(options.locator(".llm-model-row .ocr-translate-popup-langpill-list")).toBeInViewport({ ratio: 1 });
    await expect(options.getByRole("option", { selected: true, name: "maker/large-2" })).toBeInViewport();

    // Words match separately and in any order.
    await search.fill("small MAKER");
    await expect(models).toHaveText(["maker/small-2"]);
    await search.fill("missing");
    await expect(models).toHaveCount(0);
    await expect(message).toHaveText(en.searchNothingFound.message);

    await search.fill("small");
    await expect(models).toHaveText(["maker/small-2", "other/small-3"]);
    await search.press("ArrowDown");
    await search.press("Enter");
    await expect(search).toBeHidden();
    await expect(button).toHaveText("other/small-3");
    await expect(button).toBeFocused();
    await expect
      .poll(() => worker.evaluate(async () =>
        ((await chrome.storage.local.get("settings")).settings as Settings).translation.llm?.model,
      ))
      .toBe("other/small-3");

    // Saving the pick keeps the fetched list.
    await button.click();
    await expect(models).toHaveCount(303);
    await search.press("Escape");
    await expect(search).toBeHidden();

    // A failed fetch keeps the list and the choice.
    await options.locator('input[name="llmBaseUrl"]').fill("http://second.test/v1");
    await fetchModels.click();
    await expect(status).toContainText("Not ready");
    await expect(button).toHaveText("other/small-3");
    await button.click();
    await expect(models).toHaveCount(303);

    // A model missing from the new list stays chosen, but is marked.
    secondIsUp = true;
    await fetchModels.click();
    await expect(status).toHaveText(en.optionsOneModelFound.message);
    await button.click();
    await expect(models).toHaveText([
      en.optionsModelNotFound.message.replace("$1", "other/small-3"),
      "second-model",
    ]);
    await expect(message).toBeHidden();
    await models.last().click();
    await expect(button).toHaveText("second-model");
    expect(requests).toEqual(["first.test", "second.test", "second.test"]);
  } finally {
    await context.close();
  }
});

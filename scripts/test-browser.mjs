/**
 * Uses the web UI in Chromium, against a local Worker with a real database.
 * Requires: bunx playwright install chromium
 *
 * Creates only synthetic bookmarks and deletes them again. `cf dev` needs no sign-in.
 */
import { strict as assert } from "node:assert";
import { chromium } from "playwright";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

// CI starts without local variables. Never overwrite existing ones.
if (!existsSync(".dev.vars")) {
  writeFileSync(".dev.vars", `API_TOKEN=${randomBytes(48).toString("hex")}\n`, { mode: 0o600 });
}
const devVars = readFileSync(".dev.vars", "utf8");
const token = /^API_TOKEN=(.+)$/m.exec(devVars)?.[1];
if (!token) throw new Error("Configure a Git-ignored .dev.vars with a local-only API_TOKEN");
const port = Number(process.env.FLAREDING_BROWSER_PORT ?? 8799);
const origin = `http://127.0.0.1:${port}`;
const child = spawn("cf", ["dev", "--", "--host", "127.0.0.1", "--port", String(port)], {
  env: process.env,
  cwd: process.cwd(),
  detached: process.platform !== "win32",
  stdio: ["ignore", "pipe", "pipe"],
});
let browser;
let serverLogs = "";
for (const stream of [child.stdout, child.stderr]) {
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    serverLogs = (serverLogs + chunk).slice(-4000);
  });
}
const created = [];
let bundleId;
const newTag = `browser-new-tag-${randomUUID()}`;
const pageErrors = [];
function stop() {
  try {
    if (process.platform !== "win32") process.kill(-child.pid, "SIGTERM");
    else child.kill("SIGTERM");
  } catch {
    // Already exited.
  }
}
async function api(method, path, data) {
  return fetch(origin + path, {
    method,
    headers: {
      Authorization: `Token ${token}`,
      ...(data ? { "Content-Type": "application/json" } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
}
try {
  let ready = false;
  for (let i = 0; i < 90; i++) {
    if (child.exitCode !== null) throw new Error("Cloudflare dev exited before ready");
    try {
      const r = await fetch(origin + "/api/health");
      if (r.status === 200) {
        ready = true;
        break;
      }
    } catch {
      /* Startup */
    }
    await delay(300);
  }
  if (!ready) throw new Error("Local Worker did not become healthy");

  // Synthetic addresses only, never the private export.
  const long =
    "Synthetic very long title to check layout, wrapping and responsiveness – Unicode äöü 漢字";
  for (let i = 1; i <= 8; i++) {
    const response = await api("POST", "/api/bookmarks/?disable_scraping", {
      url: `https://${i % 2 ? "example.org" : "example.com"}/flareding-browser-test-${randomUUID()}`,
      title: i === 8 ? long : `Synthetic bookmark ${i}`,
      description: i === 1 ? "" : "A description for the browser test. ".repeat(i === 7 ? 8 : 1),
      notes: i === 8 ? "First line\nSecond line" : "",
      tag_names:
        i === 7
          ? ["one", "two", "three", "four", "five", "kubernetes", "observability", "self-hosted"]
          : i % 2
            ? ["cloudflare", "sqlite"]
            : ["typescript", "docs"],
      unread: i % 2 === 1,
    });
    assert.equal(response.status, 201, "seed");
    created.push((await response.json()).id);
  }
  const collection = "Synthetic collection with a long name";
  const bundle = await api("POST", "/api/bundles/", { name: collection, all_tags: "typescript" });
  assert.equal(bundle.status, 201, "seed collection");
  bundleId = (await bundle.json()).id;

  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ["--no-sandbox"],
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.setDefaultNavigationTimeout(60_000);
  page.on("pageerror", (error) => pageErrors.push(error.message));
  // No request leaves the machine: one site has an icon, the other has none.
  const icons = new Set();
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL8KQAAAABJRU5ErkJggg==",
    "base64",
  );
  await page.route("**/icons/*", (route) => {
    const host = new URL(route.request().url()).pathname.slice("/icons/".length);
    icons.add(host);
    return host === "example.com"
      ? route.fulfill({ status: 404, body: "" })
      : route.fulfill({ contentType: "image/png", body: png });
  });

  const bookmark = (title) => page.getByRole("link", { name: `Open ${title}`, exact: true });
  const gone = (title) => bookmark(title).waitFor({ state: "hidden" });
  const search = page.getByLabel("Search", { exact: true });
  const tags = page.getByRole("search").getByRole("combobox", { name: "Tags" });
  const pick = async (label, option) => {
    await page.getByRole("combobox", { name: label }).click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };
  const act = async (title, action) => {
    await page.getByRole("button", { name: `Actions for ${title}`, exact: true }).click();
    await page.getByRole("menuitem", { name: action, exact: true }).click();
  };

  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await bookmark("Synthetic bookmark 1").waitFor({ timeout: 60_000 });
  await page.getByText("8 saved").waitFor();

  // A line shows as many tags as fit, and the space above and below a description is the same.
  const card = page.getByRole("listitem").filter({ hasText: "Synthetic bookmark 7" });
  const more = card.getByText(/^\+\d+$/).filter({ visible: true });
  const hiddenAt = async (width) => {
    await page.setViewportSize({ width, height: 900 });
    await delay(300);
    return Number(await more.innerText());
  };
  const [wide, narrow] = [await hiddenAt(1440), await hiddenAt(340)];
  assert.ok(wide > 0 && narrow > wide, `hidden tags: ${wide} at 1440px, ${narrow} at 340px`);
  await page.setViewportSize({ width: 1440, height: 900 });
  const gaps = await card.evaluate((element) => {
    const box = (node) => node.getBoundingClientRect();
    const description = box(element.querySelector("p"));
    const title = box(element.querySelector(".bookmark-title > .bookmark-text"));
    const tag = [...element.querySelectorAll("button")].filter(
      (node) => node.textContent === "five" && getComputedStyle(node).visibility !== "hidden",
    )[0];
    return [description.top - title.bottom, box(tag).top - description.bottom];
  });
  assert.ok(Math.abs(gaps[0] - gaps[1]) <= 1, `uneven space: ${gaps}`);

  // Search by text. The address keeps it.
  await page.keyboard.press("/");
  await page.keyboard.type("bookmark 2");
  await gone("Synthetic bookmark 1");
  await page.waitForURL((url) => url.searchParams.has("q"));
  await page.reload();
  await bookmark("Synthetic bookmark 2").waitFor();
  assert.equal(await search.inputValue(), "bookmark 2");
  await search.fill("");
  await bookmark("Synthetic bookmark 1").waitFor();

  // Every tag has to match.
  await tags.fill("doc");
  await page.getByRole("option", { name: "docs" }).waitFor();
  await delay(500); // The list ignores a click while it still moves into place.
  await page.getByRole("option", { name: "docs" }).click();
  await gone("Synthetic bookmark 1");
  await page.getByRole("button", { name: "typescript", exact: true }).first().click();
  await page.waitForURL((url) => url.searchParams.get("tags") === '["docs","typescript"]');
  await bookmark("Synthetic bookmark 2").waitFor();
  await page.screenshot({ path: ".cloudflare/ui-tags.png" });
  await page.goBack();
  await page.goBack();
  await bookmark("Synthetic bookmark 1").waitFor();

  await pick("Collection", collection);
  await gone("Synthetic bookmark 1");
  await bookmark("Synthetic bookmark 2").waitFor();
  await pick("Collection", "All collections");
  await pick("Sort by", "Title");
  await page.waitForURL((url) => url.searchParams.get("sort") === "title_asc");
  await page.waitForFunction(
    () => document.querySelector('[role="listitem"] a')?.ariaLabel === "Open Synthetic bookmark 1",
  );
  await search.fill("nothing has this text");
  await page.getByRole("heading", { name: "No matching bookmarks" }).waitFor();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await bookmark("Synthetic bookmark 1").waitFor();
  assert.equal(await search.inputValue(), "");

  // Add with the keyboard. A tag counts without Enter.
  await page.locator("h1").click();
  await page.keyboard.press("n");
  const add = page.getByRole("dialog", { name: "Add bookmark" });
  await add.waitFor();
  const save = add.getByRole("button", { name: "Save" });
  await page.keyboard.type("not an address");
  assert.ok(await save.isDisabled(), "an invalid address cannot be saved");
  const address = `https://example.org/${randomUUID()}`;
  await add.getByLabel("Address").fill(address);
  await add.getByLabel("Title").fill("Synthetic new bookmark");
  const newTags = add.getByRole("combobox", { name: "Tags" });
  await newTags.fill(newTag);
  await newTags.press("Enter");
  await newTags.fill("typed");
  await add.getByLabel("Description").fill("Synthetic description");
  await save.click();
  await add.waitFor({ state: "hidden" });
  await bookmark("Synthetic new bookmark").waitFor();
  const found = await api("GET", `/api/bookmarks/?q=${encodeURIComponent(address)}`);
  const [added] = (await found.json()).results;
  created.push(added.id);
  assert.deepEqual([...added.tag_names].sort(), [newTag, "typed"].sort());
  assert.equal(added.description, "Synthetic description");

  // Edit, and a failure that keeps the input.
  await act("Synthetic new bookmark", "Edit");
  const edit = page.getByRole("dialog", { name: "Edit bookmark" });
  const other = await (await api("GET", `/api/bookmarks/${created[0]}/`)).json();
  await edit.getByLabel("Address").fill(other.url);
  await edit.getByRole("button", { name: "Save" }).click();
  await edit.getByText("A bookmark with this URL already exists.").waitFor();
  await edit.getByLabel("Address").fill(address);
  await edit.getByLabel("Title").fill("Synthetic edited bookmark");
  await edit.getByRole("button", { name: "Save" }).click();
  await edit.waitFor({ state: "hidden" });
  await bookmark("Synthetic edited bookmark").waitFor();
  const edited = await (await api("GET", `/api/bookmarks/${added.id}/`)).json();
  assert.deepEqual([...edited.tag_names].sort(), [newTag, "typed"].sort());

  // The title shows the bookmark, the button next to it leads to the website.
  assert.equal(await bookmark("Synthetic edited bookmark").getAttribute("href"), address);
  await page.getByRole("button", { name: "Synthetic edited bookmark", exact: true }).click();
  const view = page.getByRole("dialog", { name: "Synthetic edited bookmark" });
  await view.getByText("Synthetic description").waitFor();
  await delay(400); // The dialog fades in.
  await page.screenshot({ path: ".cloudflare/ui-dialog.png" });
  // Reading and editing are one dialog, which stays in place.
  const place = async () => {
    const { x, y, width } = await page.getByRole("dialog").boundingBox();
    return [x, y, width].map(Math.round);
  };
  const before = await place();
  await view.getByRole("button", { name: "Edit" }).click();
  await edit.waitFor();
  assert.deepEqual(await place(), before);
  await page.screenshot({ path: ".cloudflare/ui-dialog-edit.png" });
  await edit.getByRole("button", { name: "Cancel" }).click();
  await view.waitFor();
  await page.keyboard.press("Enter"); // The focus is on the button again.
  await edit.getByLabel("Description").fill("Synthetic changed description");
  await edit.getByRole("button", { name: "Save" }).click();
  await view.getByText("Synthetic changed description").waitFor();
  await page.keyboard.press("Escape");
  await view.waitFor({ state: "hidden" });

  // Inbox and archive, with only the current destination marked active.
  const activeNav = () =>
    page
      .locator("nav a[aria-current='page']")
      .evaluateAll((links) => links.map((link) => link.textContent));
  assert.deepEqual(await activeNav(), ["Bookmarks"]);
  await act("Synthetic edited bookmark", "Move to inbox");
  await page.getByRole("link", { name: "Inbox" }).click();
  await bookmark("Synthetic edited bookmark").waitFor();
  assert.deepEqual(await activeNav(), ["Inbox"]);
  await gone("Synthetic bookmark 2");
  await act("Synthetic edited bookmark", "Mark as read");
  await gone("Synthetic edited bookmark");
  await page.getByRole("link", { name: "Bookmarks", exact: true }).click();
  await act("Synthetic edited bookmark", "Archive");
  await gone("Synthetic edited bookmark");
  await page.getByRole("link", { name: "Archive", exact: true }).click();
  assert.deepEqual(await activeNav(), ["Archive"]);
  await act("Synthetic edited bookmark", "Restore");
  await gone("Synthetic edited bookmark");
  await page.getByRole("link", { name: "Bookmarks", exact: true }).click();

  // Delete asks first.
  const confirm = page.getByRole("alertdialog", { name: "Delete bookmark?" });
  await act("Synthetic edited bookmark", "Delete…");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await confirm.waitFor({ state: "hidden" });
  assert.equal((await api("GET", `/api/bookmarks/${added.id}/`)).status, 200);
  await act("Synthetic edited bookmark", "Delete…");
  await confirm.getByRole("button", { name: "Delete" }).click();
  await gone("Synthetic edited bookmark");
  assert.equal((await api("GET", `/api/bookmarks/${added.id}/`)).status, 404);

  // The details view shows the chosen bookmark, and the page remembers the view.
  await page.getByRole("radio", { name: "Details" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Synthetic bookmark 3" }).first().click();
  await page.getByRole("heading", { name: "Synthetic bookmark 3" }).waitFor();
  await page.getByRole("button", { name: long }).first().click();
  await page.getByRole("heading", { name: long }).waitFor();
  await page.getByText("Second line").waitFor();

  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    for (const view of ["Cards", "List", "Details"]) {
      await page.getByRole("radio", { name: view }).click();
      for (const width of [1440, 768, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await delay(200);
        const isWider = () => document.documentElement.scrollWidth > window.innerWidth + 1;
        assert.ok(!(await page.evaluate(isWider)), `${view} overflows at ${width}px`);
        const name = `${view.toLowerCase()}-${colorScheme}-${width}`;
        await page.screenshot({ path: `.cloudflare/ui-${name}.png` });
      }
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // The token loads only on request. Settings is in the top navigation.
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  const field = page.getByLabel("API token", { exact: true }).last();
  await field.waitFor();
  assert.deepEqual(await activeNav(), ["Settings"]);
  assert.notEqual(await field.inputValue(), token);
  await page.screenshot({ path: ".cloudflare/ui-settings.png" });
  await page.getByRole("button", { name: "Show and copy API token" }).click();
  await page.getByRole("button", { name: "Copied" }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), token);

  assert.deepEqual([...icons].sort(), ["example.com", "example.org"]);
  assert.deepEqual(pageErrors, []);
  console.log("The web UI works: search, tags, collections, sorting, changes, views and settings.");
} catch (error) {
  // Never include the token, cookies, or private export values in CI output.
  console.error(
    error instanceof Error ? error.message.replaceAll(token, "[REDACTED]") : "Browser smoke failed",
  );
  if (process.env.DEBUG_BROWSER === "true") {
    const [page] = browser?.contexts()[0]?.pages() ?? [];
    await page?.screenshot({ path: ".cloudflare/ui-failure.png" });
    console.error(error.stack?.match(/test-browser\.mjs:\d+/)?.[0], page?.url());
    if (pageErrors.length)
      console.error(
        "Page errors:",
        pageErrors.map((x) => x.slice(0, 400)),
      );
    console.error(serverLogs.replaceAll(token, "[REDACTED]"));
  }
  process.exitCode = 1;
} finally {
  if (bundleId) await api("DELETE", `/api/bundles/${bundleId}/`).catch(() => {});
  for (const id of created) {
    await api("DELETE", `/api/bookmarks/${id}/`).catch(() => {});
  }
  await browser?.close();
  stop();
}

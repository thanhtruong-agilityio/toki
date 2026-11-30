import { expect, test } from "@playwright/test";
import {
  PROTOTYPE_ORIGIN,
  WIDTHS,
  openPrototype,
  type Width,
} from "../support/prototype";

// R1: the copy is opened from a made-up address that `page.route` answers, and needs no other host.
test("no request leaves the machine and the seven faces load", async ({
  page,
}) => {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await openPrototype(page, { look: "calm" });
  const outside = urls.filter(
    (url) =>
      !url.startsWith(`${PROTOTYPE_ORIGIN}/`) && !/^(data|blob):/.test(url),
  );
  expect(outside).toEqual([]);
  const loaded = await page.evaluate(
    () => [...document.fonts].filter((face) => face.status === "loaded").length,
  );
  expect(loaded).toBe(7);
});

// R2: the values of the prototype's own lines 6 to 56 (also TOKI-016 R11 and R15).
const accents = [
  ["calm", "teal", "#0F766E"],
  ["focus", "teal", "#5EEAD4"],
  ["calm", "indigo", "#4F46E5"],
  ["focus", "indigo", "#A5B4FC"],
  ["calm", "clay", "#B4532A"],
  ["focus", "clay", "#FDBA8C"],
  ["calm", "violet", "#7C3AED"],
  ["focus", "violet", "#C4B5FD"],
] as const;

for (const [look, accent, value] of accents) {
  test(`--accent is ${value} in ${look} with ${accent}`, async ({ page }) => {
    await openPrototype(page, { look, accent });
    const accentValue = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--accent")
        .trim(),
    );
    expect(accentValue.toUpperCase()).toBe(value);
  });
}

// R6, R7: the demo bar of the prototype sits above #app and takes some of the window, so the window
// is made taller by that much; #app, which is what is captured, is then the size of the width.
for (const width of ["wide", "mid", "narrow"] as Width[]) {
  test(`#app is the size of the ${width} width`, async ({ page }) => {
    await openPrototype(page, { look: "calm", width, hash: "home" });
    const box = await page.locator("#app").boundingBox();
    expect(box?.width).toBe(WIDTHS[width].width);
    expect(box?.height).toBe(WIDTHS[width].height);
  });
}

// TOKI-145 R9: Calm has the rail and the conversation column; the chat stays a card.
for (const width of ["wide", "mid"] as Width[]) {
  test(`calm draws the rail, the column and the main card at the ${width} width`, async ({
    page,
  }) => {
    await openPrototype(page, { look: "calm", width, hash: "home" });
    const app = (await page.locator("#app").boundingBox())!;
    const nav = (await page.locator("#app .nav").boundingBox())!;
    const convs = (await page.locator("#app .convs").boundingBox())!;
    const main = (await page.locator("#app .main").boundingBox())!;
    expect(nav.x - app.x).toBeCloseTo(0, 0);
    expect(nav.width).toBeCloseTo(68, 0);
    expect(convs.x - app.x).toBeCloseTo(68, 0);
    expect(convs.width).toBeCloseTo(288, 0);
    expect(main.x - app.x).toBeCloseTo(356, 0);
    expect(app.x + app.width - (main.x + main.width)).toBeCloseTo(12, 0);
    // TOKI-147 R10: Preferences is not on the rail.
    await expect(page.locator('#app .ni[data-id="prefs"]')).toHaveCount(0);
    // The Dev's decision of 2026-11-27: the search field shows, as in the app.
    await expect(page.locator("#app .cfilter .field")).toBeVisible();
    const style = await page.evaluate(() => {
      const of = (selector: string) =>
        getComputedStyle(document.querySelector(selector)!);
      return {
        rail: of("#app .nav").borderRightWidth,
        column: of("#app .convs").borderRightWidth,
        radius: of("#app .main").borderTopLeftRadius,
      };
    });
    expect(style).toEqual({ rail: "1px", column: "0px", radius: "16px" });
  });
}

// TOKI-147 R15: the prototype draws the rail, the account menu and the Settings dialog, with the
// disabled parts drawn as disabled.
for (const look of ["calm", "focus", "classic"] as const) {
  test(`${look} draws the full rail, the menu and the dialog`, async ({
    page,
  }) => {
    await openPrototype(page, { look, width: "wide", hash: "home" });
    const rows = page.locator("#app .nav-items .ni");
    await expect(rows.locator(".lb")).toHaveText([
      "Home",
      "DMs",
      "Activity",
      "Files",
      "Later",
      "Tasks",
      "Calendar",
      "Admin",
      "More",
    ]);
    await expect(
      page.locator('#app .nav-items .ni[aria-disabled="true"] .lb'),
    ).toHaveText([
      "DMs",
      "Activity",
      "Files",
      "Later",
      "Tasks",
      "Calendar",
      "More",
    ]);
    // Classic draws the rail of the owner's picture of 2026-11-30: no row looks dimmed.
    const disabled = page.locator('#app .ni[data-id="files"]');
    const opacity = Number(
      await disabled.evaluate((el) => getComputedStyle(el).opacity),
    );
    if (look === "classic") expect(opacity).toBe(1);
    else expect(opacity).toBeLessThan(1);
    await disabled.click({ force: true });
    await expect(page.locator('#app .ni[data-id="home"]')).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.locator("#app .clfoot button")).toHaveCount(3);
    await expect(page.locator("#app .usercard")).toHaveCount(0);

    await page.locator("#app .clfoot .ucard").click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem")).toHaveText([
      "25 minutes",
      "50 minutes",
      "1 hour",
      "2 hours",
      "Until…",
      "30 minutes",
      "1 hour",
      "2 hours",
      "Until tomorrow",
      "Custom…",
      "Settings",
      "Sign out",
    ]);
    await expect(menu.locator('[aria-disabled="true"]')).toHaveCount(10);
    const box = (await menu.boundingBox())!;
    const rail = (await page.locator("#app .nav").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(rail.x + rail.width);

    await menu.getByRole("menuitem", { name: "Settings" }).click();
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await expect(dialog.locator(".set-nav button")).toHaveCount(13);
    await expect(
      dialog.locator('.set-nav button[aria-disabled="true"]'),
    ).toHaveCount(11);
    await expect(dialog.locator(".set-nav [aria-current]")).toHaveText(
      "Profile & status",
    );
    await expect(
      dialog.locator(".set-profile input, .set-profile select"),
    ).toHaveCount(6);
    for (const control of await dialog
      .locator(".set-profile input, .set-profile select, .set-profile button")
      .all())
      await expect(control).toBeDisabled();
    await dialog.getByRole("button", { name: "Advanced" }).click();
    await expect(dialog).toContainText("Signed-in devices");
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
}

// TOKI-147 R11: the phone layout does not change.
test("the phone keeps its bar and draws no foot of the rail", async ({
  page,
}) => {
  await openPrototype(page, { look: "calm", width: "narrow", hash: "home" });
  await expect(page.locator("#app .nt span:not(.cnt)")).toHaveText([
    "Home",
    "Activity",
    "Later",
    "Files",
    "More",
  ]);
  await expect(page.locator("#app .clfoot")).toHaveCount(0);
});

// The sidebar of Classic as the owner's picture of 2026-11-30 shows it.
for (const width of ["wide", "mid"] as Width[]) {
  test(`classic draws the sidebar of the picture at the ${width} width`, async ({
    page,
  }) => {
    await openPrototype(page, { look: "classic", width, hash: "home" });
    // `openPrototype` sets the look on the page that Calm drew; Classic has markup of its own, so
    // the prototype draws it again, as its own look switch does.
    await page.evaluate("R.all()");
    const app = (await page.locator("#app").boundingBox())!;
    const nav = (await page.locator("#app .nav").boundingBox())!;
    const convs = (await page.locator("#app .convs").boundingBox())!;
    expect(nav.width).toBeCloseTo(54, 0);
    expect(convs.x - app.x).toBeCloseTo(54, 0);
    expect(convs.width).toBeCloseTo(280, 0);
    const tile = (await page
      .locator('#app .ni[data-id="home"] .ic')
      .boundingBox())!;
    expect([tile.width, tile.height]).toEqual([38, 32]);
    const dot = page.locator("#app .clfoot .pd");
    await expect(dot).toBeVisible();
    await expect(dot).toHaveCSS("border-top-color", "rgb(17, 20, 19)");
    await expect(page.locator("#app .secrow .secplus")).toHaveCSS(
      "opacity",
      "1",
    );
    // The avatars of the sidebar have a ground of 32 percent lightness and white initials.
    for (const avatar of [
      page.locator("#app .clfoot .ucard .av"),
      page.locator("#app .clist .cr .av").first(),
    ]) {
      await expect(avatar).toHaveCSS("color", "rgb(255, 255, 255)");
      const lightness = await avatar.evaluate((node) => {
        const channels = getComputedStyle(node)
          .backgroundColor.match(/\d+/g)!
          .slice(0, 3)
          .map(Number);
        return (Math.max(...channels) + Math.min(...channels)) / 2 / 255;
      });
      expect(lightness).toBeCloseTo(0.32, 2);
    }
    await expect(page.locator("#app .qlinks .nm")).toHaveText([
      "All unreads",
      "Threads",
      "Meet",
      "Drafts",
      "Saved",
      "Directories",
    ]);
    for (const row of await page.locator("#app .qlinks .cr").all())
      await expect(row).toHaveCSS("opacity", "1");
    // Browse channels follows the channels and comes before the direct messages.
    const order = await page
      .locator("#app .clist > *")
      .evaluateAll((nodes) =>
        nodes.map((node) =>
          node.classList.contains("browse")
            ? "browse"
            : node.classList.contains("secrow")
              ? node.textContent!.trim()
              : "row",
        ),
      );
    const browse = order.indexOf("browse");
    expect(order.indexOf("Channels")).toBeLessThan(browse);
    expect(order[browse + 1]).toBe("Direct messages");
  });
}

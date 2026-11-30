import { expect, test, type Page } from "@playwright/test";
import { stubBootstrap } from "./support/bootstrap";
import { generalOnly } from "./support/fixtures";
import { setDeviceLanguage, setLook, type Look } from "./support/sign-in";

// TOKI-147: the rail, the account menu and the Settings dialog in the browser. Every call of
// `/api/v1` is stubbed with `page.route`; the person is made up.

type Role = "member" | "admin";

const LOOKS: Look[] = ["calm", "focus", "classic"];

const ROWS = ["Home", "DMs", "Activity", "Files", "Later", "Tasks", "Calendar"];
const DISABLED = [
  "DMs",
  "Activity",
  "Files",
  "Later",
  "Tasks",
  "Calendar",
  "More",
];
const ENTRIES = [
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
];

// Answers the session and the workspace; every other call is a 404, so that none reaches a server and
// ends the session. Returns the calls the page sent, as "METHOD path".
async function stub(
  page: Page,
  { role = "member" }: { role?: Role } = {},
): Promise<string[]> {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/"))
      requests.push(`${request.method()} ${pathname}`);
  });
  await page.route("**/api/v1/**", (route) =>
    route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "not_found", message: "none" } }),
    }),
  );
  const workspace = generalOnly();
  const user = { ...workspace.user, role };
  await stubBootstrap(page, { ...workspace, user });
  await page.route("**/api/v1/auth/session", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ user }),
    }),
  );
  return requests;
}

async function open(
  page: Page,
  path = "/",
  size: { width: number; height: number } = { width: 1100, height: 800 },
) {
  await page.setViewportSize(size);
  await page.goto(path);
  await page.getByTestId("shell").waitFor();
  // The workspace is read: the rail shows its tile and Home has opened the conversation.
  await expect(page.locator(".ws .wsl")).toBeAttached();
  if (path === "/" && size.width >= 720)
    await expect(page.getByTestId("conversation-page")).toBeVisible();
  await page.waitForLoadState("networkidle");
}

const box = async (page: Page, selector: string) =>
  (await page.locator(selector).first().boundingBox())!;
const rows = (page: Page) => page.locator(".nav-items .ni");
const row = (page: Page, name: string) => rows(page).filter({ hasText: name });
const card = (page: Page) =>
  page.getByRole("button", { name: "Your account menu" });
const plus = (page: Page) =>
  page.locator(".nav-foot").getByRole("button", { name: "New message" });
const openSettings = async (page: Page) => {
  await card(page).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
};

for (const look of LOOKS) {
  test.describe(`TOKI-147, ${look}`, () => {
    test.beforeEach(async ({ page }) => setLook(page, look));

    for (const role of ["member", "admin"] as const) {
      for (const width of [720, 1100]) {
        // R1, R3, R4, R5.
        test(`the order of the rail for ${role} at ${width}px`, async ({
          page,
        }) => {
          await stub(page, { role });
          await open(page, "/", { width, height: 800 });
          await expect(rows(page)).toHaveText([
            ...ROWS,
            ...(role === "admin" ? ["Admin"] : []),
            "More",
          ]);
          // The workspace tile is above the rows, each an icon over its label.
          expect((await box(page, ".ws")).y).toBeLessThan(
            (await box(page, ".nav-items")).y,
          );
          let previous = 0;
          for (const item of await rows(page).all()) {
            const icon = (await item.locator("svg").boundingBox())!;
            const label = (await item.locator(".lb").boundingBox())!;
            expect(icon.y + icon.height).toBeLessThanOrEqual(label.y + 0.5);
            expect(icon.y).toBeGreaterThan(previous);
            previous = label.y;
          }
          // Two round buttons above the avatar, in this order.
          const buttons = page.locator(".nav-foot button");
          await expect(buttons).toHaveCount(2);
          const first = (await buttons.nth(0).boundingBox())!;
          const second = (await buttons.nth(1).boundingBox())!;
          const avatar = await box(page, ".ucard .av");
          for (const button of [first, second]) {
            expect(button.width).toBe(36);
            expect(button.height).toBe(36);
            expect(button.x).toBeGreaterThanOrEqual(0);
            expect(button.x + button.width).toBeLessThanOrEqual(68);
          }
          await expect(buttons.nth(0)).toHaveCSS("border-radius", "50%");
          expect(first.y + first.height).toBeLessThanOrEqual(second.y);
          expect(second.y + second.height).toBeLessThanOrEqual(avatar.y);
          await expect(
            card(page).getByRole("img", { name: "Active" }),
          ).toBeVisible();
        });
      }
    }

    // R2: each of the seven, by a press and by Enter.
    test("a disabled section changes nothing", async ({ page }) => {
      const requests = await stub(page, { role: "admin" });
      await open(page);
      const address = page.url();
      const before = await page.getByRole("main").innerHTML();
      const sent = requests.length;
      for (const name of DISABLED) {
        const item = row(page, name);
        await expect(item).toHaveAttribute("aria-disabled", "true");
        expect(
          Number(await item.evaluate((el) => getComputedStyle(el).opacity)),
        ).toBeLessThan(1);
        // `force`: Playwright waits for an element with `aria-disabled` to be enabled.
        await item.click({ force: true });
        await item.focus();
        await expect(item).toBeFocused();
        await page.keyboard.press("Enter");
        expect(page.url(), name).toBe(address);
      }
      expect(await page.getByRole("main").innerHTML()).toBe(before);
      expect(requests.length).toBe(sent);
    });

    // R3.
    test("Admin opens the Admin page and is marked current", async ({
      page,
    }) => {
      await stub(page, { role: "admin" });
      await open(page);
      const admin = page.locator('.nav-items [data-id="admin"]');
      await expect(admin).not.toHaveAttribute("aria-current", "page");
      await admin.click();
      await expect(page).toHaveURL(/\/admin$/);
      await expect(admin).toHaveAttribute("aria-current", "page");
      await expect(
        page.locator('.nav-items [aria-current="page"]'),
      ).toHaveCount(1);
    });

    // R4.
    test("the plus opens New message and takes the focus back", async ({
      page,
    }) => {
      await stub(page);
      await open(page);
      await plus(page).click();
      const dialog = page.getByRole("dialog", { name: "New message" });
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(plus(page)).toBeFocused();
    });

    // R6.
    for (const size of [
      { width: 720, height: 800 },
      { width: 1100, height: 800 },
      { width: 1100, height: 420 },
    ]) {
      test(`the menu beside the rail at ${size.width} by ${size.height}`, async ({
        page,
      }) => {
        await stub(page);
        await open(page, "/", size);
        await card(page).click();
        await expect(page.getByRole("menuitem")).toHaveText(ENTRIES);
        const menu = (await page.getByRole("menu").boundingBox())!;
        const rail = await box(page, ".nav");
        const anchor = await box(page, ".ucard");
        expect(menu.x).toBeGreaterThanOrEqual(rail.x + rail.width);
        expect(menu.x + menu.width).toBeLessThanOrEqual(size.width - 8);
        expect(menu.y).toBeGreaterThanOrEqual(8);
        expect(menu.y + menu.height).toBeLessThanOrEqual(size.height - 8 + 0.5);
        // Its foot is level with the avatar, or, in a window it does not fit above it, as low as
        // the window allows.
        const foot = Math.min(anchor.y + anchor.height, size.height - 8);
        if (menu.y > 8.5)
          expect(Math.abs(menu.y + menu.height - foot)).toBeLessThanOrEqual(1);
        // The last item is reachable.
        await page.getByRole("menuitem", { name: "Sign out" }).focus();
        await expect(
          page.getByRole("menuitem", { name: "Sign out" }),
        ).toBeInViewport();
      });
    }

    // R7, R9.
    test("Settings opens on Profile & status and gives the focus back", async ({
      page,
    }) => {
      await stub(page);
      await open(page);
      await openSettings(page);
      const dialog = page.getByRole("dialog", { name: "Settings" });
      await expect(
        dialog.getByRole("button", { name: "Profile & status" }),
      ).toHaveAttribute("aria-current", "true");
      await expect(
        dialog.getByRole("group", { name: "Profile" }),
      ).toBeVisible();
      await dialog
        .getByRole("button", { name: "Notifications" })
        .click({ force: true });
      await expect(
        dialog.getByRole("group", { name: "Profile" }),
      ).toBeVisible();
      await dialog.getByRole("button", { name: "Advanced" }).click();
      await expect(
        dialog.getByRole("heading", { name: "Signed-in devices" }),
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(card(page)).toBeFocused();
      await openSettings(page);
      await dialog.getByRole("button", { name: "Close" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(card(page)).toBeFocused();
    });

    test("the Settings dialog lies inside a window of 720 by 560", async ({
      page,
    }) => {
      await stub(page);
      await open(page, "/", { width: 720, height: 560 });
      await openSettings(page);
      const dialog = (await page.getByRole("dialog").boundingBox())!;
      expect(dialog.x).toBeGreaterThanOrEqual(0);
      expect(dialog.y).toBeGreaterThanOrEqual(0);
      expect(dialog.x + dialog.width).toBeLessThanOrEqual(720);
      expect(dialog.y + dialog.height).toBeLessThanOrEqual(560);
      // The last part and the last control of the open part are reached by scrolling.
      for (const name of ["Advanced", "Save"]) {
        const control = page.getByRole("dialog").getByRole("button", { name });
        await control.scrollIntoViewIfNeeded();
        await expect(control).toBeInViewport();
      }
      await expect(
        page.getByRole("dialog").getByRole("button", { name: "Close" }),
      ).toBeInViewport();
    });

    // R8.
    test("Profile & status sends no request", async ({ page }) => {
      const requests = await stub(page);
      await open(page);
      const sent = requests.length;
      await openSettings(page);
      await expect(
        page.getByRole("textbox", { name: "Display name" }),
      ).toHaveValue("Ada");
      await expect(page.getByText("ada@example.com")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Save", exact: true }),
      ).toBeDisabled();
      await page.waitForLoadState("networkidle");
      expect(requests.slice(sent)).toEqual([]);
    });

    // R13.
    test("the Vietnamese labels fit the rail", async ({ page }) => {
      await setDeviceLanguage(page, "vi");
      await stub(page, { role: "admin" });
      await open(page, "/", { width: 720, height: 800 });
      await expect(rows(page).nth(1)).toHaveText("Tin riêng");
      // A label may be a little wider than its row; it is not cut off by the scroller of the rows,
      // which has nothing to scroll sideways.
      for (const item of await rows(page).all()) {
        const fits = await item.evaluate((el) => {
          const label = el.querySelector(".lb")!.getBoundingClientRect();
          const seen = el.closest(".nav-items")!.getBoundingClientRect();
          return (
            label.left >= seen.left - 0.5 && label.right <= seen.right + 0.5
          );
        });
        expect(fits, (await item.textContent())!).toBe(true);
      }
      expect(
        await page
          .locator(".nav-items")
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    });

    test("in a short window the rows scroll and the foot stays inside", async ({
      page,
    }) => {
      await stub(page, { role: "admin" });
      await open(page, "/", { width: 1100, height: 420 });
      for (const selector of [".nav-foot", ".ucard"]) {
        const b = await box(page, selector);
        expect(b.y + b.height, selector).toBeLessThanOrEqual(420);
      }
      expect(
        await page
          .locator(".nav-items")
          .evaluate((el) => el.scrollHeight > el.clientHeight),
      ).toBe(true);
      expect((await box(page, ".nav-items")).height).toBeGreaterThanOrEqual(
        100,
      );
      await row(page, "More").scrollIntoViewIfNeeded();
      await expect(row(page, "More")).toBeInViewport();
    });

    // R10.
    test("/prefs still opens the Preferences page, with no way to it on the rail", async ({
      page,
    }) => {
      await stub(page);
      await open(page, "/prefs");
      await expect(
        page.getByRole("heading", { level: 1, name: "Preferences" }),
      ).toBeVisible();
      await expect(
        page.getByRole("navigation").getByText("Preferences"),
      ).toHaveCount(0);
    });

    // R11.
    test("a window of 719 px adds nothing", async ({ page }) => {
      await stub(page, { role: "admin" });
      await open(page, "/", { width: 719, height: 800 });
      for (const selector of [".nav-foot", ".nav-items", ".usercard"])
        await expect(page.locator(selector)).toBeHidden();
      const tabs = page.locator(".nav-tabs .nt");
      await expect(tabs).toHaveText(["Home"]);
      // The bar draws Home as before, not the house of the rail.
      await expect(tabs.locator("path")).toHaveAttribute("d", /^M21 15a2 2/);
    });
  });
}

// R4: the scheme is changed in the open page only. No `setLook` here: it would write the scheme back.
test("the sun changes light and dark until the page is loaded again", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await stub(page);
  await open(page);
  const root = page.locator("html");
  const background = () =>
    page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const stored = () => page.evaluate(() => JSON.stringify(localStorage));
  await expect(root).toHaveAttribute("data-scheme", "light");
  const light = await background();
  const kept = await stored();
  await page.getByRole("button", { name: "Switch to dark" }).click();
  await expect(root).toHaveAttribute("data-scheme", "dark");
  await expect(root).toHaveAttribute("data-look", "calm");
  expect(await background()).not.toBe(light);
  expect(await stored()).toBe(kept);
  await expect(
    page.getByRole("button", { name: "Switch to light" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Switch to light" }).click();
  await expect(root).toHaveAttribute("data-scheme", "light");
  await page.getByRole("button", { name: "Switch to dark" }).click();
  await page.reload();
  await page.getByTestId("shell").waitFor();
  await expect(root).toHaveAttribute("data-scheme", "light");
  await expect(
    page.getByRole("button", { name: "Switch to dark" }),
  ).toBeVisible();
});

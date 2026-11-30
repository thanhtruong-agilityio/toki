import { expect, test, type Page } from "@playwright/test";
import { stubBootstrap } from "./support/bootstrap";
import { twelve, type Workspace } from "./support/fixtures";
import { stubSignedIn } from "./support/session";
import { setLook, type Look, type Scheme } from "./support/sign-in";

// TOKI-149 R1, R2, R7 to R9 and R11 to R14: the header of the Classic conversation column in the
// real app in Chromium, the network answers stubbed with `page.route`, in Classic light and
// Classic dark. The expected values are Table A of the spec and the accents of the design system,
// typed here.

const SIDE = {
  light: { bg: "#16201D", ink: "#E4EBE8", muted: "#9AA8A3", line: "#26332F" },
  dark: { bg: "#12181A", ink: "#E8EDEB", muted: "#96A29D", line: "#232C30" },
} as const;
const HOVER = "rgba(255, 255, 255, 0.07)";
// The default accent: a light scheme has Calm's, a dark scheme Focus's.
const ACCENT = { light: "#0F766E", dark: "#5EEAD4" } as const;

const rgb = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

async function open(
  page: Page,
  look: Look,
  scheme: Scheme,
  width = 1100,
  workspace: Workspace = twelve(),
) {
  await stubSignedIn(page);
  await stubBootstrap(page, workspace);
  await setLook(page, look, scheme);
  await page.setViewportSize({ width, height: 800 });
  await page.goto("/");
  await page.getByTestId("shell").waitFor();
  await expect(page.locator(".clist .cr").first()).toBeVisible();
}

const parts = (page: Page) => ({
  row: page.locator(".convs .clhead"),
  name: page.locator(".convs .wsname"),
  dot: page.locator(".convs .okdot"),
  filter: page.locator(".convs .clhead").getByRole("button", {
    name: "Filter conversations",
  }),
  compose: page.locator(".convs .clhead").getByRole("button", {
    name: "New message",
  }),
  box: page.locator(".convs .clsrch"),
  field: page.getByRole("searchbox", { name: "Search conversations" }),
});

for (const scheme of ["light", "dark"] as const) {
  const side = SIDE[scheme];
  const accent = rgb(ACCENT[scheme]);

  test.describe(`the Classic header, ${scheme}`, () => {
    for (const width of [1100, 720]) {
      test(`R1, R8: the row, the box and the field in this order; the old heading row is gone (${width} px)`, async ({
        page,
      }) => {
        await open(page, "classic", scheme, width);
        const { row, name, box } = parts(page);
        await expect(name).toHaveText("Acme Studio");
        const tops: number[] = [];
        for (const part of [row, box, page.locator(".convs .cfilter")]) {
          await expect(part).toBeVisible();
          tops.push((await part.boundingBox())!.y);
        }
        expect(tops[1]).toBeGreaterThan(tops[0]!);
        expect(tops[2]).toBeGreaterThan(tops[1]!);
        await expect(page.locator(".convs .ch h2")).toBeHidden();
        await expect(
          page.locator(".convs .ch:not(.clhead) button"),
        ).toBeHidden();
        await expect(page.locator(".convs .cr.browse")).toBeVisible();
        await expect(parts(page).field).toBeVisible();
        const chips = page.locator(".convs .cfilter .chip");
        await expect(chips).toHaveCount(3);
        for (const chip of await chips.all()) await expect(chip).toBeVisible();
      });
    }

    test("R2: the values of the prototype", async ({ page }) => {
      await open(page, "classic", scheme);
      const { row, name, dot, filter, compose, box } = parts(page);
      await expect(row).toHaveCSS("padding", "14px 12px 8px 16px");
      await expect(name).toHaveCSS("font-size", "16px");
      await expect(name).toHaveCSS("font-weight", "700");
      await expect(name).toHaveCSS("color", rgb(side.ink));
      await expect(dot).toHaveCSS("width", "9px");
      await expect(dot).toHaveCSS("height", "9px");
      await expect(dot).toHaveCSS("border-radius", "50%");
      await expect(dot).toHaveCSS("background-color", accent);
      for (const button of [filter, compose]) {
        await expect(button).toHaveCSS("width", "28px");
        await expect(button).toHaveCSS("height", "28px");
        await expect(button).toHaveCSS("color", rgb(side.muted));
      }
      await filter.hover();
      await expect(filter).toHaveCSS("color", rgb(side.ink));
      await expect(filter).toHaveCSS("background-color", HOVER);
      await page.mouse.move(800, 700);
      await expect(box).toHaveCSS("height", "34px");
      await expect(box).toHaveCSS("margin", "0px 12px 8px");
      await expect(box).toHaveCSS("padding", "0px 10px");
      await expect(box).toHaveCSS("background-color", HOVER);
      await expect(box).toHaveCSS("border-top-width", "1px");
      await expect(box).toHaveCSS("border-top-color", rgb(side.line));
      await expect(box).toHaveCSS("color", rgb(side.muted));
      await expect(box.getByText("Find a conversation")).toBeVisible();
      // The box spans the column but for its margins.
      const column = (await page.locator(".convs").boundingBox())!;
      const found = (await box.boundingBox())!;
      expect(found.x - column.x).toBeCloseTo(12, 0);
      // 12 px of margin and the 1 px border of the column.
      expect(column.x + column.width - (found.x + found.width)).toBeCloseTo(
        13,
        0,
      );
      // Its content is on the left: the icon starts after the border and the padding.
      const icon = (await box.locator("svg").boundingBox())!;
      expect(icon.x - found.x).toBeCloseTo(11, 0);
      // The box keeps its border under the pointer, as in the prototype.
      await box.hover();
      await expect(box).toHaveCSS("border-top-color", rgb(side.line));
    });

    test("R2: a long workspace name is cut and the buttons stay in the column", async ({
      page,
    }) => {
      const workspace = twelve();
      workspace.workspace.name = "Long name ".repeat(12); // 120 characters
      await open(page, "classic", scheme, 720, workspace);
      const { name, compose } = parts(page);
      const cut = await name
        .locator("span")
        .evaluate((el) => el.scrollWidth > el.clientWidth);
      expect(cut).toBe(true);
      const column = (await page.locator(".convs").boundingBox())!;
      const button = (await compose.boundingBox())!;
      expect(button.x + button.width).toBeLessThanOrEqual(
        column.x + column.width,
      );
      expect(button.width).toBeCloseTo(28, 0);
    });

    test("R7: Tab goes filter, compose, box, and the box shows the focus ring", async ({
      page,
    }) => {
      await open(page, "classic", scheme);
      const { filter, compose, box } = parts(page);
      await filter.focus();
      await page.keyboard.press("Tab");
      await expect(compose).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(box).toBeFocused();
      await expect(box).toHaveCSS("outline-style", "solid");
      await expect(box).toHaveCSS("outline-width", "2px");
      await expect(box).toHaveCSS("outline-color", accent);
    });

    test("R11: the filter menu and the chips set one filter; Escape returns the focus", async ({
      page,
    }) => {
      await open(page, "classic", scheme);
      const { filter } = parts(page);
      const radio = (name: string) =>
        page.getByRole("menuitemradio", { name, exact: true });
      const chip = (name: string) =>
        page.locator(".convs .cfilter").getByRole("button", {
          name,
          exact: true,
        });
      await filter.click();
      await expect(filter).toHaveAttribute("aria-expanded", "true");
      await expect(radio("All")).toHaveAttribute("aria-checked", "true");
      await radio("Unread").click();
      await expect(page.getByRole("menu")).toHaveCount(0);
      await expect(chip("Unread")).toHaveAttribute("aria-pressed", "true");
      await filter.click();
      await expect(radio("Unread")).toHaveAttribute("aria-checked", "true");
      await page.keyboard.press("Escape");
      await chip("Mentions").click();
      await filter.click();
      await expect(radio("Mentions")).toHaveAttribute("aria-checked", "true");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
      await expect(filter).toBeFocused();
    });

    test("R12: compose opens the people picker and gets the focus back", async ({
      page,
    }) => {
      await open(page, "classic", scheme);
      const { compose } = parts(page);
      await compose.click();
      const dialog = page.getByRole("dialog", { name: "New message" });
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(compose).toBeFocused();
    });

    test("R13: the box puts the focus in the name search field", async ({
      page,
    }) => {
      await open(page, "classic", scheme);
      const { box, field } = parts(page);
      await box.click();
      await expect(field).toBeFocused();
      await box.focus();
      await page.keyboard.press("Enter");
      await expect(field).toBeFocused();
    });

    test("R14: the dot says whether the connection is up", async ({
      page,
      context,
    }) => {
      await open(page, "classic", scheme);
      const { dot } = parts(page);
      await expect(dot).toHaveAttribute("aria-label", "Online");
      await expect(dot).toHaveCSS("background-color", accent);
      await context.setOffline(true);
      await expect(dot).toHaveAttribute("aria-label", "Offline");
      await expect(dot).toHaveCSS("background-color", rgb(side.bg));
      await expect(dot).toHaveCSS("border-top-width", "2px");
      await expect(dot).toHaveCSS("border-top-color", rgb(side.muted));
      await expect(dot).toHaveCSS("width", "9px");
      await context.setOffline(false);
      await expect(dot).toHaveAttribute("aria-label", "Online");
      await expect(dot).toHaveCSS("background-color", accent);
    });
  });

  // R9: nothing of the header shows outside Classic at 720 px and wider, and the old heading
  // row stays there.
  for (const [look, width] of [
    ["classic", 719],
    ["classic", 360],
    ["calm", 1100],
    ["calm", 720],
    ["focus", 1100],
    ["focus", 720],
  ] as const) {
    test(`R9: no Classic header in ${look} ${scheme} at ${width} px`, async ({
      page,
    }) => {
      await open(page, look, scheme, width);
      const { row, box } = parts(page);
      await expect(row).toBeHidden();
      await expect(box).toBeHidden();
      await expect(page.locator(".convs .ch h2")).toBeVisible();
    });
  }
}

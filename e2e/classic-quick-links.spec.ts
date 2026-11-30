import { expect, test, type Page } from "@playwright/test";
import { stubBootstrap } from "./support/bootstrap";
import { twelve, uuid } from "./support/fixtures";
import { stubSignedIn } from "./support/session";
import { setLook, type Look, type Scheme } from "./support/sign-in";

// TOKI-150 R1, R2, R5 to R9: the quick links of the Classic conversation column in the real app in
// Chromium, the network answers stubbed with `page.route`.

const SIDE = {
  light: { muted: "#9AA8A3" },
  dark: { muted: "#96A29D" },
} as const;
const HOVER = "rgba(255, 255, 255, 0.07)";
// The default accent: a light scheme has Calm's, a dark scheme Focus's.
const ACCENT = {
  light: { accent: "#0F766E", on: "#FFFFFF" },
  dark: { accent: "#5EEAD4", on: "#04201C" },
} as const;

const LABELS = [
  "All unreads",
  "Threads",
  "Meet",
  "Drafts",
  "Saved",
  "Directories",
];
const NOT_BUILT = LABELS.slice(1);
const NAMES = [
  "All unreads",
  ...NOT_BUILT.map((l) => `${l} not available yet`),
];

const rgb = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

async function open(
  page: Page,
  look: Look,
  scheme: Scheme,
  width = 1100,
  height = 800,
) {
  await stubSignedIn(page);
  await stubBootstrap(page, twelve());
  await setLook(page, look, scheme);
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await page.getByTestId("shell").waitFor();
  await expect(page.locator(".clist .cr").first()).toBeVisible();
}

// Two channels get unread messages, through the module the page itself loaded.
async function withUnread(page: Page): Promise<void> {
  await page.evaluate(
    async ([url, a, b]) => {
      const mod = (await import(/* @vite-ignore */ url!)) as {
        conversations: {
          setUnread: (
            id: string,
            value: { count: number; mention: boolean },
          ) => void;
        };
      };
      mod.conversations.setUnread(a!, { count: 3, mention: false });
      mod.conversations.setUnread(b!, { count: 2, mention: false });
    },
    ["/src/client.ts", uuid(101), uuid(102)],
  );
  await expect(page.locator(".clist .cr.un").first()).toBeVisible();
}

const parts = (page: Page) => {
  const block = page.locator(".convs .qlinks");
  return {
    block,
    box: page.locator(".convs .clsrch"),
    rows: block.locator("button"),
    unreads: block.getByRole("button", { name: "All unreads", exact: true }),
    field: page.getByRole("searchbox", { name: "Search conversations" }),
    chip: (name: string) =>
      page.locator(".convs .cfilter").getByRole("button", {
        name,
        exact: true,
      }),
  };
};

for (const scheme of ["light", "dark"] as const) {
  const side = SIDE[scheme];
  const accent = rgb(ACCENT[scheme].accent);

  test.describe(`the Classic quick links, ${scheme}`, () => {
    for (const width of [1100, 720]) {
      test(`R1: six rows between the box and the groups, in the tree (${width} px)`, async ({
        page,
      }) => {
        await open(page, "classic", scheme, width);
        const { block, box, field } = parts(page);
        await expect(block.locator(".nm")).toHaveText(LABELS);
        const tops: number[] = [];
        for (const part of [box, block, field, page.locator(".clist")]) {
          await expect(part).toBeVisible();
          tops.push((await part.boundingBox())!.y);
        }
        expect([...tops].sort((a, b) => a - b)).toEqual(tops);
        const tree = page.getByRole("navigation", { name: "Quick links" });
        await expect(tree).toHaveCount(1);
        await expect(tree.getByRole("button")).toHaveCount(6);
        for (const name of NAMES) {
          await expect(
            tree.getByRole("button", { name, exact: true }),
          ).toHaveCount(1);
        }
      });
    }

    test("R2: the values of a row, the block and the badge", async ({
      page,
    }) => {
      await open(page, "classic", scheme);
      await withUnread(page);
      const { block, unreads } = parts(page);
      await expect(block).toHaveCSS("padding", "0px 8px 6px");
      await expect(unreads).toHaveCSS("min-height", "32px");
      await expect(unreads).toHaveCSS("column-gap", "10px");
      await expect(unreads).toHaveCSS("padding", "3px 10px");
      await expect(unreads).toHaveCSS("color", rgb(side.muted));
      const radius = await page
        .locator(".clist a.cr")
        .first()
        .evaluate((el) => getComputedStyle(el).borderRadius);
      await expect(unreads).toHaveCSS("border-radius", radius);
      await expect(unreads.locator(".gl")).toHaveCSS("width", "24px");
      await expect(unreads.locator(".gl")).toHaveCSS("height", "24px");
      await expect(unreads.locator(".gl")).toHaveCSS("color", rgb(side.muted));
      const badge = unreads.locator(".cnt");
      await expect(badge).toHaveCSS("font-size", "11px");
      await expect(badge).toHaveCSS("height", "18px");
      await expect(badge).toHaveCSS("border-radius", "99px");
      await expect(badge).toHaveCSS("background-color", accent);
      await expect(badge).toHaveCSS("color", rgb(ACCENT[scheme].on));
      await unreads.hover();
      await expect(unreads).toHaveCSS("background-color", HOVER);
    });

    test("R5: All unreads counts, filters the rows and filters them back", async ({
      page,
    }) => {
      await open(page, "classic", scheme);
      const { unreads, chip } = parts(page);
      await expect(unreads.locator(".cnt")).toHaveCount(0);
      const links = page.locator(".clist a.cr");
      const before = await links.count();
      await withUnread(page);
      await expect(unreads.locator(".cnt [aria-hidden]")).toHaveText("5");
      await expect(unreads).toHaveAccessibleDescription("5 unread");
      await unreads.click();
      await expect(unreads).toHaveAttribute("aria-pressed", "true");
      await expect(chip("Unread")).toHaveAttribute("aria-pressed", "true");
      await expect(links).toHaveCount(2);
      await unreads.click();
      await expect(unreads).toHaveAttribute("aria-pressed", "false");
      await expect(chip("All")).toHaveAttribute("aria-pressed", "true");
      await expect(links).toHaveCount(before);
    });

    test("R6, R7: five rows are dimmed and a press shows the message", async ({
      page,
    }) => {
      await open(page, "classic", scheme);
      const { rows, unreads } = parts(page);
      await expect(unreads.locator(".nm")).toHaveCSS("opacity", "1");
      for (let i = 1; i < 6; i++) {
        await expect(rows.nth(i)).toHaveCSS("opacity", "1");
        await expect(rows.nth(i).locator(".gl")).toHaveCSS("opacity", "0.5");
        await expect(rows.nth(i).locator(".nm")).toHaveCSS("opacity", "0.5");
      }
      await rows.nth(1).click();
      await expect(
        page.getByText("Proposed for a later phase: Threads"),
      ).toBeVisible();
    });

    test("R9: the six buttons are in the Tab order at 720 px", async ({
      page,
    }) => {
      await open(page, "classic", scheme, 720);
      const { box, rows, field } = parts(page);
      await box.focus();
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press("Tab");
        await expect(rows.nth(i)).toBeFocused();
      }
      await page.keyboard.press("Tab");
      await expect(field).toBeFocused();
    });

    test("R8: Tab goes box, six rows, search field; the ring is whole; Enter and Space work", async ({
      page,
    }) => {
      await open(page, "classic", scheme);
      const { box, rows, unreads, field } = parts(page);
      await box.focus();
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press("Tab");
        const row = rows.nth(i);
        await expect(row).toBeFocused();
        await expect(row).toHaveCSS("outline-style", "solid");
        await expect(row).toHaveCSS("outline-width", "2px");
        await expect(row).toHaveCSS("outline-color", accent);
        await expect(row).toHaveCSS("opacity", "1");
      }
      await page.keyboard.press("Tab");
      await expect(field).toBeFocused();
      await rows.nth(2).focus();
      await page.keyboard.press("Enter");
      await expect(
        page.getByText("Proposed for a later phase: Meet"),
      ).toBeVisible();
      await rows.nth(3).focus();
      await page.keyboard.press("Space");
      await expect(
        page.getByText("Proposed for a later phase: Drafts"),
      ).toBeVisible();
      await unreads.focus();
      await page.keyboard.press("Space");
      await expect(unreads).toHaveAttribute("aria-pressed", "true");
      await page.keyboard.press("Enter");
      await expect(unreads).toHaveAttribute("aria-pressed", "false");
    });
  });

  // R9: outside Classic at 720 px and wider the block is not shown, cannot be focused and is not
  // in the accessibility tree.
  for (const [look, width] of [
    ["calm", 1100],
    ["focus", 1100],
    ["classic", 719],
    ["calm", 719],
    ["focus", 719],
  ] as const) {
    test(`R9: no quick links in ${look} ${scheme} at ${width} px`, async ({
      page,
    }) => {
      await open(page, look, scheme, width);
      const { block, rows } = parts(page);
      await expect(block).toBeHidden();
      await expect(rows).toHaveCount(6);
      const focusable = await rows.evaluateAll((buttons) =>
        buttons.filter((b) => {
          (b as HTMLElement).focus();
          return document.activeElement === b;
        }),
      );
      expect(focusable).toHaveLength(0);
      await expect(
        page.getByRole("navigation", { name: "Quick links" }),
      ).toHaveCount(0);
    });
  }
}

// Recorded, not asserted: the room the list keeps on a short window.
test("the list height in Classic at 720 by 560 px", async ({ page }, info) => {
  await open(page, "classic", "light", 720, 560);
  const heights = await page.evaluate(() => ({
    qlinks: document.querySelector(".qlinks")!.getBoundingClientRect().height,
    clist: document.querySelector(".clist")!.getBoundingClientRect().height,
  }));
  const line = JSON.stringify(heights);
  console.log(`MEASURE quick-links ${line}`);
  await info.attach("measurement", {
    body: line,
    contentType: "application/json",
  });
});

import { describe, expect, test } from "vitest";
import { computeMenuPosition } from "../../../src/components/Menu/menuPlace";

const viewport = { width: 1000, height: 800 };
const menu = { width: 200, height: 100 };

describe("computeMenuPosition (R23)", () => {
  test("below the anchor, right edge aligned (end)", () => {
    expect(
      computeMenuPosition({
        anchor: { left: 500, top: 100, right: 600, bottom: 130 },
        menu,
        viewport,
        align: "end",
      }),
    ).toEqual({ left: 400, top: 134 });
  });

  test("left edge aligned (start)", () => {
    expect(
      computeMenuPosition({
        anchor: { left: 500, top: 100, right: 600, bottom: 130 },
        menu,
        viewport,
        align: "start",
      }),
    ).toEqual({ left: 500, top: 134 });
  });

  test("flipped above when it does not fit below", () => {
    expect(
      computeMenuPosition({
        anchor: { left: 500, top: 700, right: 600, bottom: 730 },
        menu,
        viewport,
        align: "end",
      }),
    ).toEqual({ left: 400, top: 596 });
  });

  test("clamped 8 px from the left edge", () => {
    expect(
      computeMenuPosition({
        anchor: { left: 0, top: 100, right: 50, bottom: 130 },
        menu,
        viewport,
        align: "end",
      }).left,
    ).toBe(8);
  });

  test("clamped 8 px from the right edge", () => {
    expect(
      computeMenuPosition({
        anchor: { left: 950, top: 100, right: 1000, bottom: 130 },
        menu,
        viewport,
        align: "start",
      }).left,
    ).toBe(792);
  });

  test("higher than the window: top is at least 8", () => {
    expect(
      computeMenuPosition({
        anchor: { left: 500, top: 20, right: 600, bottom: 50 },
        menu: { width: 200, height: 900 },
        viewport,
        align: "end",
      }).top,
    ).toBe(8);
  });

  test("a zero rectangle gives top 4 and left 8", () => {
    expect(
      computeMenuPosition({
        anchor: { left: 0, top: 0, right: 0, bottom: 0 },
        menu,
        viewport,
        align: "end",
      }),
    ).toEqual({ left: 8, top: 4 });
  });

  test("the edge of the rule: it fits when top plus height is at most the height less 8", () => {
    const at = (bottom: number) =>
      computeMenuPosition({
        anchor: { left: 500, top: 600, right: 600, bottom },
        menu,
        viewport,
        align: "end",
      }).top;
    expect(at(688)).toBe(692);
    expect(at(689)).toBe(496);
  });
});

// TOKI-147 R6: the account menu opens beside the rail, its foot on the foot of the avatar.
describe("computeMenuPosition beside the anchor (TOKI-147 R6)", () => {
  const rail = (bottom: number) => ({
    left: 10,
    top: bottom - 48,
    right: 58,
    bottom,
  });
  const at = (bottom: number, height: number, viewportHeight: number) =>
    computeMenuPosition({
      anchor: rail(bottom),
      menu: { width: 220, height },
      viewport: { width: 1100, height: viewportHeight },
      align: "start",
      beside: true,
    });

  test("12 px right of the anchor, the foot on the anchor's foot", () => {
    expect(at(788, 400, 800)).toEqual({ left: 70, top: 388 });
  });

  test("a menu that would leave the top starts 8 px from it", () => {
    expect(at(408, 404, 420)).toEqual({ left: 70, top: 8 });
  });

  test("a foot below the window is pulled 8 px inside", () => {
    expect(at(808, 400, 800).top).toBe(392);
  });

  test("a menu that does not fit to the right stays 8 px inside the window", () => {
    expect(
      computeMenuPosition({
        anchor: rail(500),
        menu: { width: 220, height: 100 },
        viewport: { width: 250, height: 800 },
        align: "start",
        beside: true,
      }).left,
    ).toBe(22);
  });
});

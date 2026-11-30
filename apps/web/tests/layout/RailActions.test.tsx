// @vitest-environment jsdom
import { I18nProvider } from "@toki/i18n/react";
import { applyAppearance } from "@toki/ui-web";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  ListActionsProvider,
  useRegisterListActions,
  type ListAction,
} from "../../src/conversation-list/list-actions";
import { RailActions } from "../../src/layout/RailActions";

const root = () => document.documentElement;
let stop: () => void;
beforeEach(() => {
  stop = applyAppearance({
    look: "focus",
    scheme: "light",
    accent: "clay",
    density: "compact",
  });
});
afterEach(() => {
  stop();
  for (const name of ["look", "scheme", "accent", "density"])
    root().removeAttribute(`data-${name}`);
});

function Opener({ start }: { start: ListAction }) {
  useRegisterListActions({ startDirect: start });
  return null;
}
const mount = (start?: ListAction) =>
  render(
    <I18nProvider language="en">
      <ListActionsProvider>
        {start ? <Opener start={start} /> : null}
        <RailActions />
      </ListActionsProvider>
    </I18nProvider>,
  );
const plus = () => screen.getByRole("button", { name: "New message" });

describe("the plus (TOKI-147 R4)", () => {
  test("is disabled while the New message dialog is not available", async () => {
    mount();
    expect(plus()).toHaveAttribute("aria-disabled", "true");
    expect(plus()).toHaveAttribute("data-filled");
    await userEvent.click(plus());
  });

  test("opens the dialog and gives itself as the place for the focus to return to", async () => {
    const start = vi.fn<ListAction>();
    mount(start);
    expect(plus()).not.toHaveAttribute("aria-disabled");
    await userEvent.click(plus());
    expect(start).toHaveBeenCalledTimes(1);
    expect(start.mock.lastCall![0]!.returnFocusRef!.current).toBe(plus());
  });
});

describe("the light and dark button (TOKI-147 R4)", () => {
  test("is named for the scheme it changes to and draws the sun in both", async () => {
    mount();
    const button = screen.getByRole("button", { name: "Switch to dark" });
    const sun = button.innerHTML;
    await userEvent.click(button);
    expect(
      screen.getByRole("button", { name: "Switch to light" }).innerHTML,
    ).toBe(sun);
  });

  test("changes the scheme only: the look, the accent and the density stay", async () => {
    mount();
    await userEvent.click(
      screen.getByRole("button", { name: "Switch to dark" }),
    );
    expect(root()).toHaveAttribute("data-scheme", "dark");
    expect(root()).toHaveAttribute("data-look", "focus");
    expect(root()).toHaveAttribute("data-accent", "clay");
    expect(root()).toHaveAttribute("data-density", "compact");
    await userEvent.click(
      screen.getByRole("button", { name: "Switch to light" }),
    );
    expect(root()).toHaveAttribute("data-scheme", "light");
  });

  test("with no density none is set", async () => {
    stop = applyAppearance({ look: "calm", scheme: "light" });
    mount();
    await userEvent.click(
      screen.getByRole("button", { name: "Switch to dark" }),
    );
    expect(root()).not.toHaveAttribute("data-density");
  });

  test("follows a change of the scheme that it did not make", async () => {
    mount();
    act(() => root().setAttribute("data-scheme", "dark"));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Switch to light" }),
      ).toBeInTheDocument(),
    );
  });

  test("stores nothing", async () => {
    const set = vi.spyOn(Storage.prototype, "setItem");
    mount();
    await userEvent.click(
      screen.getByRole("button", { name: "Switch to dark" }),
    );
    expect(set).not.toHaveBeenCalled();
  });
});

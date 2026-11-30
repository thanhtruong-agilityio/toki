import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  ConversationList,
  type ConversationClassicHeader,
  type ConversationListProps,
} from "../../src/conversation-list";

afterEach(cleanup);

const header: ConversationClassicHeader = {
  findLabel: "Find it",
  name: "Acme Studio",
  online: true,
  onlineLabel: "Up",
  offlineLabel: "Down",
  composeLabel: "Write",
  onCompose: () => {},
};

// `null` draws the list with no `classicHeader` at all.
function view(
  classicHeader: ConversationClassicHeader | null = header,
  value = "all",
  onChange: (id: string) => void = () => {},
) {
  const props: ConversationListProps = {
    title: "Conversations",
    search: {
      value: "",
      label: "Search",
      placeholder: "Search",
      onChange: () => {},
    },
    filters: {
      label: "Filter",
      value,
      options: [
        { id: "all", label: "All" },
        { id: "unread", label: "Unread" },
      ],
      onChange,
    },
    groups: [],
    classicHeader: classicHeader ?? undefined,
  };
  return <ConversationList {...props} />;
}
const classes = (el: Element) =>
  Array.from(el.children).map((c) => c.getAttribute("class"));

describe("the Classic header (TOKI-149)", () => {
  test("R1: the row and the box come first, in this order", () => {
    const { container } = render(view());
    expect(classes(container)).toEqual([
      "ch clhead",
      "srch clsrch",
      "ch",
      "cfilter",
      "clist",
    ]);
    expect(classes(container.querySelector(".clhead")!)).toEqual([
      "wsname",
      "okdot",
      "grow",
      "ib sm",
      "ib sm",
    ]);
    const box = container.querySelector(".clsrch")!;
    expect(box.tagName).toBe("BUTTON");
    expect(box.querySelector("svg")).not.toBeNull();
    expect(box).toHaveTextContent("Find it");
    expect(box.querySelector(".t")).toBeNull();
  });

  test("without classicHeader nothing new is drawn", () => {
    const { container } = render(view(null));
    expect(classes(container)).toEqual(["ch", "cfilter", "clist"]);
  });

  test("R4: the name is a plain span; without it the dot and the buttons stay", () => {
    const { container, rerender } = render(view());
    const name = container.querySelector(".wsname")!;
    expect(name.tagName).toBe("SPAN");
    expect(name).toHaveTextContent("Acme Studio");
    expect(name.querySelector("svg, button, a")).toBeNull();
    rerender(view({ ...header, name: undefined }));
    expect(container.querySelector(".wsname")).toBeNull();
    expect(screen.getByRole("img", { name: "Up" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Write" })).toBeTruthy();
  });

  test("R5: the labels come from the props", () => {
    render(view());
    for (const name of ["Filter", "Write", "Find it"])
      expect(screen.getByRole("button", { name })).toBeTruthy();
  });

  test("R6: compose needs its action and its label; the filter and the box are always there", () => {
    const { rerender } = render(view({ findLabel: "Find it" }));
    expect(screen.queryByRole("button", { name: "Write" })).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Find it" })).toBeTruthy();
    rerender(view({ ...header, onCompose: undefined }));
    expect(screen.queryByRole("button", { name: "Write" })).toBeNull();
    rerender(view({ ...header, composeLabel: undefined }));
    expect(screen.queryByRole("button", { name: "Write" })).toBeNull();
  });

  test("R12: compose passes the press on", async () => {
    const onCompose = vi.fn();
    render(view({ ...header, onCompose }));
    await userEvent.click(screen.getByRole("button", { name: "Write" }));
    expect(onCompose).toHaveBeenCalledTimes(1);
  });

  test("R11: the menu marks the current choice, reports a choice and follows the value", async () => {
    const onChange = vi.fn();
    const { rerender } = render(view(header, "all", onChange));
    const button = screen.getByRole("button", { name: "Filter" });
    expect(button).toHaveAttribute("aria-haspopup", "menu");
    expect(button).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menu", { name: "Filter" })).toBeTruthy();
    const radio = (name: string) => screen.getByRole("menuitemradio", { name });
    expect(radio("All")).toHaveAttribute("aria-checked", "true");
    await userEvent.click(radio("Unread"));
    expect(onChange).toHaveBeenCalledWith("unread");
    expect(screen.queryByRole("menu")).toBeNull();
    rerender(view(header, "unread", onChange));
    await userEvent.click(button);
    expect(radio("Unread")).toHaveAttribute("aria-checked", "true");
    expect(radio("All")).toHaveAttribute("aria-checked", "false");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  test("R13: a click, Enter and Space on the box put the focus in the name search field", async () => {
    render(view());
    const box = screen.getByRole("button", { name: "Find it" });
    const field = screen.getByRole("searchbox");
    await userEvent.click(box);
    expect(document.activeElement).toBe(field);
    for (const key of ["{Enter}", " "]) {
      box.focus();
      await userEvent.keyboard(key);
      expect(document.activeElement).toBe(field);
    }
  });

  test("R14: the dot is an image named by its state, hollow when offline", () => {
    const { rerender } = render(view());
    expect(screen.getByRole("img", { name: "Up" })).toHaveClass("okdot");
    expect(screen.getByRole("img", { name: "Up" })).not.toHaveClass("off");
    rerender(view({ ...header, online: false }));
    expect(screen.getByRole("img", { name: "Down" })).toHaveClass(
      "okdot",
      "off",
    );
  });
});

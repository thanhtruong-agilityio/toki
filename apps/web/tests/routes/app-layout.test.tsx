// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { I18nProvider } from "@toki/i18n/react";
import type { Language } from "@toki/i18n";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { markSignedIn } from "@toki/client-core";
import { setPlatform } from "@toki/platform";
import { createWebPlatform } from "@toki/platform/web";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { routeTree } from "../../src/router";
import type { Role, SectionRow } from "../../src/layout/sections";
import { fakeDevice } from "../support/pane-harness";
import { AppShellRoute } from "../../src/routes/app-layout";
import { setAuthServices } from "../../src/auth/services";
import { clock } from "../../src/clock";
import { timers } from "../../src/client";
import {
  channel,
  ME,
  useFakeStore,
  workspaceBody,
} from "../support/conversation-store";
import {
  createFakeCalls,
  createFakeEmergency,
  createFakeInvitation,
  user,
} from "../support/auth-harness";

vi.mock("../../src/client", async () =>
  (await import("../support/conversation-store")).clientModule(),
);

// R42: the app opens at `/` only with a session. The stub answers `GET /auth/session` with a signed-in
// person, and the state is the one the guard reads.
beforeEach(async () => {
  fakeDevice();
  // The store holds the workspace of the signed-in person, so the layout route does not load it again.
  await useFakeStore(
    workspaceBody([channel("gen", "general", { isGeneral: true })]),
  ).loadNow();
  const calls = createFakeCalls();
  setAuthServices({
    calls,
    emergency: createFakeEmergency(),
    invitation: createFakeInvitation(),
    resetConversations: () => {},
    clock,
    timers,
  });
  // The account menu listens to the other tabs through the platform (TOKI-099 R12).
  setPlatform(createWebPlatform());
  markSignedIn({ ...user, id: ME });
});

async function mount(language: Language, path = "/") {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await act(async () => {
    render(
      <I18nProvider language={language}>
        <RouterProvider router={router} />
      </I18nProvider>,
    );
  });
  await screen.findByTestId("shell");
  return router;
}

describe("the layout route in English (R30, R31)", () => {
  test("shows the shell around the page, with the landmark named Main", async () => {
    const router = await mount("en");
    const shell = screen.getByTestId("shell");
    expect(shell).toHaveAttribute("data-section", "home");
    expect(
      screen.getByRole("navigation", { name: "Main" }),
    ).toHaveAccessibleName("Main");
    // `/` draws no page of its own: on this wide window it replaces itself with #general (R23).
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.queryByTestId("app-root")).toBeNull();
    await waitFor(() => expect(router.state.location.pathname).toBe("/c/gen"));
  });

  // TOKI-147 R1 to R3, R10: the rail's rows; jsdom applies no CSS, so the bottom bar's tab is in
  // the tree too.
  test("the rail's rows for a Member: Home works, the rest is disabled", async () => {
    await mount("en");
    const nav = screen.getByRole("navigation", { name: "Main" });
    const rail = [...nav.querySelectorAll<HTMLElement>(".nav-items .ni")];
    expect(rail.map((item) => item.textContent)).toEqual([
      "Home",
      "DMs",
      "Activity",
      "Files",
      "Later",
      "Tasks",
      "Calendar",
      "More",
    ]);
    expect(rail[0]).toHaveAttribute("aria-current", "page");
    expect(rail[0]).toHaveAttribute("href", "/");
    expect(rail[0]).not.toHaveAttribute("aria-disabled");
    for (const item of rail.slice(1)) {
      expect(item.tagName, item.textContent!).toBe("BUTTON");
      expect(item).toHaveAttribute("aria-disabled", "true");
    }
    expect(nav.querySelectorAll("a.nt")).toHaveLength(1);
    expect(nav.querySelector('[data-id="admin"]')).toBeNull();
    expect(nav.querySelector('[data-id="preferences"]')).toBeNull();
  });

  test.each(["files", "dms", "more"])(
    "a press on %s changes neither the address nor the page (TOKI-147 R2)",
    async (id) => {
      const router = await mount("en", "/prefs");
      const spy = vi.spyOn(router, "navigate");
      await userEvent.click(
        document.querySelector<HTMLElement>(`.ni[data-id="${id}"]`)!,
      );
      expect(spy).not.toHaveBeenCalled();
      expect(router.state.location.pathname).toBe("/prefs");
    },
  );

  test("/prefs still opens the Preferences page (TOKI-147 R10)", async () => {
    await mount("en", "/prefs");
    expect(
      screen.getByRole("heading", { level: 1, name: "Preferences" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("shell")).toHaveAttribute(
      "data-section",
      "preferences",
    );
  });

  test("the card's avatar says Active (TOKI-147 R5)", async () => {
    await mount("en");
    const card = document.querySelector<HTMLElement>("button.ucard")!;
    const dot = card.querySelector(".pd")!;
    expect(dot).toHaveAttribute("aria-label", "Active");
    expect(dot.className).toBe("pd");
  });

  test("the rail ends with the New message and light or dark buttons (TOKI-147 R4)", async () => {
    await mount("en");
    expect(
      [...document.querySelectorAll(".nav-foot button")].map((b) =>
        b.getAttribute("aria-label"),
      ),
    ).toEqual(["New message", "Switch to dark"]);
  });

  test("gives the shell the conversation list, the workspace and no panel (R24), and the card of the signed-in person (TOKI-099 R1)", async () => {
    await mount("en");
    expect(document.querySelector("aside.convs div.clist")).not.toBeNull();
    expect(document.querySelector(".ws .wsn")).toHaveTextContent("Acme");
    expect(document.querySelector(".side")).toBeNull();
    expect(document.querySelectorAll(".usercard")).toHaveLength(1);
  });

  test("a plain click on Home on a narrow window goes through the router to `/`", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 719px)",
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    const router = await mount("en", "/c/gen");
    const spy = vi.spyOn(router, "navigate");
    await userEvent.click(
      screen.getByRole("navigation", { name: "Main" }).querySelector("a.ni")!,
    );
    expect(spy).toHaveBeenCalledWith({ to: "/" });
    vi.unstubAllGlobals();
  });
});

describe("the layout route in Vietnamese (R31)", () => {
  test("names the landmark and the item in Vietnamese", async () => {
    await mount("vi");
    expect(
      screen.getByRole("navigation", { name: "Điều hướng chính" }),
    ).toHaveAccessibleName("Điều hướng chính");
    const nav = screen.getByRole("navigation", { name: "Điều hướng chính" });
    expect(nav.querySelector("a.ni")).toHaveTextContent("Trang chủ");
    expect(nav.querySelector("a.nt")).toHaveTextContent("Trang chủ");
  });
});

describe("the layout route for a Member and for an Admin (R36)", () => {
  // The rail takes Home and Admin from the list it is given; its other rows are fixed (TOKI-147 R1).
  const rows: SectionRow[] = [
    row("home"),
    { ...row("admin"), roles: ["admin"] },
  ];
  function row(id: string): SectionRow {
    return {
      id,
      icon: "home",
      labelKey: "nav.home",
      to: `/${id}`,
      match: () => false,
      tab: true,
    };
  }
  async function mountWith(role: Role | undefined) {
    const root = createRootRoute({
      component: () => <AppShellRoute role={role} rows={rows} />,
    });
    const router = createRouter({
      routeTree: root,
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    await act(async () => {
      render(
        <I18nProvider language="en">
          <RouterProvider router={router} />
        </I18nProvider>,
      );
    });
    await screen.findByTestId("shell");
  }
  const links = () =>
    [...document.querySelectorAll<HTMLElement>("a.ni")].map(
      (a) => a.dataset.id,
    );

  test("a Member sees no Admin item", async () => {
    await mountWith("member");
    expect(links()).toEqual(["home"]);
    expect(document.querySelector('[data-id="admin"]')).toBeNull();
  });

  test("an Admin sees the Admin item", async () => {
    await mountWith("admin");
    expect(links()).toEqual(["home", "admin"]);
  });

  test("with no known role the rows with a role are not drawn", async () => {
    await mountWith(undefined);
    expect(links()).toEqual(["home"]);
  });
});

describe("the role of the shell comes from the session (TOKI-025 R2)", () => {
  test("a signed-in Admin sees the Admin entry without a role prop", async () => {
    markSignedIn({ ...user, role: "admin" });
    await mount("en");
    const links = [
      ...screen
        .getByRole("navigation", { name: "Main" })
        .querySelectorAll<HTMLElement>("a.ni"),
    ];
    expect(links.map((a) => a.textContent)).toEqual(["Home", "Admin"]);
    expect(document.querySelector('a.ni[data-id="admin"]')).toHaveAttribute(
      "href",
      "/admin",
    );
  });

  // TOKI-147 R3.
  test("on the Admin page the Admin item is the current one", async () => {
    markSignedIn({ ...user, role: "admin" });
    await mount("en", "/admin");
    expect(document.querySelector('a.ni[data-id="admin"]')).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      document.querySelectorAll('.nav-items [aria-current="page"]'),
    ).toHaveLength(1);
  });

  test("a signed-in Member does not", async () => {
    markSignedIn({ ...user, role: "member" });
    await mount("en");
    expect(document.querySelector('a.ni[data-id="admin"]')).toBeNull();
  });
});

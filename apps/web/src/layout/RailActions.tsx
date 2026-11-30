import { useTranslation } from "@toki/i18n/react";
import {
  applyAppearance,
  Icon,
  type Accent,
  type Density,
  type Look,
} from "@toki/ui-web";
import { useRef, useSyncExternalStore } from "react";
import { useListActions } from "../conversation-list/list-actions";

const root = () => document.documentElement;
const attribute = (name: string) => root().getAttribute(name) ?? undefined;

// The scheme of the page is read from the root element, so the button's name also follows the device
// while the person has chosen nothing.
function subscribeScheme(changed: () => void): () => void {
  const observer = new MutationObserver(changed);
  observer.observe(root(), {
    attributes: true,
    attributeFilter: ["data-scheme"],
  });
  return () => observer.disconnect();
}
const readScheme = () => attribute("data-scheme");

// The two buttons at the foot of the rail (TOKI-147 R4): New message, and light or dark. The chosen
// scheme stays in the open page and is not stored, so a reload follows the default again.
export function RailActions() {
  const { t } = useTranslation();
  const { startDirect } = useListActions();
  const plusRef = useRef<HTMLButtonElement>(null);
  const next =
    useSyncExternalStore(subscribeScheme, readScheme) === "dark"
      ? "light"
      : "dark";
  // `applyAppearance` sets all four attributes: the look, the accent and the density go in as they
  // are, so that only the scheme changes.
  const change = () => {
    applyAppearance({
      look: attribute("data-look") as Look,
      scheme: next,
      accent: attribute("data-accent") as Accent | undefined,
      density: attribute("data-density") as Density | undefined,
    });
  };
  return (
    <>
      <button
        ref={plusRef}
        type="button"
        data-filled=""
        aria-label={t("nav.newMessage")}
        aria-disabled={startDirect ? undefined : true}
        onClick={() => startDirect?.({ returnFocusRef: plusRef })}
      >
        <Icon name="plus" />
      </button>
      <button
        type="button"
        aria-label={t(next === "light" ? "nav.toLight" : "nav.toDark")}
        onClick={change}
      >
        <Icon name="sun" />
      </button>
    </>
  );
}

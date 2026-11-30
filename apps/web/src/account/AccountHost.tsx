import { useRouter } from "@tanstack/react-router";
import { getSessionState } from "@toki/client-core";
import { useTranslation } from "@toki/i18n/react";
import { getPlatform } from "@toki/platform";
import type { IconName, MenuTriggerMenuProps } from "@toki/ui-web";
import { useEffect, useState } from "react";
import { AccountMenu } from "./AccountMenu";
import { useRegisterAccountEntry, type AccountItem } from "./account-entries";
import { SettingsDialog } from "./SettingsDialog";
import { endLocalSession, useSigningOut, useSignOut } from "./sign-out";

// An item of a feature that is not built yet: drawn, and not pressable (TOKI-147 R6).
const notBuilt = (label: string, icon: IconName): AccountItem => ({
  label,
  icon,
  disabled: true,
  onSelect: () => {},
});

// Rendered as a child of `AppShell`, so inside its toast provider: the sign-out
// toast and the offline explanation need one, and a second provider would add a
// second live region that the shell does not anchor. It registers the entries of
// the menu (R4; TOKI-147 R6), listens for the signal of other tabs (R12) and
// draws the menu (R5) and the Settings dialog.
export function AccountHost({
  menuProps,
}: {
  menuProps: MenuTriggerMenuProps<HTMLButtonElement>;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const signOut = useSignOut();
  const signingOut = useSigningOut();

  const [settingsOpen, setSettingsOpen] = useState(false);

  useRegisterAccountEntry("focus", {
    id: "focus",
    heading: t("account.focus.heading"),
    items: (["m25", "m50", "h1", "h2", "until"] as const).map((length) =>
      notBuilt(t(`account.focus.${length}`), "timer"),
    ),
  });
  useRegisterAccountEntry("pause", {
    id: "pause",
    heading: t("account.pause.heading"),
    items: (["m30", "h1", "h2", "tomorrow", "custom"] as const).map((length) =>
      notBuilt(t(`account.pause.${length}`), "bell-off"),
    ),
  });
  useRegisterAccountEntry("settings", {
    label: t("account.entry.settings"),
    icon: "gear",
    onSelect: () => setSettingsOpen(true),
  });
  useRegisterAccountEntry("signOut", {
    label: t("account.entry.signOut"),
    disabled: signingOut,
    onSelect: () => {
      void signOut();
    },
  });

  // R12: while this tab is signed in, a `signedOut` message of another tab
  // ends this tab's session with no request to the server.
  useEffect(
    () =>
      getPlatform().tabs.subscribe((message) => {
        if (message.type !== "signedOut") return;
        if (getSessionState().status !== "signedIn") return;
        endLocalSession(router);
      }),
    [router],
  );

  return (
    <>
      <AccountMenu menuProps={menuProps} />
      {/* The focus goes back to the card, whose menu opened the dialog (TOKI-147 R7). */}
      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        returnFocusRef={menuProps.anchorRef}
      />
    </>
  );
}

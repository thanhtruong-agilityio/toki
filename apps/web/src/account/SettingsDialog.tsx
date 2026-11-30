import { useTranslation } from "@toki/i18n/react";
import { Avatar, Button, Field, Modal, Select } from "@toki/ui-web";
import { useState, type RefObject } from "react";
import { personHue } from "../people/person-hue";
import { useSession } from "../useSession";
import { SignedInDevices } from "./SignedInDevices";
import "./settings.css";

// The parts of Settings in their order (TOKI-147 R7).
const parts = [
  "profile",
  "notifications",
  "availability",
  "vips",
  "sidebar",
  "appearance",
  "media",
  "language",
  "accessibility",
  "markRead",
  "search",
  "audioVideo",
  "advanced",
] as const;
type Part = (typeof parts)[number];
// The parts that have something to show; the others are disabled until their own work builds them.
type Built = Extract<Part, "profile" | "advanced">;
const isBuilt = (part: Part): part is Built =>
  part === "profile" || part === "advanced";

// The Settings dialog (TOKI-147 R7 to R9). It takes the place of the Preferences entry of the
// account menu; the page at `/prefs` stays until the choices move here.
export function SettingsDialog({
  open,
  onClose,
  returnFocusRef,
}: {
  open: boolean;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      open={open}
      onRequestClose={onClose}
      returnFocusRef={returnFocusRef}
      title={t("settings.title")}
      closeLabel={t("common.close")}
      className="settings"
    >
      {/* Mounted only while the dialog is open, so it opens on Profile & status each time. */}
      <SettingsBody />
    </Modal>
  );
}

function SettingsBody() {
  const { t } = useTranslation();
  const [current, setCurrent] = useState<Built>("profile");
  return (
    <div className="set-body">
      <nav className="set-nav" aria-label={t("settings.partsLabel")}>
        {parts.map((part) => (
          <button
            key={part}
            type="button"
            aria-current={part === current ? "true" : undefined}
            aria-disabled={isBuilt(part) ? undefined : true}
            onClick={() => {
              if (isBuilt(part)) setCurrent(part);
            }}
          >
            {t(`settings.part.${part}`)}
          </button>
        ))}
      </nav>
      <div className="set-pane">
        {current === "advanced" ? <SignedInDevices /> : <Profile />}
      </div>
    </div>
  );
}

// Profile & status (R8): what the app knows about the person, and nothing else. Every control is
// disabled and no request is sent.
function Profile() {
  const { t } = useTranslation();
  const session = useSession();
  if (session.status !== "signedIn") return null;
  const { user } = session;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const avatar = (
    <Avatar name={user.displayName} hue={personHue(user.id)} size={48} />
  );
  return (
    <>
      <div className="set-who">
        {avatar}
        <div className="set-name">
          <strong>{user.displayName}</strong>
          <span>{user.email}</span>
        </div>
      </div>
      <fieldset className="set-profile">
        <legend>{t("settings.profile.title")}</legend>
        <div className="set-photo">
          {avatar}
          <Button disabled>{t("settings.profile.upload")}</Button>
        </div>
        <Field
          label={t("settings.profile.displayName")}
          value={user.displayName}
          readOnly
          disabled
        />
        <Field label={t("settings.profile.fullName")} disabled />
        <Field label={t("settings.profile.jobTitle")} disabled />
        <Field label={t("settings.profile.pronouns")} disabled />
        <Field label={t("settings.profile.phone")} disabled />
        <Select
          label={t("settings.profile.timeZone")}
          options={[{ value: timeZone, label: timeZone }]}
          defaultValue={timeZone}
          fullWidth
          disabled
        />
        <div className="set-save">
          <Button variant="primary" disabled>
            {t("settings.profile.save")}
          </Button>
        </div>
      </fieldset>
    </>
  );
}

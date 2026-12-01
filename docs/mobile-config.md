# Mobile configuration

The list of the accounts, store identifiers and secrets the phone app needs, the values that must come from outside, and the rules for keeping its secrets. The web and server values are in [`docs/environment-config.md`](environment-config.md); the phone app's values are here because they are read by build jobs and by people, never from `.env`. Spec: [`docs/specs/2026-11-30-mobile-config-design.md`](specs/2026-11-30-mobile-config-design.md) (TOKI-152).

This document names secrets and the places that hold them, never a value.

## Adding a value

The ticket that needs a new mobile value adds its row to the inventory below, and to the external values list when someone must supply it, in its own pull request, as `docs/environment-config.md` does for variables. The push ticket also adds the server variables for sending push to `docs/environment-config.md`.

## Inventory

Columns:

- **Name**: the GitHub secret or variable name for a value that CI reads; a plain description for a value that only a person uses.
- **Read by**: the iOS build job, the Android build job, the app config, a person, or "the server (push ticket)".
- **First needed by**: MOB-06 (mobile CI), the first store upload, or the push ticket.
- **Secret**: `yes` means the value is never written in a committed file, a ticket, a pull request, a log or a chat.
- **Kept in**: the GitHub environment `mobile-signing` (secret), a GitHub repository variable (not secret), `app.config.ts` (not secret), the team's password manager, or the store console.
- **Replaceable**: `no` once an app is published under the value; otherwise what replacing it costs.
- **Owner**: Huy Nguyen (product owner), or a role.

### Store identifiers

| Name | Purpose | Read by | First needed by | Secret | Kept in | Replaceable | Owner |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| iOS bundle identifier | Identifies the app in the App Store. Placeholder `dev.toki.mobile` until the final id is chosen | the app config | the first store upload | no | `app.config.ts` | no, once published | Huy Nguyen (product owner) |
| Android package name | Identifies the app in Google Play. Placeholder `dev.toki.mobile` until the final name is chosen | the app config | the first store upload | no | `app.config.ts` | no, once published | Huy Nguyen (product owner) |

### Developer accounts

| Name | Purpose | Read by | First needed by | Secret | Kept in | Replaceable | Owner |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| Apple Developer Program account | Issues the iOS certificate and profile and publishes to the App Store. An organization account | a person | MOB-06 | yes (sign-in) | the team's password manager | yes, by transferring the app to another account | Huy Nguyen (product owner) |
| Google Play Console account | Publishes to Google Play. An organization account | a person | the first store upload | yes (sign-in) | the team's password manager | yes, by transferring the app to another account | Huy Nguyen (product owner) |

### iOS signing

The distribution certificate and the provisioning profile expire one year after they are created. The product owner renews them and updates the secrets in `mobile-signing` before that date.

| Name | Purpose | Read by | First needed by | Secret | Kept in | Replaceable | Owner |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| `APPLE_TEAM_ID` | Team of the Apple Developer Program account | the iOS build job | MOB-06 | no | a GitHub repository variable | with the account | Huy Nguyen (product owner) |
| `IOS_DIST_CERT_P12_BASE64` | Distribution certificate with its private key, as base64 text | the iOS build job | MOB-06 | yes | `mobile-signing` | yes: revoke it and issue a new one | Huy Nguyen (product owner) |
| `IOS_DIST_CERT_PASSWORD` | Password of that certificate file | the iOS build job | MOB-06 | yes | `mobile-signing` | yes: with the certificate | Huy Nguyen (product owner) |
| `IOS_PROVISIONING_PROFILE_BASE64` | Provisioning profile of the app, as base64 text | the iOS build job | MOB-06 | yes | `mobile-signing` | yes: regenerate it in the Apple account | Huy Nguyen (product owner) |

### Android signing

The key in CI is an upload key. Google holds the app signing key through Play App Signing, so a lost upload key is reset by Google and does not end the app's listing.

| Name | Purpose | Read by | First needed by | Secret | Kept in | Replaceable | Owner |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| `ANDROID_UPLOAD_KEYSTORE_BASE64` | Upload keystore, as base64 text | the Android build job | MOB-06 | yes | `mobile-signing` | yes, through a Play App Signing upload key reset | Huy Nguyen (product owner) |
| `ANDROID_UPLOAD_KEYSTORE_PASSWORD` | Password of the keystore | the Android build job | MOB-06 | yes | `mobile-signing` | yes: with the keystore | Huy Nguyen (product owner) |
| `ANDROID_UPLOAD_KEY_ALIAS` | Alias of the upload key in the keystore | the Android build job | MOB-06 | yes | `mobile-signing` | yes: with the keystore | Huy Nguyen (product owner) |
| `ANDROID_UPLOAD_KEY_PASSWORD` | Password of the upload key | the Android build job | MOB-06 | yes | `mobile-signing` | yes: with the keystore | Huy Nguyen (product owner) |

### Push

These have no variable name yet: the push ticket decides the names and adds the server variables to `docs/environment-config.md`. It also decides whether the Android build reads the Firebase app config, and adds its place then.

| Name | Purpose | Read by | First needed by | Secret | Kept in | Replaceable | Owner |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| APNs authentication key | Lets the server send push to iOS | the server (push ticket) | the push ticket | yes | the team's password manager until then | yes: revoke it and create a new one | Huy Nguyen (product owner) |
| Firebase project and its Android app config | Lets the server send push to Android. The app config is not secret; the service account is | the server (push ticket) | the push ticket | the app config no; the service account yes | the team's password manager until then | yes: create a new service account or project key | Huy Nguyen (product owner) |

## External values

Values that someone must supply before they can be used.

| Value needed | Owner | Status | Needed before |
| :-- | :-- | :-- | :-- |
| Final iOS bundle identifier and Android package name, under a reverse domain the publisher owns | Huy Nguyen (product owner) | open | the first store upload |
| Apple Developer Program organization account (needs a D-U-N-S number) | Huy Nguyen (product owner) | open | MOB-06 |
| Google Play Console organization account | Huy Nguyen (product owner) | open | the first store upload |
| iOS distribution certificate and provisioning profile | Huy Nguyen (product owner) | open | MOB-06 |
| Android upload keystore | Huy Nguyen (product owner) | open | MOB-06 |
| Push credentials: the APNs authentication key and the Firebase project | Huy Nguyen (product owner) | open | the push ticket |
| Backup holder of the keystore and the other secrets in the password manager (one person, named by the product owner) | Huy Nguyen (product owner) | open | MOB-06 |

## How mobile secrets are kept

- Every secret that a CI build job reads is kept in the GitHub environment `mobile-signing`. MOB-06 limits that environment to the default branch and names it only in the jobs that sign a build, so a pull request build cannot read it.
- The account sign-ins and the push credentials, which no CI job reads yet, are kept in the team's password manager.
- Each file secret (certificate, profile, keystore) is stored in `mobile-signing` as base64 text. The original file and its password are also kept in the team's password manager, readable only by the product owner and one backup holder whom the product owner names in the external values list.
- No secret is written in a committed file, a ticket, a pull request, a log or a chat.

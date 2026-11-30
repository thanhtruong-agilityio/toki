// Lists the namespace files of this language (R13). A new namespace is added here and in en/index.ts.
import type { Catalog } from "../../catalog";
import { account } from "./account";
import { admin } from "./admin";
import { archive } from "./archive";
import { browse } from "./browse";
import { common } from "./common";
import { conversation } from "./conversation";
import { conversationList } from "./conversationList";
import { createChannel } from "./createChannel";
import { emergency } from "./emergency";
import { join } from "./join";
import { mail } from "./mail";
import { membership } from "./membership";
import { nav } from "./nav";
import { picker } from "./picker";
import { sessionEnded } from "./sessionEnded";
import { settings } from "./settings";
import { signIn } from "./signIn";

export const vi: Catalog = {
  account,
  admin,
  archive,
  browse,
  common,
  conversation,
  conversationList,
  createChannel,
  emergency,
  join,
  mail,
  membership,
  nav,
  picker,
  sessionEnded,
  settings,
  signIn,
};

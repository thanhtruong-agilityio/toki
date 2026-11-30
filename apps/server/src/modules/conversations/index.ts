// The public surface of this module (R18). No table is exported from here:
// other modules reach conversations and members through these functions.
export { buildDmKey, type DmKey } from "./dm-key.js";
export {
  getConversationFacts,
  isConversationMember,
  listConversationIdsOfUser,
  listMemberIds,
  readConversationForEvents,
} from "./facts.js";
export type { ConversationForEvents } from "./facts.js";
export {
  addMemberToGeneral,
  createGeneralChannel,
  getGeneralConversationId,
  listGeneralMemberJoins,
} from "./general.js";
export { listConversationSummaries } from "./summaries.js";
export type { ConversationSummary, ListLastMessageTimes } from "./summaries.js";
export { channelRoutes } from "./channel-routes.js";
export type { ChannelDepsInput } from "./deps.js";
export { directRoutes } from "./direct-routes.js";
export type { DirectDeps } from "./deps.js";
export type { GetAccountsByIds } from "./deps.js";
export { createRecordChange } from "./changes.js";
export { lockConversation } from "./lock.js";
export type {
  Change,
  ChangeHandler,
  ConversationChange,
  HandlerResult,
  MemberStatusChange,
  RecordChange,
} from "./changes.js";

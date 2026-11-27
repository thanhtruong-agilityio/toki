// What a send tells the handlers about the mentions of a message. The shape of
// TOKI-050 R3; that ticket adds the schema and fills it.
export type MentionDelta = {
  mentions: { userIds: string[]; channel: boolean };
  added: string[];
  removed: string[];
  channelAdded: boolean;
  channelRemoved: boolean;
};

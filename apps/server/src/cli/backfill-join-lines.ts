// The command `backfill:join-lines` (TOKI-037 R26): writes the "joined" line of
// the people who joined #general before the line was written. Run once after the
// build that writes the lines is deployed; a second run adds nothing.
//
// Exit codes: 0 done; 1 a bad configuration or a failure; 2 a wrong call. A
// failure prints the code of the error and no value.
import { ConfigError, loadProcessConfig } from "../config.js";
import { createDb } from "../db/client.js";
import { backfillGeneralJoinLines } from "../modules/messages/index.js";
import { listWorkspaceIds } from "../modules/workspace/index.js";

function codeOf(error: unknown): string {
  for (let e: unknown = error; e instanceof Error; e = e.cause) {
    const { code } = e as Error & { code?: unknown };
    if (typeof code === "string") return code;
  }
  return error instanceof Error ? error.name : "error";
}

async function main(args: string[]): Promise<number> {
  if (args.length !== 0) {
    process.stderr.write("usage: backfill:join-lines (no argument)\n");
    return 2;
  }
  let url: string;
  try {
    url = loadProcessConfig(["database"]).database.url;
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    for (const name of error.names) {
      process.stderr.write(`${name} is missing or invalid\n`);
    }
    return 1;
  }
  const { db, close } = createDb(url);
  try {
    let added = 0;
    for (const workspaceId of await listWorkspaceIds(db)) {
      added += await backfillGeneralJoinLines(db, { workspaceId });
    }
    process.stdout.write(`Added ${added} joined lines.\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`The backfill failed (${codeOf(error)}).\n`);
    return 1;
  } finally {
    await close();
  }
}

process.exitCode = await main(process.argv.slice(2));

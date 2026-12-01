import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { devServerUrl } from "./server-address";

// The development-only screen of the server check (TOKI-156, R11): it shows the
// address of the local server, calls GET /healthz there with a timeout of 5
// seconds, and shows `ok` with the time taken, or the error.

const TIMEOUT_MS = 5000;

type Answer =
  | { state: "waiting" }
  | { state: "ok"; ms: number }
  | { state: "error"; text: string };

export function ServerCheckScreen() {
  const url = devServerUrl();
  const [answer, setAnswer] = useState<Answer>({ state: "waiting" });

  useEffect(() => {
    if (url === null) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const started = Date.now();
    fetch(`${url}/healthz`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        setAnswer({ state: "ok", ms: Date.now() - started });
      })
      .catch((error: unknown) => {
        const text = controller.signal.aborted
          ? `no answer within ${TIMEOUT_MS / 1000} seconds`
          : error instanceof Error
            ? error.message
            : String(error);
        setAnswer({ state: "error", text });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url]);

  const onLocalhost =
    url !== null && /\/\/(localhost|127\.0\.0\.1)[:/]/.test(url);

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.title}>Server check</Text>
      <Text testID="server-address">
        Address: {url ?? "none (release build)"}
      </Text>
      {answer.state === "waiting" ? <Text>Calling /healthz...</Text> : null}
      {answer.state === "ok" ? (
        <Text testID="server-result">ok ({answer.ms} ms)</Text>
      ) : null}
      {answer.state === "error" ? (
        <>
          <Text testID="server-result">error: {answer.text}</Text>
          {onLocalhost ? (
            <Text>
              The address is this device itself. On the Android emulator run
              `adb reverse tcp:3000 tcp:3000` and open this screen again.
            </Text>
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 16, paddingTop: 56, gap: 8 },
  title: { fontSize: 24, fontWeight: "600" },
});

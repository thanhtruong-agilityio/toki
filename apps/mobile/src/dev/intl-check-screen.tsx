import { useMemo } from "react";
import { Platform, ScrollView, StyleSheet, Text } from "react-native";
import expected from "./intl-expected.json";
import { INTL_CASES } from "./intl-cases";
import {
  compareCases,
  recordOnlyResults,
  runAllCases,
  type CaseResult,
} from "./run-cases";

// The development-only screen of the Intl check (TOKI-151, R10, R11): it runs
// every case on this engine, compares each result with the one Node wrote, and
// logs one JSON line for the record in docs/mobile-intl-check.md.

function hermesVersion(): string | null {
  const hermes = (
    globalThis as {
      HermesInternal?: {
        getRuntimeProperties?: () => Record<string, string>;
      };
    }
  ).HermesInternal;
  return hermes?.getRuntimeProperties?.()["OSS Release Version"] ?? null;
}

const show = (result: CaseResult | null) => JSON.stringify(result);

export function IntlCheckScreen() {
  const report = useMemo(() => {
    const actual = runAllCases();
    const { total, differences } = compareCases(expected, actual);
    const failing = differences.filter((d) => !d.recordOnly);
    const recordOnly = recordOnlyResults(actual);
    console.log(
      JSON.stringify({
        intlCheck: {
          platform: Platform.OS,
          osVersion: Platform.Version,
          hermes: hermesVersion(),
          cases: total,
          failing: failing.map((d) => d.id),
          recordOnly,
        },
      }),
    );
    return { total, failing, recordOnly };
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.title}>Intl check</Text>
      <Text testID="intl-summary">
        {INTL_CASES.length} cases, {report.total - report.failing.length} match,{" "}
        {report.failing.length} differ
      </Text>
      {report.failing.map((d) => (
        <Text key={d.id} style={styles.difference}>
          {d.id}
          {"\n"}expected {show(d.expected)}
          {"\n"}actual {show(d.actual)}
        </Text>
      ))}
      <Text style={styles.heading}>Record only (not counted)</Text>
      {Object.entries(report.recordOnly).map(([id, result]) => (
        <Text key={id}>
          {id} {show(result)}
        </Text>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 16, paddingTop: 56, gap: 8 },
  title: { fontSize: 24, fontWeight: "600" },
  heading: { fontSize: 16, fontWeight: "600", marginTop: 12 },
  difference: { fontFamily: "monospace", fontSize: 12 },
});

// Proof of the mobile boundaries (TOKI-153, R1 to R13): the phone app imports
// no web code, the portable packages, the interface files of platform, ui-web
// and apps/web import no react-native or Expo package, nothing but apps/mobile
// imports the native build of platform, and ui-native reaches device features
// only through platform. The code is made up and linted through the real
// eslint.config.js on paths under each package, so a removed or narrowed
// block fails here.
// Run: node --test tools/lint-rules/mobile-boundary.test.mjs
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const eslint = new ESLint({ cwd: root });

const IMPORT_RULE = "@typescript-eslint/no-restricted-imports";
const SYNTAX_RULE = "no-restricted-syntax";
const BOUNDARY_RULES = new Set([IMPORT_RULE, SYNTAX_RULE]);

async function lint(code, file) {
  const [result] = await eslint.lintText(code, {
    filePath: path.join(root, file),
  });
  return result.messages;
}
async function boundaryMessages(code, file) {
  return (await lint(code, file)).filter((m) => BOUNDARY_RULES.has(m.ruleId));
}
function assertReported(hits, rule, boundary) {
  assert.ok(
    hits.some((m) => m.ruleId === rule && m.message.includes(boundary)),
    JSON.stringify(hits),
  );
}

// Each banned form is written four ways (R4): an import, a type import, a
// dynamic import() with a string and with a template literal.
function forms(spec) {
  return [
    ["import", `import "${spec}";`, IMPORT_RULE],
    ["import type", `import type {} from "${spec}";`, IMPORT_RULE],
    ["import()", `export const a = import("${spec}");`, SYNTAX_RULE],
    ["import(`...`)", `export const a = import(\`${spec}\`);`, SYNTAX_RULE],
  ];
}

// R1 to R4: apps/mobile.
const mobileFile = "apps/mobile/src/case.ts";
const mobileBanned = [
  "react-dom",
  "react-dom/client",
  "@toki/ui-web",
  "@toki/ui-web/button",
  "../../packages/ui-web/src/button",
  "@toki/web",
  "../../../apps/web/src/app",
  "../../web/x",
  "./../web",
  "@toki/platform/web",
  "../../../packages/platform/src/web/storage",
];
for (const spec of mobileBanned) {
  for (const [form, code, rule] of forms(spec)) {
    test(`apps/mobile: ${form} of ${spec} is reported (R1 to R4)`, async () => {
      assertReported(
        await boundaryMessages(code, mobileFile),
        rule,
        "mobile boundary",
      );
    });
  }
}

test("apps/mobile: shared, platform and react-native are allowed (R13)", async () => {
  const code = [
    'import { parseEmail } from "@toki/shared";',
    'import { getPlatform } from "@toki/platform";',
    'import { View } from "react-native";',
    'import { Stack } from "expo-router";',
    'import { local } from "./local";',
    "export const a = [parseEmail, getPlatform, View, Stack, local];",
  ].join("\n");
  assert.deepEqual(await boundaryMessages(code, mobileFile), []);
});

// The relative form matches the import text and resolves no path, so a folder
// of apps/mobile named web is a false positive (R2).
test("apps/mobile: a folder of its own named web is a known false positive (R2)", async () => {
  const hits = await boundaryMessages(
    'import "./components/web/x";',
    mobileFile,
  );
  assertReported(hits, IMPORT_RULE, "mobile boundary");
});
test("apps/mobile: a path that climbs through another folder first is also reported (R2)", async () => {
  assertReported(
    await boundaryMessages('import "../../src/../web/x";', mobileFile),
    IMPORT_RULE,
    "mobile boundary",
  );
});
test("apps/mobile: a word that only contains web is allowed (R2)", async () => {
  assert.deepEqual(
    await boundaryMessages('import "./webview";', mobileFile),
    [],
  );
});
test("a test file and the generated folders of apps/mobile are outside the block (R11)", async () => {
  assert.deepEqual(
    await boundaryMessages(
      'import "react-dom";',
      "apps/mobile/tests/case.test.ts",
    ),
    [],
  );
});

// R5, R7: no react-native or Expo package.
const runtimeBanned = [
  "react-native",
  "react-native/Libraries/Utilities/Platform",
  "react-native-screens",
  "react-native-safe-area-context",
  "@react-native/assets-registry",
  "@react-native-async-storage/async-storage",
  "expo",
  "expo-router",
  "expo-secure-store",
  "@expo/vector-icons",
];
const runtimeFiles = [
  ["client-core", "packages/client-core/src/case.ts", "client-core boundary"],
  ["shared", "packages/shared/src/case.ts", "client-core boundary"],
  ["i18n", "packages/i18n/src/case.ts", "client-core boundary"],
  ["tokens", "packages/tokens/src/case.ts", "client-core boundary"],
  [
    "an interface file of platform",
    "packages/platform/src/case.ts",
    "client-core boundary",
  ],
  ["ui-web", "packages/ui-web/src/case.ts", "ui-web boundary"],
  ["apps/web", "apps/web/src/case.ts", "apps/web boundary"],
];
for (const [who, file, boundary] of runtimeFiles) {
  for (const spec of runtimeBanned) {
    for (const [form, code, rule] of forms(spec)) {
      test(`${who}: ${form} of ${spec} is reported (R5, R7)`, async () => {
        assertReported(await boundaryMessages(code, file), rule, boundary);
      });
    }
  }
  test(`${who}: a name that only starts like a phone package is allowed (R5)`, async () => {
    const code = [
      'import "expo-like-but-not";',
      'import "react-native-web-but-not";',
    ].join("\n");
    // These two do start with expo- and react-native-, so they are reported;
    // a name that merely contains the words is not.
    const hits = await boundaryMessages(code, file);
    assert.equal(hits.length, 2, JSON.stringify(hits));
    assert.deepEqual(
      await boundaryMessages('import "my-expo";\nimport "native";', file),
      [],
    );
  });
}

// The native build of platform is outside rule 1, as the web build is: MOB-11
// imports Expo modules there.
test("packages/platform/src/native may import Expo modules (R5)", async () => {
  assert.deepEqual(
    await boundaryMessages(
      'import "expo-notifications";\nexport const a = 1;\n',
      "packages/platform/src/native/notifications.ts",
    ),
    [],
  );
});

// R6: only apps/mobile imports the native build of platform.
const nativeBuild = [
  "@toki/platform/native",
  "@toki/platform/native/storage",
  "../../platform/src/native/index",
];
const nativeFiles = [
  ["client-core", "packages/client-core/src/case.ts", "client-core boundary"],
  ["shared", "packages/shared/src/case.ts", "client-core boundary"],
  ["i18n", "packages/i18n/src/case.ts", "client-core boundary"],
  ["tokens", "packages/tokens/src/case.ts", "client-core boundary"],
  [
    "an interface file of platform",
    "packages/platform/src/case.ts",
    "client-core boundary",
  ],
  ["ui-web", "packages/ui-web/src/case.ts", "ui-web boundary"],
  ["apps/web", "apps/web/src/case.ts", "apps/web boundary"],
  ["apps/server", "apps/server/src/case.ts", "apps/server boundary"],
];
for (const [who, file, boundary] of nativeFiles) {
  for (const spec of nativeBuild) {
    for (const [form, code, rule] of forms(spec)) {
      test(`${who}: ${form} of ${spec} is reported (R6)`, async () => {
        assertReported(await boundaryMessages(code, file), rule, boundary);
      });
    }
  }
}
// Inside platform, ./native reaches the native build without the package
// folder, as ./web reaches the web build.
for (const [name, code, file, rule] of [
  [
    "./native",
    'export * from "./native";',
    "packages/platform/src/index.ts",
    IMPORT_RULE,
  ],
  [
    "../native/index",
    'import "../native/index";',
    "packages/platform/src/inner/x.ts",
    IMPORT_RULE,
  ],
  [
    "import(./native)",
    'export const a = import("./native");',
    "packages/platform/src/index.ts",
    SYNTAX_RULE,
  ],
  [
    "import(`./native`)",
    "export const a = import(`./native`);",
    "packages/platform/src/index.ts",
    SYNTAX_RULE,
  ],
]) {
  test(`platform interface file: ${name} is reported (R6)`, async () => {
    assertReported(
      await boundaryMessages(code, file),
      rule,
      "client-core boundary",
    );
  });
}
test("a folder named native inside client-core is not banned (R6)", async () => {
  assert.deepEqual(
    await boundaryMessages(
      'import "./native/x";',
      "packages/client-core/src/case.ts",
    ),
    [],
  );
});
test("src/native may import its own files (R6)", async () => {
  assert.deepEqual(
    await boundaryMessages(
      'import "./storage";',
      "packages/platform/src/native/index.ts",
    ),
    [],
  );
});
test("apps/mobile may import the native build and apps/web the web build (R6)", async () => {
  assert.deepEqual(
    await boundaryMessages(
      'import "@toki/platform/native";',
      "apps/mobile/src/case.ts",
    ),
    [],
  );
  assert.deepEqual(
    await boundaryMessages(
      'import "@toki/platform/web";',
      "apps/web/src/case.ts",
    ),
    [],
  );
});

// R8 to R10: ui-native.
const uiNativeFile = "packages/ui-native/src/button.tsx";
const deviceModules = [
  "expo-notifications",
  "@react-native-async-storage/async-storage",
  "expo-secure-store",
  "expo-file-system",
  "expo-document-picker",
  "expo-image-picker",
  "expo-av",
  "expo-audio",
  "expo-haptics",
];
for (const spec of [
  ...deviceModules,
  "@toki/platform/web",
  "@toki/platform/native",
  "@toki/platform/native/storage",
]) {
  for (const [form, code, rule] of forms(spec)) {
    test(`ui-native: ${form} of ${spec} is reported (R8, R10)`, async () => {
      assertReported(
        await boundaryMessages(code, uiNativeFile),
        rule,
        "ui-native boundary",
      );
    });
  }
}
test("ui-native: Vibration from react-native is reported, also renamed (R9)", async () => {
  for (const code of [
    'import { Vibration } from "react-native";',
    'import { Vibration as V } from "react-native";',
    'import { View, Vibration } from "react-native";',
  ]) {
    assertReported(
      await boundaryMessages(code, uiNativeFile),
      IMPORT_RULE,
      "ui-native boundary",
    );
  }
});
test("ui-native: a namespace import of react-native is reported, because Vibration could come through it (R9)", async () => {
  assertReported(
    await boundaryMessages(
      'import * as RN from "react-native";\nexport const a = RN.View;\n',
      uiNativeFile,
    ),
    IMPORT_RULE,
    "ui-native boundary",
  );
});
test("ui-native: a use of Vibration through a copy of the namespace is left to review (R9)", async () => {
  assert.deepEqual(
    await boundaryMessages(
      'import RN from "react-native";\nexport const a = RN.Vibration;\n',
      uiNativeFile,
    ),
    [],
  );
});
test("ui-native: @toki/platform and react-native View are allowed (R13)", async () => {
  const code = [
    'import { getPlatform } from "@toki/platform";',
    'import { View, Text } from "react-native";',
    "export const a = [getPlatform, View, Text];",
  ].join("\n");
  assert.deepEqual(await boundaryMessages(code, uiNativeFile), []);
});
test("ui-native: a test file is outside the block (R11)", async () => {
  assert.deepEqual(
    await boundaryMessages(
      'import "expo-haptics";',
      "packages/ui-native/src/button.test.tsx",
    ),
    [],
  );
});

// R11: inline configuration is off in every new block, so a disable comment
// does not silence the report and is reported itself.
for (const [who, file, code] of [
  ["apps/mobile", mobileFile, 'import "react-dom";'],
  ["ui-native", uiNativeFile, 'import "expo-haptics";'],
  ["apps/web", "apps/web/src/case.ts", 'import "react-native";'],
  ["apps/server", "apps/server/src/case.ts", 'import "@toki/platform/native";'],
  ["shared", "packages/shared/src/case.ts", 'import "expo";'],
]) {
  test(`${who}: an eslint-disable comment does not silence the block (R11)`, async () => {
    const all = await lint(
      `// eslint-disable-next-line no-restricted-syntax, @typescript-eslint/no-restricted-imports\n${code}\n`,
      file,
    );
    assert.ok(
      all.some((m) => BOUNDARY_RULES.has(m.ruleId)),
      JSON.stringify(all),
    );
    assert.ok(
      all.some((m) => /noInlineConfig/.test(m.message)),
      JSON.stringify(all),
    );
  });
}

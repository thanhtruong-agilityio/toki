// The one ESLint configuration of the repository: ignores, base style, and
// the three package boundary rules. A boundary is changed only here.
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import globals from "globals";
import path from "node:path";
import tseslint from "typescript-eslint";
import clientCoreGlobals from "./tools/lint-rules/client-core-globals.js";
import iconOnlyButtonName from "./tools/lint-rules/icon-only-button-name.js";
import moduleEntry from "./tools/lint-rules/module-entry.js";
import platformApis from "./tools/lint-rules/platform-apis.js";

// The local rules, used as toki/<name>.
const toki = {
  rules: {
    "icon-only-button-name": iconOnlyButtonName,
    "client-core-globals": clientCoreGlobals,
    "module-entry": moduleEntry,
    "platform-apis": platformApis,
  },
};

// A source file of a boundary is any file under src/ with one of these
// extensions that is not a test file (<name>.test.<extension>).
const sourceFiles = "*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}";
const testFiles = `**/*.test.${sourceFiles.slice(2)}`;
// The four packages of rule 1.
const portableSrc = "packages/{client-core,shared,i18n,tokens}/src";
// The interface files of platform (TOKI-018) are covered by rule 1 too; its
// web implementation, src/web, is where the browser APIs are allowed to live;
// its native implementation, src/native (MOB-11), is where react-native and
// Expo are allowed to live, so neither folder is covered by rule 1.
const platformSrc = "packages/platform/src";
const platformWebSrc = `${platformSrc}/web/**`;
const platformNativeSrc = `${platformSrc}/native/**`;

// Rule 1. The only globals that client-core, shared, i18n and tokens may use
// as a value: the ES2022 language built-ins plus this list. React Native has
// all of them. Every other global (window, document, localStorage, ...) is an
// error, so a browser global that nobody thought to list still fails.
// globalThis is left out on purpose: it reaches every browser global.
// A global is added only here.
const allowedGlobals = {
  ...globals.es2022,
  globalThis: "off",
  console: "readonly",
  setTimeout: "readonly",
  clearTimeout: "readonly",
  setInterval: "readonly",
  clearInterval: "readonly",
  queueMicrotask: "readonly",
  fetch: "readonly",
  Headers: "readonly",
  Request: "readonly",
  Response: "readonly",
  WebSocket: "readonly",
  URL: "readonly",
  URLSearchParams: "readonly",
  AbortController: "readonly",
  AbortSignal: "readonly",
};

// The DOM types that the same packages may not name. A type alone loads
// nothing, so only these are banned: the three names, and every name with one
// of the prefixes (HTMLElement, SVGSVGElement). Other types that the file does
// not declare (RequestInit, MessageEvent, Storage) pass and rely on review.
const domTypes = ["Window", "Document", "Element"];
const domTypePrefixes = ["HTML", "SVG"];

// Imports that need the DOM: react-dom, and ui-web by its package name
// (@toki/ui-web) or by a relative path, which always holds the "ui-web"
// segment. Matching the import text is enough. A pattern also matches every
// path below it (react-dom/client, @toki/ui-web/button).
const domImports = ["react-dom", "**/ui-web"];
// The same two targets for import("...") and import(`...`), which the import
// rule does not see.
const domImportSource = "/^react-dom(\\/|$)|(^|\\/)ui-web(\\/|$)/";
const domImportMessage =
  "client-core boundary: client-core, shared, i18n and tokens import nothing that needs the DOM, so React Native can reuse them.";

// The web implementation of platform: @toki/platform/web (with every subpath)
// or a relative path into packages/platform/src/web. Only apps/web imports it.
// A pattern also matches every path below it. The same two targets for
// import("...") and import(`...`).
const webPlatformImports = ["@toki/platform/web", "**/platform/src/web"];
const webPlatformSource =
  "/^@toki\\/platform\\/web(\\/|$)|(^|\\/)platform\\/src\\/web(\\/|$)/";
// Inside platform, ./web and ../web/... reach the web build without naming the
// package folder. Used only in the block of the platform interface files, so a
// folder called web in another package is not banned.
const relativeWebRegex = "^\\.{1,2}/(.*/)?web(/|$)";
const relativeWebSource = "/^\\.{1,2}\\/(.*\\/)?web(\\/|$)/";
const webPlatformMessage = (who) =>
  `${who} boundary: import @toki/platform, never its web implementation (@toki/platform/web); the app chooses the build with setPlatform.`;
const webPlatformSyntax = (message, source = webPlatformSource) => [
  {
    selector: `:matches(ImportExpression, TSImportType)[source.value=${source}]`,
    message,
  },
  {
    selector: `:matches(ImportExpression, TSImportType) > TemplateLiteral > TemplateElement[value.cooked=${source}]`,
    message,
  },
];

// The phone's runtime (TOKI-153, R5): react-native, react-native-*,
// @react-native/*, @react-native-*, expo, expo-* and @expo/*, which covers the
// packages the Expo SDK installs. A package that needs the phone's runtime is
// not portable, so the four portable packages, the interface files of
// platform, ui-web and apps/web never import one. A name that is not on this
// list is left to review. One expression serves the import rule (regex) and
// import("...") (syntax selector).
const nativeRuntimeRegex =
  "^(react-native(-[^/]*)?|@react-native(-[^/]*)?|expo(-[^/]*)?|@expo)(/|$)";
const nativeRuntimeSource =
  "/^(react-native(-[^\\/]*)?|@react-native(-[^\\/]*)?|expo(-[^\\/]*)?|@expo)(\\/|$)/";
const nativeRuntimeMessage = (who) =>
  `${who} boundary: this package never imports react-native or Expo, so the web can use it; the phone app and ui-native are where they belong.`;
const nativeRuntimePatterns = (who) => [
  { regex: nativeRuntimeRegex, message: nativeRuntimeMessage(who) },
];
const nativeRuntimeSyntax = (who) =>
  webPlatformSyntax(nativeRuntimeMessage(who), nativeRuntimeSource);

// The native implementation of platform (MOB-11): @toki/platform/native (with
// every subpath) or a relative path into packages/platform/src/native. Only
// apps/mobile imports it, as only apps/web imports the web build.
const nativePlatformImports = [
  "@toki/platform/native",
  "**/platform/src/native",
];
const nativePlatformSource =
  "/^@toki\\/platform\\/native(\\/|$)|(^|\\/)platform\\/src\\/native(\\/|$)/";
const nativePlatformMessage = (who) =>
  `${who} boundary: import @toki/platform, never its native implementation (@toki/platform/native); only apps/mobile chooses that build with setPlatform.`;
const nativePlatformPatterns = (who) => [
  { group: nativePlatformImports, message: nativePlatformMessage(who) },
];
const nativePlatformSyntax = (who) =>
  webPlatformSyntax(nativePlatformMessage(who), nativePlatformSource);
// Inside platform, ./native and ../native/... reach the native build without
// naming the package folder, as ./web reaches the web build.
const relativeNativeRegex = "^\\.{1,2}/(.*/)?native(/|$)";
const relativeNativeSource = "/^\\.{1,2}\\/(.*\\/)?native(\\/|$)/";

// The phone app may not import web code (R1 to R3): a file of apps/web by its
// package name (@toki/web) or by a path that holds apps/web.
const mobileWebImports = ["@toki/web", "**/apps/web"];
const mobileWebSource = "/^@toki\\/web(\\/|$)|(^|\\/)apps\\/web(\\/|$)/";
const mobileWebMessage =
  "mobile boundary: apps/mobile never imports web code (react-dom, ui-web, apps/web or the web build of platform).";

// ui-native reaches device features only through platform (R8).
const deviceModuleNames = [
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
const deviceModulesSource = `/^(${deviceModuleNames
  .map((name) => name.replaceAll("/", "\\/"))
  .join("|")})(\\/|$)/`;
const uiNativeMessage =
  "ui-native boundary: reach device features through @toki/platform, never a device module or a build of platform directly.";

// Rule 3. The platform APIs that ui-web may not use directly: these globals,
// bare or as a property of window, globalThis or self, and these properties
// of the global navigator and document.
const platformGlobals = [
  "Notification",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "Audio",
  "AudioContext",
  "caches",
];
const platformProperties = [
  ["navigator", "serviceWorker"],
  ["document", "cookie"],
];

// Rule 1: client-core, and the packages it imports, touch no DOM or browser
// API. Two blocks use it: the four portable packages, and the interface files
// of platform, which also may not reach src/web by a relative path that does
// not name the package folder (./web, ../web/index).
function rule1Block({ files, ignores, extraPatterns = [], extraSyntax = [] }) {
  return {
    // Rule 1: client-core, and the packages it imports, touch no DOM or
    // browser API. Test files and package-root configuration files are
    // outside the block.
    files,
    ignores,
    linterOptions: { noInlineConfig: true },
    languageOptions: { ecmaVersion: 2022, globals: allowedGlobals },
    plugins: { toki },
    rules: {
      // Reports every value use of a global outside the allow list (also
      // `typeof window` in a type), and a type-only use of a DOM type name.
      "toki/client-core-globals": ["error", { domTypes, domTypePrefixes }],
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: domImports, message: domImportMessage },
            {
              group: webPlatformImports,
              message: webPlatformMessage("client-core"),
            },
            ...nativeRuntimePatterns("client-core"),
            ...nativePlatformPatterns("client-core"),
            ...extraPatterns,
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        ...webPlatformSyntax(webPlatformMessage("client-core")),
        ...nativeRuntimeSyntax("client-core"),
        ...nativePlatformSyntax("client-core"),
        ...extraSyntax,
        {
          // import("...") as a call or as a type is not an import declaration.
          selector: `:matches(ImportExpression, TSImportType)[source.value=${domImportSource}]`,
          message: domImportMessage,
        },
        {
          // The same with a template literal: import(`react-dom`).
          selector: `:matches(ImportExpression, TSImportType) > TemplateLiteral > TemplateElement[value.cooked=${domImportSource}]`,
          message: domImportMessage,
        },
        {
          // `declare const window: any` would hide a browser global from the
          // rule above, the way a /* global */ comment would.
          selector:
            ":matches(VariableDeclaration, TSDeclareFunction, TSModuleDeclaration, ClassDeclaration, TSEnumDeclaration)[declare=true]",
          message:
            "client-core boundary: an ambient declaration can hide a browser global from lint. Declare types in a module, or add the global to the allow list in eslint.config.js.",
        },
      ],
    },
  };
}

export default tseslint.config(
  {
    // Build output.
    ignores: [
      "**/node_modules/",
      "**/dist/",
      "**/build/",
      "**/coverage/",
      // Generated by Expo for the phone app (TOKI-146)
      "apps/mobile/ios/",
      "apps/mobile/android/",
      "apps/mobile/.expo/",
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    // Tooling and configuration files run in Node. The source files of rule
    // 1 are left out: their globals are the allow list and nothing else.
    files: ["**/*.{js,mjs,cjs}"],
    ignores: [`${portableSrc}/**`, `${platformSrc}/**`],
    languageOptions: { globals: globals.node },
  },
  prettier,
  {
    // TOKI-151, R12: the one file that reaches a development-only screen with
    // `if (__DEV__) require(...)`, so a release bundle holds none of it. Metro
    // needs the static require; an import() would load the screen late.
    files: ["apps/mobile/src/app/dev/intl-check.tsx"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  rule1Block({
    files: [`${portableSrc}/**/${sourceFiles}`],
    ignores: [testFiles],
  }),
  rule1Block({
    files: [`${platformSrc}/**/${sourceFiles}`],
    ignores: [testFiles, platformWebSrc, platformNativeSrc],
    extraPatterns: [
      { regex: relativeWebRegex, message: webPlatformMessage("client-core") },
      {
        regex: relativeNativeRegex,
        message: nativePlatformMessage("client-core"),
      },
    ],
    extraSyntax: [
      ...webPlatformSyntax(
        webPlatformMessage("client-core"),
        relativeWebSource,
      ),
      ...webPlatformSyntax(
        nativePlatformMessage("client-core"),
        relativeNativeSource,
      ),
    ],
  }),
  {
    // Rule 2: server modules call each other only through their public entry
    // (index.ts), never each other's internals or tables. The same holds for
    // a file outside modules/ (for example the database client), so it cannot
    // pass a module's tables on to another module.
    files: [`apps/server/src/**/${sourceFiles}`],
    linterOptions: { noInlineConfig: true },
    plugins: { toki },
    rules: {
      "toki/module-entry": [
        "error",
        {
          // Absolute folders, so the rule gives the same result when ESLint
          // starts in a package folder (an editor, pnpm --filter).
          modulesDirs: ["apps/server/src/modules"].map((dir) =>
            path.join(import.meta.dirname, dir),
          ),
          // The command entries may also import a module's narrow `cli` entry (TOKI-026 R23).
          cliDirs: ["apps/server/src/cli"].map((dir) =>
            path.join(import.meta.dirname, dir),
          ),
        },
      ],
    },
  },
  {
    // Rule 3: ui-web reaches platform features (notifications, storage,
    // service worker, audio) only through the platform package.
    // File picking in ui-web is not checked by lint and relies on review: an
    // <input type="file"> cannot be told apart from any other input here.
    // Reaching an API through a renamed copy of window also relies on review.
    files: [`packages/ui-web/src/**/${sourceFiles}`],
    ignores: [testFiles],
    linterOptions: { noInlineConfig: true },
    plugins: { toki },
    rules: {
      // Reports the bare name, member access and destructuring, also through
      // a cast, a non-null assertion, a computed name or window.window, and
      // only when the object really is the global (tools/lint-rules).
      "toki/platform-apis": [
        "error",
        { globals: platformGlobals, properties: platformProperties },
      ],
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: webPlatformImports,
              message: webPlatformMessage("ui-web"),
            },
            ...nativeRuntimePatterns("ui-web"),
            ...nativePlatformPatterns("ui-web"),
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        ...webPlatformSyntax(webPlatformMessage("ui-web")),
        ...nativeRuntimeSyntax("ui-web"),
        ...nativePlatformSyntax("ui-web"),
        {
          selector: "JSXOpeningElement[name.name='audio']",
          message:
            "ui-web boundary: ui-web plays audio only through the platform package, not with an <audio> element.",
        },
      ],
    },
  },
  {
    // Rule 3 for the web app (TOKI-153): apps/web never imports react-native,
    // Expo or the native build of platform. It may import the web build.
    files: [`apps/web/src/**/${sourceFiles}`],
    ignores: [testFiles],
    linterOptions: { noInlineConfig: true },
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            ...nativeRuntimePatterns("apps/web"),
            ...nativePlatformPatterns("apps/web"),
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        ...nativeRuntimeSyntax("apps/web"),
        ...nativePlatformSyntax("apps/web"),
      ],
    },
  },
  {
    // The server (TOKI-153) never imports the native build of platform. Its
    // only other block holds toki/module-entry, which bans no import.
    files: [`apps/server/src/**/${sourceFiles}`],
    ignores: [testFiles],
    linterOptions: { noInlineConfig: true },
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        { patterns: nativePlatformPatterns("apps/server") },
      ],
      "no-restricted-syntax": ["error", ...nativePlatformSyntax("apps/server")],
    },
  },
  {
    // The phone app (TOKI-153, R1 to R4): apps/mobile never imports web code:
    // react-dom, ui-web, a file of apps/web or the web build of platform.
    // Lint reads the import text and resolves no path, so apps/mobile keeps no
    // folder of its own named web (the relative form matches any `./x/web` or
    // `../web`, also after a climb through another folder). Screens may call device modules
    // directly: the app is where the native build of platform is chosen.
    files: [`apps/mobile/**/${sourceFiles}`],
    ignores: [testFiles, "apps/mobile/ios/**", "apps/mobile/android/**"],
    linterOptions: { noInlineConfig: true },
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: domImports, message: mobileWebMessage },
            { group: mobileWebImports, message: mobileWebMessage },
            { regex: relativeWebRegex, message: mobileWebMessage },
            { group: webPlatformImports, message: mobileWebMessage },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        ...webPlatformSyntax(mobileWebMessage, domImportSource),
        ...webPlatformSyntax(mobileWebMessage, mobileWebSource),
        ...webPlatformSyntax(mobileWebMessage, relativeWebSource),
        ...webPlatformSyntax(mobileWebMessage, webPlatformSource),
      ],
    },
  },
  {
    // ui-native (TOKI-153, R8 to R10; MOB-12 creates the package): device
    // features (notifications, storage, files, sound, haptics) only through
    // platform, and only the package @toki/platform, never a build of it. The
    // block matches no file until the package exists; the tests prove it on
    // made-up paths. A named import of Vibration is caught, and so is a namespace
    // import of react-native (it could carry Vibration); a use through a
    // default import (`RN.Vibration`) is left to review, as file picking is
    // on the web.
    files: [`packages/ui-native/src/**/${sourceFiles}`],
    ignores: [testFiles],
    linterOptions: { noInlineConfig: true },
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: deviceModuleNames, message: uiNativeMessage },
            {
              group: ["react-native"],
              importNames: ["Vibration"],
              message: uiNativeMessage,
            },
            { group: webPlatformImports, message: uiNativeMessage },
            { group: nativePlatformImports, message: uiNativeMessage },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        ...webPlatformSyntax(uiNativeMessage, deviceModulesSource),
        ...webPlatformSyntax(uiNativeMessage, webPlatformSource),
        ...webPlatformSyntax(uiNativeMessage, nativePlatformSource),
      ],
    },
  },
  {
    // Rule 4 (TOKI-012): a button that holds only icons has a name (D-075).
    // The two places that write JSX in phase 1; a new app that writes JSX adds
    // its path here. Inline configuration is off, so an eslint-disable comment
    // cannot silence the rule (it is reported itself). Test files are outside.
    files: ["packages/ui-web/src/**/*.tsx", "apps/web/src/**/*.tsx"],
    ignores: [testFiles],
    linterOptions: { noInlineConfig: true },
    plugins: { toki },
    rules: {
      "toki/icon-only-button-name": [
        "error",
        { uiWebSrc: path.join(import.meta.dirname, "packages/ui-web/src") },
      ],
    },
  },
  {
    // TOKI-156, R11: the development-only route of the server check reaches its
    // screen with `if (__DEV__) require(...)`, so a release bundle holds none
    // of it. Metro needs the static require; an import() would load the screen
    // late. The one route file is listed; a new development route adds its path.
    files: ["apps/mobile/src/app/dev/server-check.tsx"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
);

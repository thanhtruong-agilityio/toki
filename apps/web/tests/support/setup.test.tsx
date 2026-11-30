// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { useLoadMore } from "../../src/admin/useLoadMore";
import { installFakeIntersectionObserver } from "./fakeIntersection";

// setup.ts ends a test in this order: it unmounts the tree, then it restores the stubbed globals.
// Unmounting runs the effects of the last commit that are still waiting, and those may need a stub.

let setRows: (rows: number) => void;

// `useLoadMore` makes a new observer in an effect each time the number of rows changes.
function List() {
  const [rows, set] = useState(0);
  setRows = set;
  const sentinel = useLoadMore(() => undefined, { watch: rows });
  return (
    <>
      <p>{rows}</p>
      <div ref={sentinel} />
    </>
  );
}

// Changes the rows without `act` and returns between the commit and its passive effects, where a
// `waitFor` can end too.
async function commitWithEffectsWaiting(container: Element) {
  const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  env.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    await new Promise<void>((resolve) => {
      const dom = new MutationObserver(() => {
        dom.disconnect();
        resolve();
      });
      dom.observe(container, { subtree: true, characterData: true });
      setRows(1);
    });
  } finally {
    env.IS_REACT_ACT_ENVIRONMENT = true;
  }
}

// The two tests run in this order: the second reads what the teardown of the first left.
describe("the teardown of a test", () => {
  let io: ReturnType<typeof installFakeIntersectionObserver>;

  it("starts with an effect of the last commit still waiting", async () => {
    io = installFakeIntersectionObserver();
    const { container } = render(<List />);
    await commitWithEffectsWaiting(container);
    expect(io.instances).toHaveLength(1);
  });

  it("ran that effect with the stub in place, then restored the global", () => {
    expect(io.instances).toHaveLength(2);
    expect(io.live()).toHaveLength(0);
    expect(globalThis.IntersectionObserver).toBeUndefined();
  });
});

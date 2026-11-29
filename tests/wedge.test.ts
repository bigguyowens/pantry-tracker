import { describe, expect, it } from "vitest";
import { emptyWedge, wedgeKey, type Wedge } from "../src/lib/wedge";

function type(keys: string[], gap: number) {
  let state: Wedge = emptyWedge;
  let t = 1000;
  let code: string | undefined;
  for (const k of keys) {
    const r = wedgeKey(state, k, t);
    state = r.state;
    code = r.code ?? code;
    t += gap;
  }
  return code;
}

describe("scanner keyboard", () => {
  const digits = "012345678905".split("");
  it("reads fast digits followed by Enter as a scan", () => {
    expect(type([...digits, "Enter"], 10)).toBe("012345678905");
  });
  it("ignores slow typing", () => {
    expect(type([...digits, "Enter"], 400)).toBeUndefined();
  });
  it("ignores short numbers", () => {
    expect(type(["1", "2", "3", "Enter"], 10)).toBeUndefined();
  });
  it("drops a scan with a letter in it", () => {
    expect(type(["1", "2", "3", "a", "4", "5", "6", "Enter"], 10)).toBeUndefined();
  });
  it("lets Shift pass through", () => {
    expect(type(["Shift", ...digits, "Enter"], 10)).toBe("012345678905");
  });
});

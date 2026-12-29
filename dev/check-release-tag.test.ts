import { describe, expect, test } from "bun:test";
import { checkReleaseTag } from "./check-release-tag.ts";

describe("checkReleaseTag", () => {
  test("stops a tag that doesn't match the package version", () => {
    expect(checkReleaseTag("v0.5.0", "0.4.0")).toBe(
      "Tag v0.5.0 doesn't match version 0.4.0 in package.json",
    );
  });

  test("allows a tag that matches the package version", () => {
    expect(checkReleaseTag("v0.5.0", "0.5.0")).toBeUndefined();
  });

  test.each(["0.5.0", "0.4.0"])(
    "allows test version v0.5.0-rc.1 when the package version is %s",
    (version) => {
      expect(checkReleaseTag("v0.5.0-rc.1", version)).toBeUndefined();
    },
  );

  test.each([
    ["v0.5.0", "0.5.0-rc.1"],
    ["v0.5", "0.5.0"],
    ["vfoo-bar", "0.5.0"],
  ])("stops %s when the package version is %s", (tag, version) => {
    expect(checkReleaseTag(tag, version)).toBeDefined();
  });
});

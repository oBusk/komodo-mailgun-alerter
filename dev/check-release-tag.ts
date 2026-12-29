import { version as packageVersion } from "../package.json";

/** Whether the tag is for a test version, such as `v0.5.0-rc.1` */
export function isTestVersion(tag: string): boolean {
  return /^v\d+\.\d+\.\d+-/.test(tag);
}

/**
 * Returns why the tag can't be released, or undefined if it can. Test versions
 * don't have to match, because they can be tagged before the version bump and
 * only get their own exact image tag.
 */
export function checkReleaseTag(
  tag: string,
  version: string,
): string | undefined {
  if (tag === `v${version}` || isTestVersion(tag)) return undefined;
  return `Tag ${tag} doesn't match version ${version} in package.json`;
}

if (import.meta.main) {
  const [tag] = process.argv.slice(2);
  if (!tag) throw new Error("Usage: bun dev/check-release-tag.ts <tag>");

  const error = checkReleaseTag(tag, packageVersion);
  if (error) {
    console.error(error);
    process.exit(1);
  }
}

import { isTestVersion } from "./check-release-tag.ts";

interface Options {
  /** Base URL of GitHub's API */
  apiUrl: string;
  /** Has to be able to write contents, or GitHub leaves out draft releases */
  token: string;
  /** Such as `oBusk/komodo-mailgun-alerter` */
  repository: string;
  tag: string;
}

interface Release {
  id: number;
  tag_name: string;
  body: string | null;
  draft: boolean;
}

/**
 * Adds the image and the merged pull requests to the tag's release, or to a new
 * draft if it has none. Only adds what is missing, so it's safe to run again.
 * Returns what it did.
 */
export async function fillInRelease({
  apiUrl,
  token,
  repository,
  tag,
}: Options): Promise<string> {
  const api = `${apiUrl}/repos/${repository}`;

  async function request(method: string, url: string, body?: object) {
    const response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      body: body && JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(
        `${method} ${url} responded with ${response.status}: ${await response.text()}`,
      );
    }
    return response;
  }

  async function list<T>(path: string): Promise<T[]> {
    const items: T[] = [];
    let url: string | undefined = `${api}/${path}?per_page=100`;
    while (url) {
      const response = await request("GET", url);
      items.push(...((await response.json()) as T[]));
      url = response.headers.get("link")?.match(/<([^>]+)>; rel="next"/)?.[1];
    }
    return items;
  }

  const refs = await list<{ ref: string }>("git/matching-refs/tags/v");
  const notes = await request("POST", `${api}/releases/generate-notes`, {
    tag_name: tag,
    // GitHub's own choice can be the first commit when the tag is a test version
    previous_tag_name: previousVersion(
      tag,
      refs.map(({ ref }) => ref.replace("refs/tags/", "")),
    ),
  });
  const { body: changes } = (await notes.json()) as { body: string };

  // Last, to not overwrite what the maintainer writes in the meantime. GitHub
  // only finds a draft in the list, not by its tag.
  const releases = (await list<Release>("releases")).filter(
    ({ tag_name }) => tag_name === tag,
  );
  const release = releases.find(({ draft }) => !draft) ?? releases[0];

  const text = release?.body ?? "";
  const newText = [
    !text.includes(imageLinkStart(repository, tag)) &&
      imageLine(repository, tag),
    text,
    !hasChanges(text, tag) && changes,
  ]
    .filter(Boolean)
    .join("\n\n");

  if (!release) {
    await request("POST", `${api}/releases`, {
      tag_name: tag,
      name: tag,
      body: newText,
      draft: true,
      prerelease: isTestVersion(tag),
    });
    return `Created a draft release for ${tag}`;
  }
  if (newText === text) return `The release for ${tag} is already filled in`;
  await request("PATCH", `${api}/releases/${release.id}`, {
    // GitHub removes the tag from a draft if this is left out
    tag_name: tag,
    body: newText,
  });
  return `Filled in the release for ${tag}`;
}

/**
 * Leaves out mistyped tags, such as `v0.4.0.1`. They can't be removed, and Bun
 * can't order them.
 */
const VERSION_TAG = /^v\d+\.\d+\.\d+(-[\dA-Za-z.-]+)?$/;

/** Test versions only count as the previous version of another test version. */
function previousVersion(tag: string, tags: string[]): string | undefined {
  return tags
    .filter(
      (other) =>
        VERSION_TAG.test(other) &&
        (isTestVersion(tag) || !isTestVersion(other)) &&
        Bun.semver.order(other, tag) < 0,
    )
    .sort(Bun.semver.order)
    .at(-1);
}

/** The part of the link that shows that a release already has the image. */
function imageLinkStart(repository: string, tag: string): string {
  const image = `ghcr.io/${repository.toLowerCase()}:${tag.slice(1)}`;
  return `[\`${image}\`](`;
}

function imageLine(repository: string, tag: string): string {
  const name = repository.toLowerCase().split("/")[1];
  const page = `https://github.com/${repository}/pkgs/container/${name}`;
  const line = `> **Image:** ${imageLinkStart(repository, tag)}${page})`;
  if (isTestVersion(tag)) return line;
  const [major, minor] = tag.slice(1).split(".");
  return `${line}, or \`:${major}.${minor}\` to also get fixes`;
}

/** Looks for the last line of GitHub's generated notes, for exactly this tag. */
function hasChanges(text: string, tag: string): boolean {
  return text
    .split("\n")
    .map((line) => line.trim())
    .some(
      (line) =>
        line.startsWith("**Full Changelog**") &&
        (line.endsWith(`...${tag}`) || line.endsWith(`/commits/${tag}`)),
    );
}

if (import.meta.main) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env;
  const [tag] = process.argv.slice(2);
  if (!tag || !GITHUB_API_URL || !GITHUB_REPOSITORY || !GITHUB_TOKEN) {
    throw new Error(
      "Usage: bun dev/fill-in-release.ts <tag>, in a GitHub workflow with GITHUB_TOKEN set",
    );
  }

  try {
    const result = await fillInRelease({
      apiUrl: GITHUB_API_URL,
      token: GITHUB_TOKEN,
      repository: GITHUB_REPOSITORY,
      tag,
    });
    console.log(result);
  } catch (error) {
    console.error(error);
    console.error(
      `::error::The image for ${tag} is published, only the text on its release is missing. It's safe to run this job again.`,
    );
    process.exit(1);
  }
}

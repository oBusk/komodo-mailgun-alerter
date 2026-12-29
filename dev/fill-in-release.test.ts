import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { fillInRelease } from "./fill-in-release.ts";

interface Release {
  id: number;
  tag_name: string;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
}

const REPO_URL = "https://github.com/oBusk/komodo-mailgun-alerter";

const IMAGE =
  "> **Image:** [`ghcr.io/obusk/komodo-mailgun-alerter:0.5.0`](https://github.com/oBusk/komodo-mailgun-alerter/pkgs/container/komodo-mailgun-alerter), or `:0.5` to also get fixes";

const CHANGES = `## What's Changed
* Publish an ARM image by @oBusk in https://github.com/oBusk/komodo-mailgun-alerter/pull/26


**Full Changelog**: https://github.com/oBusk/komodo-mailgun-alerter/compare/v0.4.0...v0.5.0`;

let server: ReturnType<typeof Bun.serve>;
let tags: string[];
let releases: Release[];
let writes: string[];
let pageSize: number;

/** GitHub's API, as far as the script uses it */
beforeEach(() => {
  tags = ["v0.3.1", "v0.4.0", "v0.4.0-rc.1", "v0.5.0"];
  releases = [];
  writes = [];
  pageSize = 100;

  function page<T>(req: Request, items: T[]) {
    const url = new URL(req.url);
    const number = Number(url.searchParams.get("page") ?? 1);
    const headers = new Headers();
    if (items.length > number * pageSize) {
      url.searchParams.set("page", String(number + 1));
      headers.set("link", `<${url}>; rel="next", <${url}>; rel="last"`);
    }
    return Response.json(
      items.slice((number - 1) * pageSize, number * pageSize),
      { headers },
    );
  }

  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    routes: {
      "/repos/oBusk/komodo-mailgun-alerter/git/matching-refs/tags/v": (req) =>
        page(
          req,
          tags.map((tag) => ({ ref: `refs/tags/${tag}` })),
        ),
      "/repos/oBusk/komodo-mailgun-alerter/releases/generate-notes": {
        POST: async (req) => {
          const { tag_name: tag, previous_tag_name: previous } =
            (await req.json()) as Record<string, string>;
          const range = previous
            ? `compare/${previous}...${tag}`
            : `commits/${tag}`;
          return Response.json({
            name: tag,
            body: `## What's Changed\n* Publish an ARM image by @oBusk in ${REPO_URL}/pull/26\n\n\n**Full Changelog**: ${REPO_URL}/${range}`,
          });
        },
      },
      "/repos/oBusk/komodo-mailgun-alerter/releases": {
        // Drafts are only listed for a token that can write
        GET: (req) =>
          page(
            req,
            req.headers.get("authorization") === "Bearer token"
              ? releases
              : releases.filter(({ draft }) => !draft),
          ),
        POST: async (req) => {
          const release = (await req.json()) as Release;
          releases.unshift({ ...release, id: 100 });
          writes.push("create");
          return Response.json(release, { status: 201 });
        },
      },
      "/repos/oBusk/komodo-mailgun-alerter/releases/:id": {
        PATCH: async (req) => {
          const release = releases.find(({ id }) => id === +req.params.id);
          // GitHub removes the tag from a draft if the request leaves it out
          if (release!.draft) release!.tag_name = "untagged-1a2b3c";
          Object.assign(release!, await req.json());
          writes.push(`update ${req.params.id}`);
          return Response.json(release);
        },
      },
    },
    fetch: () => Response.json({ message: "Not Found" }, { status: 404 }),
  });
});

afterEach(() => server.stop(true));

function fillIn(tag = "v0.5.0") {
  return fillInRelease({
    apiUrl: `http://127.0.0.1:${server.port}`,
    token: "token",
    repository: "oBusk/komodo-mailgun-alerter",
    tag,
  });
}

function release(overrides: Partial<Release> = {}): Release {
  return {
    id: 1,
    tag_name: "v0.5.0",
    body: "",
    draft: false,
    prerelease: false,
    ...overrides,
  };
}

describe("a tag with a release", () => {
  test("gets the image and the changes around the maintainer's text", async () => {
    const text = '## ⚠️ Upgrading from 0.4\r\n\r\nRun `$(this)` & "that"\r\n';
    releases = [release({ body: text })];
    await fillIn();
    expect(releases).toEqual([
      release({ body: `${IMAGE}\n\n${text}\n\n${CHANGES}` }),
    ]);
  });

  test("is not changed when the workflow runs again", async () => {
    releases = [release()];
    await fillIn();
    // GitHub's editor saves Windows line endings
    const edited = `${releases[0]!.body}\n\nMore text`
      .replace("or `:0.5`", "or `:latest`")
      .replaceAll("\n", "\r\n");
    releases = [release({ body: edited })];
    writes = [];
    await fillIn();
    expect(writes).toEqual([]);
    expect(releases[0]!.body).toBe(edited);
  });

  test("gets its own image and changes when the text is from a test version", async () => {
    const text = [
      "> **Image:** [`ghcr.io/obusk/komodo-mailgun-alerter:0.5.0-rc.1`](https://example.com)",
      `**Full Changelog**: ${REPO_URL}/compare/v0.4.0...v0.5.0-rc.1`,
    ].join("\n\n");
    releases = [release({ body: text })];
    await fillIn();
    expect(releases[0]!.body).toBe(`${IMAGE}\n\n${text}\n\n${CHANGES}`);
  });

  test("gets the changes when the maintainer wrote a link to them", async () => {
    const text = `**All changes:** ${REPO_URL}/compare/v0.4.0...v0.5.0`;
    releases = [release({ body: text })];
    await fillIn();
    expect(releases[0]!.body).toBe(`${IMAGE}\n\n${text}\n\n${CHANGES}`);
  });

  test("stays a draft if it is one", async () => {
    releases = [release({ draft: true, body: null })];
    await fillIn();
    expect(releases).toEqual([
      release({ draft: true, body: `${IMAGE}\n\n${CHANGES}` }),
    ]);
  });

  test("is preferred over a draft for the same tag", async () => {
    releases = [release({ id: 2, draft: true }), release({ id: 1 })];
    await fillIn();
    expect(writes).toEqual(["update 1"]);
  });

  test("is found on a later page", async () => {
    pageSize = 1;
    releases = [
      release({ id: 3, tag_name: "v0.5.0-rc.1" }),
      release({ id: 2, tag_name: "v0.4.0" }),
      release({ id: 1 }),
    ];
    await fillIn();
    expect(writes).toEqual(["update 1"]);
    expect(releases[2]!.body).toContain("compare/v0.4.0...v0.5.0");
  });
});

describe("a tag without a release", () => {
  test("gets a draft", async () => {
    await fillIn();
    expect(releases).toMatchObject([
      {
        tag_name: "v0.5.0",
        name: "v0.5.0",
        body: `${IMAGE}\n\n${CHANGES}`,
        draft: true,
        prerelease: false,
      },
    ]);
  });

  test("gets a draft for a prerelease if it is a test version", async () => {
    await fillIn("v0.5.0-rc.1");
    expect(releases).toMatchObject([{ draft: true, prerelease: true }]);
    // Only the exact image tag exists for a test version
    expect(releases[0]!.body).toStartWith(
      "> **Image:** [`ghcr.io/obusk/komodo-mailgun-alerter:0.5.0-rc.1`](https://github.com/oBusk/komodo-mailgun-alerter/pkgs/container/komodo-mailgun-alerter)\n\n##",
    );
  });

  test("gets one draft when the workflow runs again", async () => {
    await fillIn();
    await fillIn();
    expect(writes).toEqual(["create"]);
  });
});

test.each([
  ["v0.5.0", "compare/v0.4.1...v0.5.0"],
  ["v0.5.0-rc.1", "compare/v0.4.1...v0.5.0-rc.1"],
  ["v0.5.0-rc.10", "compare/v0.5.0-rc.2...v0.5.0-rc.10"],
  // A fix for an older version, released after a newer one
  ["v0.4.1", "compare/v0.4.0...v0.4.1"],
  ["v0.10.0", "compare/v0.5.0...v0.10.0"],
  ["v0.10.1", "compare/v0.10.0...v0.10.1"],
  ["v0.4.0", "commits/v0.4.0"],
])("lists the changes of %s from %s", async (tag, range) => {
  tags = [
    "v0.10.0",
    "v0.4.0",
    "v0.4.1",
    "v0.5.0",
    "v0.5.0-rc.1",
    "v0.5.0-rc.10",
    "v0.5.0-rc.2",
    // Stopped by the check job, but the tags stay
    "v0.4.0.1",
    "v0.5.0rc1",
    "vfoo",
  ];
  await fillIn(tag);
  expect(releases[0]!.body).toEndWith(`${REPO_URL}/${range}`);
});

test("says what GitHub answered when a request fails", async () => {
  const failed = fillInRelease({
    apiUrl: `http://127.0.0.1:${server.port}`,
    token: "token",
    repository: "oBusk/other",
    tag: "v0.5.0",
  });
  await expect(failed).rejects.toThrow(/responded with 404: .*Not Found/);
});

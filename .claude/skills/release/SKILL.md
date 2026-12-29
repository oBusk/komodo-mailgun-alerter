---
name: release
description: Release a new version, such as 0.5.0, or a test version, such as 0.5.0-rc.1
argument-hint: <version>
disable-model-invocation: true
---

# Release

The version to release: $ARGUMENTS

A version with a suffix, such as `0.5.0-rc.1`, is a **test version**. Any other is a **final version**. A test version skips steps 2 and 3, as it can be published before the version changes (`dev/check-release-tag.ts`).

If no version is filled in above, take it from the user's request. If it isn't there either, do step 1 from the latest final version, then suggest one and ask.

Use `gh api` for GitHub, as it works both in cloud sessions and on the user's machine.

## 1. Collect the changes

The previous version is the highest final version below this one that has an image, also when this is a test version. Take it from the tags, as older versions have no GitHub release, and skip one whose `publish.yml` run failed, such as `v0.2.1`: nobody could install it.

List every commit in `repos/{owner}/{repo}/compare/v<previous>...main`, and find its pull request with `repos/{owner}/{repo}/commits/<sha>/pulls`. A commit without one is a direct commit.

Read every pull request's whole description and every direct commit's diff, and note:

- Each thing that changes. One pull request often has several, such as a small fix next to a new feature.
- What users have to do or check when they upgrade. It's often only under "Merge Danger" or in a table, not marked as breaking.
- What has to be checked before the release, or is only proven by one.

The README promises that only a new minor version breaks something. If this version would, and the previous version has the same minor version, stop and ask.

Done when each commit is on your list, with its pull request or as a direct commit, and with all three kinds of notes or "none".

## 2. Check the README

Search the README for version numbers: image tags, and text such as "from 0.4". Each one should be right for someone who installs the new version.

Done when you know for each one whether it stays or changes.

## 3. Open the version pull request

Open a pull request named `v<version>` that changes the version in `package.json` and what step 2 found. Then wait for the user to merge it.

Done when it's merged.

## 4. Write the notes

Pick the **release commit**: the latest commit on `main` now, by its full SHA. If it has commits that aren't on your list from step 1, do the steps so far for those too.

Keep this commit even if `main` moves. Only if a pull request is merged for this release after this, such as a fix for failing CI, start step 4 again with a new release commit.

Write the notes in a file, in the style of `v0.4.0`. A test version also starts by saying what it is, as `v0.4.0-rc.1` does, but links the image as `v0.4.0` does, with only its exact tag.

```sh
gh api repos/{owner}/{repo}/releases/tags/v0.4.0 --jq .body
```

Describe the difference between the previous version and the release commit, not the steps in between: something that was added and then renamed is one change, with the final name.

Done when each name, example and upgrade step in the notes is checked against the code and README at both ends.

## 5. Check for gaps

Go through the list from step 1, not through the notes. Each pull request, each direct commit and each thing you noted about them is either in the notes or on a list of what you left out, with a reason.

Done when nothing on the list is unaccounted for, and the notes have no pull request that isn't on it.

## 6. Publish

Publishing creates the tag, which starts the image build. The tag can't be moved or deleted, so a mistake costs a version number.

Check that CI passed on the release commit. Then show the user:

- the full notes
- what you left out and why
- what the pull requests say has to be checked before the release, or isn't proven
- the version and the release commit

Wait for their OK to publish exactly this. Then:

```sh
gh api repos/{owner}/{repo}/releases -f tag_name=v<version> -f name=v<version> \
  -f target_commitish=<full SHA of the release commit> \
  -F prerelease=<true for a test version, otherwise false> -F body=@<notes file>
```

If GitHub refuses it, give the user the notes file and a link to `https://github.com/oBusk/komodo-mailgun-alerter/releases/new` with the `tag`, `target`, `title` and `prerelease` filled in.

Done when the release is published and its tag is on the release commit.

## 7. Check the image

Wait for the tag's run of `publish.yml`. If it failed by chance, run it again. If it needs a fix, that takes a new version, and the notes point to an image that doesn't exist. Tell the user, and suggest a warning on top of the notes and marking the previous release as the latest again.

Look at each tag that `publish.yml` gives this version, and at `:latest`:

```sh
docker buildx imagetools inspect ghcr.io/obusk/komodo-mailgun-alerter:<tag>
```

Done when you've seen all of this and told the user:

- The exact tag has each platform in `publish.yml`.
- **Final version:** its other tags, including `:latest`, have the same digest, and `releases/latest` is this release.
- **Test version:** the release is a prerelease, and `:latest` still has the digest of the previous version.

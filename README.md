# Github-Utils

A small Chrome extension with recent timestamp coloring and commit tag labels
for GitHub.

## Install

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select this folder: `~/Documents/Github-Utils`.
5. Refresh any GitHub tabs that were already open.

## Recent timestamps

Works on repository home pages and directory trees, such as
`https://github.com/owner/repository` and
`https://github.com/owner/repository/tree/main/src`.

- Highlights timestamps from the past seven days, plus older timestamps GitHub
  displays as **last week**, **1 week ago**, or their shortened English equivalents.
- Uses the actual timestamp to exclude future dates and dates at least 14 days
  old. A label such as **2 weeks ago** is not highlighted.
- Highlights timestamps in the repository home page's main content, including
  file and folder modification times, the latest commit, and release timestamps.
- Also works when browsing branches, tags, and nested folders under `/tree/`.
- Does not change timestamp colors on issues, pull requests, or commit history.
- Updates after GitHub's in-page navigation and dynamic content loading, and
  rechecks timestamps every minute while the tab is active.
- Keeps GitHub's original labels, links, and date tooltips unchanged.
- Changes only the text color to GitHub's theme-aware orange, without adding a
  background, capsule, or extra bolding.

## Commit tags

On commit-list pages such as `https://github.com/owner/repository/commits/main`,
each tagged commit gets clickable tag labels beside its title. Multiple tags on
the same commit are all shown. Labels refer to tags pointing directly to that
commit, not every later tag whose history contains it.

The extension reads the repository's GitHub tags pages, following pagination and
displaying matches as they arrive. This also works with lightweight and annotated
tags, and with private repositories accessible through your current GitHub
browser session. Large tag lists can take longer to finish loading.

Tag information is cached for the lifetime of the page. Use **Refresh** beside
the tag-loading status to check for newly created, moved, or deleted tags.
Loading failures are shown there with a **Retry** button; a failed or unfinished
load does not mean a commit has no tags. Leaving the commits page cancels any
unfinished requests.

Only `github.com` is supported. Requests go only to the repository's own GitHub
tags pages. The extension collects no data, sends nothing to third parties, and
needs no API token or extra permissions. It has no popup or settings yet.

After editing the extension, click its **Reload** button in `chrome://extensions`
and refresh the GitHub page.

# Github-Utils

A small Chrome extension that highlights recent timestamps in orange on GitHub
repository home pages and directory trees, such as
`https://github.com/owner/repository` and
`https://github.com/owner/repository/tree/main/src`.

## Install

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select this folder: `~/Documents/Github-Utils`.
5. Refresh any GitHub tabs that were already open.

## Behavior

- Highlights timestamps from the past seven days, plus older timestamps GitHub
  displays as **last week**, **1 week ago**, or their shortened English equivalents.
- Uses the actual timestamp to exclude future dates and dates at least 14 days
  old. A label such as **2 weeks ago** is not highlighted.
- Highlights timestamps in the repository home page's main content, including
  file and folder modification times, the latest commit, and release timestamps.
- Also works when browsing branches, tags, and nested folders under `/tree/`.
- Leaves other pages, including issues, pull requests, and commit history, alone.
- Updates after GitHub's in-page navigation and dynamic content loading, and
  rechecks timestamps every minute while the tab is active.
- Keeps GitHub's original labels, links, and date tooltips unchanged.
- Changes only the text color to GitHub's theme-aware orange, without adding a
  background, capsule, or extra bolding.

Only `github.com` is supported. The extension runs locally, makes no network
requests, collects no data, and needs no account, API token, or extra permissions.
It has no popup or settings yet.

After editing the extension, click its **Reload** button in `chrome://extensions`
and refresh the GitHub page.

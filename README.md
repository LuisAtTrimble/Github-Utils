# Github-Utils

A small Chrome extension with recent timestamp coloring, commit tag popovers,
a repository-label slash command, and self-hosted runner status on GitHub.

See [CHANGELOG.md](CHANGELOG.md) for version history and release notes.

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
each tagged commit gets a tag icon between the copy-hash and browse-directory
buttons, matching GitHub's existing button style. Click it to open a small popover
with all of that commit's tags as clickable links. Click outside, press Escape,
or click the icon again to dismiss it.
The popover fades and slides in and out, unless reduced motion is enabled in your
system settings.

Tags point directly to that commit, not every later tag whose history contains
it. Commits without tags do not get a tag button.

Only tags matching the commits displayed on the current page are shown and
counted. The extension uses those commits' dates to stop following tag pages once
it passes the oldest displayed commit, rather than indexing the whole repository.
Commits sharing that boundary date are included.

This works with lightweight and annotated tags and with private repositories
accessible through your current GitHub browser session. Changing commit pages or
filters cancels the previous lookup and checks the newly displayed commit set.

Tag information is cached per displayed commit set for the lifetime of the page.
Fetched tag pages are also shared across commit views, so **Next** reuses earlier
lookups and fetches only additional history as needed. This cache lasts through
GitHub's in-page navigation and resets on a full page reload.
Use **Refresh** beside the tag-loading status to clear the repository's cached
tag pages and commit mappings and check for newly created, moved, or deleted tags.
Loading failures are shown there with a **Retry** button; a failed or unfinished
load does not mean a commit has no tags. **Retry** reuses successfully loaded tag
pages and retries the failed request. Leaving the commits page cancels any
unfinished requests without discarding successfully fetched pages.

## Self-hosted runner status

On a repository's **Actions → Runners → Self hosted** tab, Github-Utils adds
an **Idle**, **Active**, or **Offline** pill after the runner's labels when it
can match the runner to the same repository's **Settings → Actions → Runners**
list, including organization runners shared with the repository. A green,
amber, or gray dot matches the status colors in GitHub Settings. The extension
uses your existing GitHub browser session and only reads the settings page;
your account must already be able to open it.

The extension matches by runner ID when available on both lists, otherwise
by an exact name that is unique in both lists. A missing, ambiguous, or
unreadable status leaves the row unchanged. **Offline** is shown only when
GitHub explicitly reports it. Status is a snapshot from when you open the
tab; reload the page for a fresh snapshot. While statuses load, a dot-only
placeholder cycles through the status colors. When the status arrives, the
dot slides aside to reveal the text. Reduced motion disables both animations.

### Link Active runners to workflow jobs (optional)

With the local helper installed, an **Active** pill links to the in-progress
job when the GitHub Actions Jobs API identifies one matching runner in the
current repository. When a runner ID is unavailable, the job must request the
`self-hosted` label and match the runner by a unique name. If the runner is busy
elsewhere, the match is ambiguous, or the helper cannot read the jobs, the status
remains plain text. The status and job lookups start together; statuses can
appear before their job links are ready.

On macOS, sign in to `gh` on `github.com` with the same account as your browser.
Run the following from the checkout, substituting the extension ID shown by
Developer mode on your browser's extensions page:

```sh
python3 native/actions_jobs.py --install \
  "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts" \
  YOUR_EXTENSION_ID
```

Dia on macOS uses the same native messaging directory as Google Chrome. Reload
the extension and refresh the runners tab. Run the installer again if you move
the extension, change its ID, or update the helper.

The extension uses the `nativeMessaging` permission to reach this helper.
The helper makes read-only GitHub REST API requests via `gh`; the extension
does not receive or store the CLI's credentials.

## Labels slash command

When writing or editing a PR description, comment, or review comment, type `/`
at the start of a line and choose **Labels**, or type `/label` and press **Enter**.
A small picker opens with the repository's labels. Search by label name or
description, then click a label or use the arrow keys and **Enter** to insert its
URL. `/labels` also works.

The suggestion uses GitHub's original slash-menu shell, command-item markup,
selection colors, caret positioning, and keyboard navigation. It stays in that
same menu for matching prefixes such as `/lab`, even when no built-in command
matches; there is no separate replacement suggestion popup.

For example, choosing `status:ready` in `owner/repository` inserts:
`https://github.com/owner/repository/labels/status%3Aready`.

The URL replaces just the slash command, preserving the rest of the draft. It
does not apply the label to the PR or submit a comment. **Escape**, **Close**, or
clicking outside cancels without changing the draft. Existing slash commands
remain available, and new PR descriptions on the compare page are supported.
In **Finish your review** on `/pull/123/changes`, the picker stays inside the
review overlay: typing, arrow keys, and clicking a label work without dismissing
or submitting the review. Escape closes only the label picker and restores focus
to the review draft.
If an editor has no native slash menu, the direct `/label` + **Enter** shortcut
still opens the label picker.

Labels load only when the picker is opened, using your current GitHub session
for private repositories. All label pages are followed and the finished list is
cached per repository until the page is reloaded. Use **Refresh** to reload it;
loading failures show **Retry**. Closing the picker cancels unfinished loading.

Only `github.com` is supported. Requests go only to the repository's own GitHub
commit-list metadata, tags, labels, native slash-command menu, runner settings
pages, and (via the optional local helper) GitHub Actions API.
A small page-world content script controls GitHub's existing menu; label loading
and draft insertion remain in the extension's isolated content script. The
extension sends nothing to third parties and does not store API credentials.
It has no toolbar popup or settings page.

After editing the extension, click its **Reload** button in `chrome://extensions`
and refresh the GitHub page.

To check runner status behavior locally, serve this folder and open
`tests/runner-status.html` in Chrome. It uses synthetic markup and does not
contact GitHub or verify the live runner page layout.

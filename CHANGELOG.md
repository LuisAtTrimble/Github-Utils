# Changelog

All versioned changes to Github-Utils are recorded here, newest first.

## [0.5.4] - 2026-12-14

### Changed

- Reveal the status text as the loading dot slides to the start of the pill.

## [0.5.3] - 2026-12-14

### Fixed

- Keep loading dots from blinking or restarting when GitHub redraws the runner
  list after a reload.

## [0.5.2] - 2026-12-14

### Added

- Show a dot-only placeholder while runner statuses load. It cycles through
  the status colors and respects reduced-motion preferences.

## [0.5.1] - 2026-12-14

### Changed

- Start runner status and workflow job lookups together, and fetch jobs for
  different workflow runs in parallel to show Active links sooner.

## [0.5.0] - 2026-12-14

### Added

- Link **Active** runners to a confirmed in-progress GitHub Actions job using an
  optional local helper and the existing GitHub CLI login.

## [0.4.4] - 2026-12-14

### Changed

- Show each runner's status as a pill with a colored dot after its GitHub labels.

## [0.4.3] - 2026-12-14

### Fixed

- Keep runner statuses working after GitHub's in-page navigation when the
  repository metadata is missing or still points at the previous repository.

## [0.4.2] - 2026-12-14

### Changed

- Add a theme-aware dot before each runner status, matching GitHub's runner
  settings colors.

## [0.4.1] - 2026-12-14

### Fixed

- Read runner names from GitHub's shared-runner list and recognize repository
  Settings pages that identify the repository through the selected Settings tab.

## [0.4.0] - 2026-12-14

### Added

- Show **Idle**, **Active**, or **Offline** beside matched runners on a
  repository's **Actions → Runners → Self hosted** tab, using the current
  GitHub session to read runner settings. Leave rows unchanged when their
  status cannot be verified.

## [0.3.5] - 2026-11-12

### Fixed

- Reuse already fetched and parsed repository tag pages when browsing **Next**
  commit pages, fetching only the additional history needed instead of requesting
  the newest tag pages again each time.
- Keep tag counts and displayed results scoped to the current commit page.
- Resume failed tag loading using previously successful pages; do not cache
  failed requests.
- Make **Refresh** invalidate both tag-page data and other cached commit-page
  results for the repository so moved or deleted tags do not reappear.

## [0.3.4] - 2026-11-11

### Fixed

- Match GitHub's native blue selection highlight in the Labels picker, using
  theme-aware accent colors.
- Keep both the selected label's name and description white for readability,
  including while the selected row is hovered.

## [0.3.3] - 2026-10-28

### Fixed

- Keep the Labels picker inside the invoking editor's overlay so it works in
  **Finish your review** on PR `/changes` pages.
- Restore keyboard search, arrow-key navigation, and Enter selection within
  focus-trapped review dialogs.
- Prevent clicking a label from dismissing or submitting the review.
- Keep picker keyboard and click actions from reaching review-overlay handlers.
- Close only the Labels picker on Escape and restore focus to the review draft.
- Clean up the picker when its parent review overlay closes or becomes hidden.

## [0.3.2] - 2026-10-27

### Changed

- Use GitHub's original slash-menu controller and markup for Labels, including
  when it is the only matching command.
- Reuse the native menu header, command-item layout, selection colors, caret
  positioning, keyboard navigation, and accessibility behavior.
- Remove the separately styled fallback suggestion popup.
- Keep the direct `/label` + Enter shortcut available in editors without a
  native slash menu.

### Fixed

- Preserve the original menu shell for directly typed partial commands such as
  `/lab`, even when no built-in command matches.
- Show an explicit error if the native menu cannot be loaded, while leaving the
  direct label-picker shortcut usable.

## [0.3.1] - 2026-10-27

### Fixed

- Put the Labels command subtitle on its own line below the title.
- Keep Labels visible for matching prefixes such as `/la` and `/lab` after
  GitHub removes its own empty search-results menu.
- Restore the native menu when other commands match again, without duplicating
  the Labels entry.
- Remove stale Labels suggestions when the query no longer matches.

## [0.3.0] - 2026-10-27

### Added

- Add a **Labels** slash-command entry to PR description, comment, and review
  editors, including newly mounted inline editors and new PR compare pages.
- Support `/label` or `/labels` followed by Enter to open a repository label
  picker.
- Search labels by name or description and select using the mouse or arrow keys
  and Enter.
- Insert the selected label's encoded plain URL in place of the slash command;
  for example, `status:ready` becomes
  `https://github.com/owner/repository/labels/status%3Aready`.
- Preserve the rest of the draft, support native text undo, and avoid applying
  labels or submitting PRs, comments, or reviews.
- Cancel with Escape, Close, or an outside click without changing the draft.
- Load all repository label pages on demand using the current GitHub session,
  including private repositories, with per-repository caching, Refresh, and Retry.
- Guard against overwriting a draft that changes while the picker is open.
- Support light and dark themes and narrow viewports.

## [0.2.4] - 2026-10-22

### Added

- Animate commit tag popovers opening and closing with a 140 ms fade and slide.
- Respect the system's reduced-motion preference.

## [0.2.3] - 2026-10-22

### Changed

- Keep and count only tags pointing to commits displayed on the current page.
- Stop following tag pages once their dates pass the oldest displayed commit,
  while including all tags on the boundary timestamp.
- Cache results per displayed commit set rather than for the whole repository.
- Cancel the previous lookup when the displayed commits change, including
  pagination and filtered views.
- Show loading progress for the displayed commit count and matching tags.

## [0.2.2] - 2026-10-22

### Fixed

- Follow explicit **Next** pagination links instead of treating every `after=`
  cursor as a forward link.
- Avoid following **Previous** links back to an already visited tags page, which
  caused the repeated-page error and left remaining commit tags unloaded.
- Stop correctly at the final tags page while retaining genuine cycle detection.

## [0.2.1] - 2026-10-22

### Changed

- Replace inline commit tag labels with a tag icon between **Copy hash** and
  **Browse repository at this point**, using GitHub's existing button style.
- Show all of a commit's tag links in a small popover when the icon is clicked.

### Added

- Dismiss the popover with Escape, an outside click, or another click on the icon.
- Support keyboard focus, accessible expanded state, and one open tag popover
  at a time.
- Keep the popover within the viewport and scroll long tag lists.

## [0.2.0] - 2026-10-22

### Added

- Show clickable tag labels beside commit titles on repository commit-list pages.
- Show multiple tags pointing directly to the same commit, rather than tags
  whose histories merely contain it.
- Read GitHub's tags pages with pagination, supporting lightweight and annotated
  tags and private repositories through the existing browser session.
- Cache loaded tag mappings and provide loading status, Refresh, and Retry.
- Match full commit hashes and update labels as rows are loaded or reused.
- Cancel unfinished tag requests when leaving the commit list.

## [0.1.0] - 2026-10-22

### Added

- Initial unpacked Chrome Manifest V3 extension.
- Color recent timestamps on repository home pages and `/tree/` pages, including
  branches, tags, and nested directories.
- Include timestamps from the past seven days and older timestamps displayed as
  **last week**, **1 week ago**, or their shortened English equivalents.
- Exclude future dates, timestamps at least 14 days old, and labels such as
  **2 weeks ago**.
- Use theme-aware orange text without a background capsule, shadow, or extra
  bolding, preserving GitHub's original labels and date tooltips.
- Update after GitHub's in-page navigation and dynamic content changes, and
  recheck timestamps every minute.
- Include installation instructions and initialize the local Git repository.

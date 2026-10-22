(() => {
  "use strict";

  const DAY = 24 * 60 * 60 * 1000;
  const HIGHLIGHT_CLASS = "github-utils-recent";
  const TIMESTAMP_SELECTOR =
    "relative-time[datetime], time-ago[datetime], time[datetime]";
  const LAST_WEEK_LABELS = new Set([
    "last week",
    "1 week ago",
    "a week ago",
    "one week ago",
    "1 wk. ago",
    "1 wk ago",
    "1wk",
    "1w",
    "1w ago",
  ]);

  let scheduled = false;

  function isRepositoryCodePage() {
    const repository = document.querySelector(
      'meta[name="octolytics-dimension-repository_nwo"]',
    )?.content;
    const rootPath = `/${repository}`;
    const treePrefix = `${rootPath}/tree/`;

    return (
      Boolean(repository) &&
      (location.pathname === rootPath ||
        location.pathname === `${rootPath}/` ||
        (location.pathname.startsWith(treePrefix) &&
          location.pathname.length > treePrefix.length))
    );
  }

  function isRecent(timestamp, now) {
    const date = Date.parse(timestamp.getAttribute("datetime"));
    const age = now - date;

    if (!Number.isFinite(date) || age < 0 || age >= 14 * DAY) {
      return false;
    }
    if (age <= 7 * DAY) {
      return true;
    }

    // GitHub rounds its relative labels; do not treat every date under 14 days as last week.
    const renderedText =
      timestamp.shadowRoot?.querySelector('[part~="root"]')?.textContent ??
      timestamp.shadowRoot?.textContent ??
      timestamp.textContent;
    const label = renderedText.trim().toLowerCase().replace(/\s+/g, " ");
    return LAST_WEEK_LABELS.has(label);
  }

  function updateHighlights() {
    scheduled = false;
    const onRepositoryCodePage = isRepositoryCodePage();
    const now = Date.now();

    for (const timestamp of document.querySelectorAll(
      `${TIMESTAMP_SELECTOR}, .${HIGHLIGHT_CLASS}`,
    )) {
      timestamp.classList.toggle(
        HIGHLIGHT_CLASS,
        onRepositoryCodePage &&
          timestamp.closest("main") !== null &&
          isRecent(timestamp, now),
      );
    }
  }

  function scheduleUpdate() {
    if (!scheduled) {
      scheduled = true;
      window.setTimeout(updateHighlights, 50);
    }
  }

  const observer = new MutationObserver(scheduleUpdate);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["datetime", "content"],
  });

  for (const event of [
    "turbo:load",
    "turbo:render",
    "pjax:end",
    "soft-nav:end",
    "relative-time-updated",
  ]) {
    document.addEventListener(event, scheduleUpdate);
  }
  window.addEventListener("popstate", scheduleUpdate);
  window.navigation?.addEventListener("navigatesuccess", scheduleUpdate);
  document.addEventListener("visibilitychange", scheduleUpdate);
  window.setInterval(scheduleUpdate, 60 * 1000);

  updateHighlights();
})();

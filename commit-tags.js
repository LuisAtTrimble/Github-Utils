(() => {
  "use strict";

  const ROW_SELECTOR =
    'main [data-testid="commit-row-item"], main .js-commits-list-item';
  const cache = new Map();
  const tagPages = new Map();
  let active = null;
  let scheduled = false;
  let nextPopoverId = 0;

  function getRepository() {
    const repository = document.querySelector(
      'meta[name="octolytics-dimension-repository_nwo"]',
    )?.content;
    const path = `/${repository}/commits`;
    return repository &&
      (location.pathname === path || location.pathname.startsWith(`${path}/`))
      ? repository
      : null;
  }

  function getCommitHash(href, repository) {
    if (!href) return null;
    const url = new URL(href, location.origin);
    const prefix = `/${repository}/commit/`;
    if (url.origin !== location.origin || !url.pathname.startsWith(prefix)) {
      return null;
    }
    const hash = url.pathname.slice(prefix.length);
    return /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(hash)
      ? hash.toLowerCase()
      : null;
  }

  function getRowCommitHash(row, repository) {
    return getCommitHash(
      row.getAttribute("data-commit-link") ??
        row.querySelector('a[href*="/commit/"]')?.getAttribute("href"),
      repository,
    );
  }

  function getOldestCommitDate(payload, hashes) {
    const groups = payload?.commitsRefRoute?.commitGroups;
    if (!Array.isArray(groups)) return null;
    const dates = new Map();
    for (const group of groups) {
      for (const commit of group.commits ?? []) {
        if (!hashes.has(commit.oid)) continue;
        const date = Date.parse(commit.committedDate);
        if (Number.isFinite(date)) dates.set(commit.oid, date);
      }
    }
    return dates.size === hashes.size ? Math.min(...dates.values()) : null;
  }

  async function fetchGitHub(url, controller, headers) {
    const response = await fetch(url, {
      credentials: "same-origin",
      redirect: "error",
      headers,
      signal: AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(20_000),
      ]),
    });
    if (!response.ok) {
      throw new Error(`GitHub returned HTTP ${response.status}.`);
    }
    return response;
  }

  async function loadOldestCommitDate(state, controller) {
    const embedded = document.querySelector(
      'script[data-target="react-app.embeddedData"]',
    );
    if (embedded) {
      const data = JSON.parse(embedded.textContent);
      const date = getOldestCommitDate(data.payload, state.hashes);
      if (date !== null) return date;
    }

    const response = await fetchGitHub(state.url, controller, {
      Accept: "application/json",
      "X-Requested-With": "XMLHttpRequest",
      "GitHub-Verified-Fetch": "true",
    });
    const data = await response.json();
    const date = getOldestCommitDate(data.payload, state.hashes);
    if (date === null) {
      throw new Error("GitHub's dates for the displayed commits could not be read.");
    }
    return date;
  }

  function parsePage(html, url, repository) {
    const page = new DOMParser().parseFromString(html, "text/html");
    const pageRepository = page.querySelector(
      'meta[name="octolytics-dimension-repository_nwo"]',
    )?.content;
    if (pageRepository !== repository) {
      throw new Error("GitHub did not return the expected repository's tags page.");
    }

    const tags = [];
    const prefix = `/${repository}/releases/tag/`;
    for (const link of page.querySelectorAll("main h2 a[href]")) {
      const tagUrl = new URL(link.getAttribute("href"), url);
      if (
        tagUrl.origin !== location.origin ||
        !tagUrl.pathname.startsWith(prefix)
      ) {
        continue;
      }
      const row = link.closest(".Box-row");
      const hash = [...(row?.querySelectorAll("li.text-mono a[href]") ?? [])]
        .map(anchor => getCommitHash(anchor.getAttribute("href"), repository))
        .find(Boolean);
      const name = link.textContent.trim();
      if (!hash || !name || tagUrl.pathname.length === prefix.length) {
        throw new Error("A GitHub tag could not be matched to its commit.");
      }
      const timestamp = row.querySelector(
        "relative-time[datetime], time-ago[datetime], time[datetime]",
      );
      const date = Date.parse(timestamp?.getAttribute("datetime"));
      if (!Number.isFinite(date)) {
        throw new Error("A GitHub tag's date could not be read.");
      }
      tags.push({ hash, name, href: tagUrl.pathname, date });
    }

    if (
      tags.length === 0 &&
      !page.querySelector("main .blankslate .octicon-tag")
    ) {
      throw new Error("GitHub's tag list could not be read. Its layout may have changed.");
    }

    // Previous links also use after=, so the cursor alone does not indicate direction.
    const next =
      page.querySelector(
        'main .pagination a[rel~="next"]:not([aria-disabled="true"])',
      ) ??
      [...page.querySelectorAll(
        'main .pagination a[href]:not([aria-disabled="true"])',
      )].find(link =>
        /^next(?: page)?$/i.test(
          (link.getAttribute("aria-label") || link.textContent).trim(),
        ),
      );
    const nextUrl = next ? new URL(next.getAttribute("href"), url) : null;
    if (
      nextUrl &&
      (nextUrl.origin !== location.origin ||
        nextUrl.pathname !== `/${repository}/tags` ||
        !nextUrl.searchParams.get("after"))
    ) {
      throw new Error("GitHub returned an unexpected tags pagination link.");
    }
    return { tags, nextUrl };
  }

  function createTagIcon() {
    const namespace = "http://www.w3.org/2000/svg";
    const icon = document.createElementNS(namespace, "svg");
    icon.classList.add("octicon", "octicon-tag");
    icon.setAttribute("viewBox", "0 0 16 16");
    icon.setAttribute("width", "16");
    icon.setAttribute("height", "16");
    icon.setAttribute("aria-hidden", "true");
    icon.setAttribute("focusable", "false");
    const outline = document.createElementNS(namespace, "path");
    outline.setAttribute("d", "M2 2h5l7 7-5 5-7-7V2Z");
    outline.setAttribute("fill", "none");
    outline.setAttribute("stroke", "currentColor");
    outline.setAttribute("stroke-width", "1.5");
    outline.setAttribute("stroke-linejoin", "round");
    const hole = document.createElementNS(namespace, "circle");
    hole.setAttribute("cx", "4.5");
    hole.setAttribute("cy", "4.5");
    hole.setAttribute("r", "1");
    hole.setAttribute("fill", "currentColor");
    icon.append(outline, hole);
    return icon;
  }

  function createTagLink(tag, hash) {
    const link = document.createElement("a");
    link.className = "github-utils-commit-tag";
    link.href = tag.href;
    link.title = `Tag ${tag.name} points to ${hash.slice(0, 7)}`;
    link.textContent = tag.name;
    return link;
  }

  function getBrowseButton(row, repository, hash) {
    return (
      row.querySelector('[data-testid="commit-row-browse-repo"]') ??
      [...row.querySelectorAll("a[href]")].find(link => {
        const url = new URL(link.getAttribute("href"), location.origin);
        return (
          url.origin === location.origin &&
          url.pathname === `/${repository}/tree/${hash}`
        );
      })
    );
  }

  function positionPopover(popover) {
    const button = popover.parentElement?.querySelector(".github-utils-tags-button");
    if (!button || !popover.matches(":popover-open")) return;
    const anchor = button.getBoundingClientRect();
    const bounds = popover.getBoundingClientRect();
    const left = Math.max(
      8,
      Math.min(anchor.right - bounds.width, window.innerWidth - bounds.width - 8),
    );
    const below = anchor.bottom + 6;
    const top =
      below + bounds.height <= window.innerHeight - 8
        ? below
        : Math.max(8, anchor.top - bounds.height - 6);
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  }

  function createTagControl(tags, hash, browse) {
    const container = document.createElement("div");
    container.className = "github-utils-commit-tags";
    const popover = document.createElement("div");
    popover.id = `github-utils-tags-popover-${++nextPopoverId}`;
    popover.className = "github-utils-tags-popover";
    popover.setAttribute("popover", "auto");
    popover.setAttribute("role", "dialog");
    popover.setAttribute("aria-label", `Tags for commit ${hash.slice(0, 7)}`);

    const button = document.createElement("button");
    button.type = "button";
    button.className = browse.className;
    button.classList.add("github-utils-tags-button");
    button.dataset.component = "IconButton";
    button.dataset.size = browse.getAttribute("data-size") ?? "small";
    button.dataset.variant = browse.getAttribute("data-variant") ?? "invisible";
    button.setAttribute("popovertarget", popover.id);
    button.setAttribute("aria-controls", popover.id);
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute(
      "aria-label",
      `Show ${tags.length} ${tags.length === 1 ? "tag" : "tags"} for commit ${hash.slice(0, 7)}`,
    );
    button.title = `Show tags (${tags.length})`;
    button.append(createTagIcon());

    const heading = document.createElement("div");
    heading.className = "github-utils-tags-popover-heading";
    heading.textContent = `Tags (${tags.length})`;
    const list = document.createElement("ul");
    for (const tag of tags) {
      const item = document.createElement("li");
      item.append(createTagLink(tag, hash));
      list.append(item);
    }
    list.querySelector("a").setAttribute("autofocus", "");
    popover.append(heading, list);
    popover.addEventListener("toggle", event => {
      button.setAttribute("aria-expanded", String(event.newState === "open"));
      if (event.newState === "open") positionPopover(popover);
    });
    container.append(button, popover);
    return container;
  }

  function render(state) {
    if (active !== state || getRepository() !== state.repository) return;
    const rows = [...document.querySelectorAll(ROW_SELECTOR)];
    if (rows.length === 0) return;

    let missingActions = false;
    for (const row of rows) {
      const hash = getRowCommitHash(row, state.repository);
      const tags = [...(state.tags.get(hash)?.values() ?? [])];
      const existing = row.querySelector(".github-utils-commit-tags");
      const key = JSON.stringify([state.repository, hash, tags]);
      const browse = tags.length
        ? getBrowseButton(row, state.repository, hash)
        : null;
      if (existing?.dataset.key === key && browse) {
        if (existing.nextElementSibling !== browse) browse.before(existing);
        continue;
      }
      existing?.remove();
      if (tags.length === 0) continue;
      if (!browse) {
        missingActions = true;
        continue;
      }

      const container = createTagControl(tags, hash, browse);
      container.dataset.key = key;
      browse.before(container);
    }

    let status = document.querySelector(".github-utils-tags-status");
    if (!status) {
      status = document.createElement("div");
      status.className = "github-utils-tags-status";
      const label = document.createElement("span");
      label.setAttribute("role", "status");
      label.setAttribute("aria-live", "polite");
      const button = document.createElement("button");
      button.type = "button";
      status.append(label, button);
      const list =
        rows[0].closest("[data-clip-sidebar], .commits-list") ??
        rows[0].closest("ol, ul") ??
        rows[0];
      list.before(status);
    }
    const label = status.querySelector("span");
    const message =
      state.status === "error"
        ? `Could not load all commit tags: ${state.error}`
        : missingActions
          ? "Some tag buttons could not be placed. GitHub's commit layout may have changed."
          : state.status === "loading"
            ? `Loading tags for ${state.hashes.size} commits (${state.count} matching)...`
            : `Commit tags: ${state.count} loaded.`;
    if (label.textContent !== message) label.textContent = message;
    const button = status.querySelector("button");
    const action = state.status === "error" ? "Retry" : "Refresh";
    if (button.textContent !== action) button.textContent = action;
    button.disabled = state.status === "loading";
    button.onclick = () => loadTags(state, state.status !== "error");
  }

  async function loadTags(state, refresh = false) {
    if (state !== active || state.status === "loading") return;
    if (refresh) {
      tagPages.delete(state.repository);
      for (const [key, entry] of cache) {
        if (entry.repository === state.repository && entry !== state) {
          cache.delete(key);
        }
      }
    }
    if (!tagPages.has(state.repository)) {
      tagPages.set(state.repository, new Map());
    }
    const pages = tagPages.get(state.repository);
    const controller = new AbortController();
    state.controller = controller;
    state.status = "loading";
    state.tags = new Map();
    state.count = 0;
    state.error = null;
    render(state);

    try {
      const oldestCommitDate = await loadOldestCommitDate(state, controller);
      let url = new URL(`/${state.repository}/tags`, location.origin);
      const visited = new Set();
      while (url) {
        if (visited.has(url.href)) {
          throw new Error("GitHub's tags pagination repeated a page.");
        }
        visited.add(url.href);
        let page = pages.get(url.href);
        if (!page) {
          const response = await fetchGitHub(url, controller, {
            Accept: "text/html",
          });
          page = parsePage(await response.text(), url, state.repository);
          controller.signal.throwIfAborted();
          // Reuse fetched pages when Next needs to continue further back in history.
          pages.set(url.href, page);
        }
        const previousCount = state.count;
        for (const tag of page.tags) {
          if (!state.hashes.has(tag.hash)) continue;
          if (!state.tags.has(tag.hash)) state.tags.set(tag.hash, new Map());
          const tags = state.tags.get(tag.hash);
          if (!tags.has(tag.href)) {
            tags.set(tag.href, tag);
            state.count += 1;
          }
        }
        if (state.count !== previousCount) render(state);
        // GitHub lists tags newest first. Keep equal dates to include every boundary tag.
        url =
          page.tags.length && page.tags.at(-1).date < oldestCommitDate
            ? null
            : page.nextUrl;
      }
      state.status = "loaded";
    } catch (error) {
      if (controller.signal.aborted) return;
      state.status = "error";
      state.error = error.message;
      console.error("[Github-Utils] Unable to load commit tags.", error);
    } finally {
      if (!controller.signal.aborted) {
        state.controller = null;
        render(state);
      }
    }
  }

  function update() {
    scheduled = false;
    const repository = getRepository();
    const hashes = new Set(
      [...document.querySelectorAll(ROW_SELECTOR)]
        .map(row => getRowCommitHash(row, repository))
        .filter(Boolean),
    );
    const key =
      repository && hashes.size
        ? JSON.stringify([repository, [...hashes].sort()])
        : null;
    if (active?.key !== key) {
      if (active?.status === "loading") {
        active.controller.abort();
        cache.delete(active.key);
      }
      active = null;
      for (const element of document.querySelectorAll(
        ".github-utils-commit-tags, .github-utils-tags-status",
      )) {
        element.remove();
      }
    }
    if (!key) return;
    if (!cache.has(key)) {
      cache.set(key, {
        key,
        repository,
        hashes,
        url: location.href,
        status: "idle",
        tags: new Map(),
        count: 0,
      });
    }
    active = cache.get(key);
    if (active.status === "idle") {
      void loadTags(active);
    } else {
      render(active);
    }
  }

  function scheduleUpdate() {
    if (!scheduled) {
      scheduled = true;
      window.setTimeout(update, 50);
    }
  }

  function onNavigation() {
    for (const popover of document.querySelectorAll(
      ".github-utils-tags-popover:popover-open",
    )) {
      popover.hidePopover();
    }
    scheduleUpdate();
  }

  function repositionPopover() {
    const popover = document.querySelector(".github-utils-tags-popover:popover-open");
    if (popover) positionPopover(popover);
  }

  new MutationObserver(scheduleUpdate).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["href", "data-commit-link", "content"],
  });
  for (const event of ["turbo:load", "turbo:render", "pjax:end", "soft-nav:end"]) {
    document.addEventListener(event, onNavigation);
  }
  window.addEventListener("popstate", onNavigation);
  window.navigation?.addEventListener("navigatesuccess", onNavigation);
  window.addEventListener("resize", repositionPopover);
  document.addEventListener("scroll", repositionPopover, true);
  update();
})();

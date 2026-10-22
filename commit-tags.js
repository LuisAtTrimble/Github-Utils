(() => {
  "use strict";

  const ROW_SELECTOR =
    'main [data-testid="commit-row-item"], main .js-commits-list-item';
  const cache = new Map();
  let active = null;
  let scheduled = false;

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
      tags.push({ hash, name, href: tagUrl.pathname });
    }

    if (
      tags.length === 0 &&
      !page.querySelector("main .blankslate .octicon-tag")
    ) {
      throw new Error("GitHub's tag list could not be read. Its layout may have changed.");
    }

    const next = page.querySelector(
      'main .pagination a[rel~="next"], main .pagination a[href*="after="]',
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

  function createTagLink(tag, hash) {
    const link = document.createElement("a");
    link.className = "github-utils-commit-tag";
    link.href = tag.href;
    link.title = `Tag ${tag.name} points to ${hash.slice(0, 7)}`;
    link.setAttribute("aria-label", `Tag ${tag.name}`);

    const namespace = "http://www.w3.org/2000/svg";
    const icon = document.createElementNS(namespace, "svg");
    icon.setAttribute("viewBox", "0 0 16 16");
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    icon.setAttribute("aria-hidden", "true");
    const outline = document.createElementNS(namespace, "path");
    outline.setAttribute("d", "M2 2h5l7 7-5 5-7-7V2Z");
    outline.setAttribute("fill", "none");
    outline.setAttribute("stroke", "currentColor");
    outline.setAttribute("stroke-linejoin", "round");
    const hole = document.createElementNS(namespace, "circle");
    hole.setAttribute("cx", "4.5");
    hole.setAttribute("cy", "4.5");
    hole.setAttribute("r", "1");
    hole.setAttribute("fill", "currentColor");
    icon.append(outline, hole);
    link.append(icon, document.createTextNode(tag.name));
    return link;
  }

  function render(state) {
    if (active !== state || getRepository() !== state.repository) return;
    const rows = [...document.querySelectorAll(ROW_SELECTOR)];
    if (rows.length === 0) return;

    for (const row of rows) {
      const href =
        row.getAttribute("data-commit-link") ??
        row.querySelector('a[href*="/commit/"]')?.getAttribute("href");
      const hash = getCommitHash(href, state.repository);
      const tags = [...(state.tags.get(hash)?.values() ?? [])];
      const existing = row.querySelector(".github-utils-commit-tags");
      const key = JSON.stringify([state.repository, hash, tags]);
      if (existing?.dataset.key === key) continue;
      existing?.remove();
      if (tags.length === 0) continue;

      const container = document.createElement("span");
      container.className = "github-utils-commit-tags";
      container.dataset.key = key;
      container.setAttribute("role", "group");
      container.setAttribute("aria-label", "Tags pointing to this commit");
      container.append(...tags.map(tag => createTagLink(tag, hash)));
      const title = row.querySelector("h4, .commit-title") ?? row;
      title.append(container);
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
        : state.status === "loading"
          ? `Loading commit tags (${state.count} found)...`
          : `Commit tags: ${state.count} loaded.`;
    if (label.textContent !== message) label.textContent = message;
    const button = status.querySelector("button");
    const action = state.status === "error" ? "Retry" : "Refresh";
    if (button.textContent !== action) button.textContent = action;
    button.disabled = state.status === "loading";
    button.onclick = () => loadTags(state);
  }

  async function loadTags(state) {
    if (state !== active || state.status === "loading") return;
    const controller = new AbortController();
    state.controller = controller;
    state.status = "loading";
    state.tags = new Map();
    state.count = 0;
    state.error = null;
    render(state);

    try {
      let url = new URL(`/${state.repository}/tags`, location.origin);
      const visited = new Set();
      while (url) {
        if (visited.has(url.href)) {
          throw new Error("GitHub's tags pagination repeated a page.");
        }
        visited.add(url.href);
        const response = await fetch(url, {
          credentials: "same-origin",
          redirect: "error",
          headers: { Accept: "text/html" },
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(20_000),
          ]),
        });
        if (!response.ok) {
          throw new Error(`GitHub returned HTTP ${response.status}.`);
        }
        const page = parsePage(await response.text(), url, state.repository);
        for (const tag of page.tags) {
          if (!state.tags.has(tag.hash)) state.tags.set(tag.hash, new Map());
          const tags = state.tags.get(tag.hash);
          if (!tags.has(tag.href)) {
            tags.set(tag.href, tag);
            state.count += 1;
          }
        }
        render(state);
        url = page.nextUrl;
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
    if (active?.repository !== repository) {
      if (active?.status === "loading") {
        active.controller.abort();
        cache.delete(active.repository);
      }
      active = null;
      for (const element of document.querySelectorAll(
        ".github-utils-commit-tags, .github-utils-tags-status",
      )) {
        element.remove();
      }
    }
    if (!repository || !document.querySelector(ROW_SELECTOR)) return;
    if (!cache.has(repository)) {
      cache.set(repository, { repository, status: "idle", tags: new Map(), count: 0 });
    }
    active = cache.get(repository);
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

  new MutationObserver(scheduleUpdate).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["href", "data-commit-link", "content"],
  });
  for (const event of ["turbo:load", "turbo:render", "pjax:end", "soft-nav:end"]) {
    document.addEventListener(event, scheduleUpdate);
  }
  window.addEventListener("popstate", scheduleUpdate);
  window.navigation?.addEventListener("navigatesuccess", scheduleUpdate);
  update();
})();

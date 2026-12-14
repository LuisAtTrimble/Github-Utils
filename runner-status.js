(() => {
  "use strict";

  const REPOSITORY_META = 'meta[name="octolytics-dimension-repository_nwo"]';
  const ROW = '[data-testid="runner-row"], .Box-row, tr, [role="row"], li, [role="listitem"]';
  const NAME = '[data-runner-name], [data-testid="runner-name"]';
  const LIST_TITLE = "[data-listview-item-title-container]";
  const SETTINGS_NAME = ".h4 > .d-flex.flex-wrap > .css-truncate-target";
  const LABEL = '.Label, [data-component="Label"], [data-testid="runner-label"]';
  const PRIMARY_TEXT = 'h3, h4, th[scope="row"], [role="rowheader"], strong, .text-bold, .ListItem-title';
  const STATUS = '[data-runner-status], [data-testid="runner-status"], [role="status"]';
  const BADGE = "github-utils-runner-status";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const STATUSES = new Map([
    ["idle", "Idle"],
    ["active", "Active"],
    ["offline", "Offline"],
  ]);
  let active = null;
  let scheduled = false;

  function getRepository() {
    if (location.origin !== "https://github.com") return null;
    const tabs = new URLSearchParams(location.search).getAll("tab");
    if (tabs.length !== 1 || tabs[0] !== "self-hosted") return null;
    const repository = /^\/([\w.-]+\/[\w.-]+)\/actions\/runners\/?$/i
      .exec(location.pathname)?.[1];
    if (!repository) return null;

    const expected = repository.toLowerCase();
    const meta = document.querySelector(REPOSITORY_META)?.content;
    if (meta?.toLowerCase() === expected) return repository;

    // In-page navigation can update the repository header before the document head.
    const actions = document.querySelector(
      'header nav a[data-tab-item="actions"][aria-current="page"][href]',
    );
    const href = actions?.getAttribute("href");
    if (!href || !URL.canParse(href, location.href)) return null;
    const url = new URL(href, location.href);
    return url.origin === location.origin && url.pathname.toLowerCase() === `/${expected}/actions`
      ? repository : null;
  }

  function elementsIn(row, selector) {
    return [...row.querySelectorAll(selector)].filter(element => element.closest(ROW) === row);
  }

  function getText(element) {
    return [...element.childNodes].map(node =>
      node.nodeType === Node.ELEMENT_NODE && node.classList.contains(BADGE)
        ? ""
        : node.textContent,
    ).join("").trim();
  }

  function getStatus(row) {
    const fields = elementsIn(row, STATUS);
    if (row.hasAttribute("data-runner-status")) fields.unshift(row);
    if (!fields.length && row instanceof HTMLTableRowElement) {
      const headings = row.closest("table")?.tHead?.rows[0]?.cells ?? [];
      const columns = [...headings].filter(cell => getText(cell) === "Status");
      if (columns.length === 1 &&
          [...headings].every(cell => cell.colSpan === 1) &&
          [...row.cells].every(cell => cell.colSpan === 1) &&
          row.cells[columns[0].cellIndex]) {
        fields.push(row.cells[columns[0].cellIndex]);
      }
    }
    if (!fields.length) {
      // An indicator can identify a status; a chip with the same text may be a custom label.
      fields.push(...elementsIn(row,
        'span:has(> svg.octicon-dot-fill, > svg.octicon-circle-slash), ' +
        'div:has(> svg.octicon-dot-fill, > svg.octicon-circle-slash)',
      )
        .filter(field => !field.closest(`${LABEL}, a, button, [role="menu"]`) &&
          STATUSES.has(getText(field).toLowerCase())));
    }
    const values = new Set(fields.map(field => STATUSES.get(
      (field.getAttribute("data-runner-status") ?? getText(field)).trim().toLowerCase(),
    )));
    return values.size === 1 ? values.values().next().value : undefined;
  }

  function getNativeNames(row, settings) {
    if (settings) {
      return row.matches("li.Box-row")
        ? elementsIn(row, SETTINGS_NAME).filter(element => !element.closest(LABEL))
        : [];
    }
    if (!row.matches("ul[data-listview-component] > li")) return [];
    // The metadata distinguishes individual self-hosted runners from scale sets.
    const selfHosted = [...row.children].some(child =>
      !child.matches(LIST_TITLE) && /\s\u00b7 Self-hosted$/i.test(getText(child)),
    );
    return selfHosted ? elementsIn(row, `${LIST_TITLE} > h5 > span:not(.${BADGE})`) : [];
  }

  function readRows(main, repository, pageUrl, settings = false) {
    const base = `/${repository}`.toLowerCase();
    const detailPaths = [`${base}/actions/runners/`, `${base}/settings/actions/runners/`];
    const rows = [];
    for (const row of main.querySelectorAll(ROW)) {
      const ids = new Set();
      const rowId = row.getAttribute("data-runner-id")?.trim();
      if (rowId) ids.add(rowId);
      const links = elementsIn(row, "a[href]");
      const details = links.filter(link => {
        const href = link.getAttribute("href");
        if (!URL.canParse(href, pageUrl)) return false;
        const url = new URL(href, pageUrl);
        const path = url.pathname.toLowerCase().replace(/\/$/, "");
        const prefix = detailPaths.find(candidate => path.startsWith(candidate));
        const id = prefix && path.slice(prefix.length);
        if (url.origin !== pageUrl.origin || !id || !/^\d+$/.test(id)) return false;
        ids.add(id);
        return true;
      });

      const explicitNames = elementsIn(row, NAME);
      const nativeNames = getNativeNames(row, settings);
      const runnerLabel = elementsIn(row, LABEL)
        .some(label => getText(label) === "self-hosted");
      if (!ids.size && !explicitNames.length && !nativeNames.length && !runnerLabel) continue;

      const nameFields = explicitNames.length ? explicitNames
        : details.length ? details
        : nativeNames.length ? nativeNames
        : elementsIn(row, PRIMARY_TEXT).filter(element => !element.closest(STATUS));
      const names = new Map();
      for (const element of nameFields) {
        const name = element.getAttribute("data-runner-name")?.trim() || getText(element);
        if (name) names.set(name, element);
      }
      rows.push({ ids, names, status: settings ? getStatus(row) : undefined });
    }
    return rows;
  }

  function indexRows(rows, field) {
    const index = new Map();
    for (const row of rows) {
      for (const key of row[field].keys()) {
        // Keep duplicates ambiguous, even if a duplicate has no recognized status.
        index.set(key, index.has(key) ? null : row);
      }
    }
    return index;
  }

  function matchRunner(row, visible, source) {
    if (row.ids.size > 1) return;
    const id = row.ids.values().next().value;
    if (id && visible.ids.get(id) !== row) return;
    if (id && source.ids.has(id)) {
      const match = source.ids.get(id);
      return match?.ids.size === 1 ? match : undefined;
    }

    if (row.names.size !== 1) return;
    const name = row.names.keys().next().value;
    if (visible.names.get(name) !== row) return;
    const match = source.names.get(name);
    if (match?.names.size !== 1 || match.ids.size > 1) return;

    // A name cannot claim a settings row that already has an ID match elsewhere.
    const sourceId = match.ids.values().next().value;
    if (!sourceId || (!id && !visible.ids.has(sourceId))) return match;
  }

  function getJobUrl(row, match, visible, { source, jobs }) {
    if (!jobs) return;
    const runnerId = match.ids.values().next().value ?? row.ids.values().next().value;
    if (runnerId && jobs.ids.has(runnerId)) return jobs.ids.get(runnerId)?.url;

    if (match.names.size !== 1) return;
    const name = match.names.keys().next().value;
    if (source.names.get(name) !== match) return;
    const job = jobs.names.get(name);
    if (!job?.selfHosted) return;
    const jobId = job.ids.values().next().value;
    if (!jobId || (!runnerId && !source.ids.has(jobId) && !visible.ids.has(jobId))) return job.url;
  }

  function render(rows, state) {
    const keep = new Set();
    const loading = state?.loadingSince !== undefined;
    if (state?.source || loading) {
      const visible = state.source && { ids: indexRows(rows, "ids"), names: indexRows(rows, "names") };
      const loadingDelay = loading ? `${state.loadingSince - performance.now()}ms` : null;
      for (const row of rows) {
        if (row.names.size !== 1) continue;
        const match = visible && matchRunner(row, visible, state.source);
        const status = match?.status;
        if (!status && !loading) continue;

        const name = row.names.values().next().value;
        const title = name.closest(LIST_TITLE);
        const inside = name.matches("h3, h4, th, td, [role='rowheader']");
        const container = title ?? (inside ? name : name.parentElement);
        const url = status === "Active" && !container?.closest("a")
          ? getJobUrl(row, match, visible, state) : undefined;
        const tag = url ? "a" : "span";
        let badge = title ? title.querySelector(`:scope > .${BADGE}`)
          : inside ? name.lastElementChild : name.nextElementSibling;
        const existing = badge?.classList.contains(BADGE);
        const wasLoading = existing && badge.dataset.status === "loading";
        const label = existing ? badge.firstElementChild : null;
        if (!existing || badge.localName !== tag) {
          const replacement = document.createElement(tag);
          replacement.className = BADGE;
          if (existing) {
            // Preserve a text reveal already in progress when the job link arrives.
            if (label) replacement.append(label);
            badge.replaceWith(replacement);
          }
          badge = replacement;
        }
        if (url && badge.href !== url) {
          badge.href = url;
          badge.setAttribute("aria-label", "Active: View workflow job");
        }
        if (status) {
          const text = label ?? document.createElement("span");
          if (!label) {
            text.className = `${BADGE}-text`;
            badge.append(text);
            if (wasLoading && !reducedMotion.matches) {
              text.animate([
                { inlineSize: "0px", marginInlineStart: "0px", opacity: 0, overflow: "clip" },
                { inlineSize: "max-content", marginInlineStart: "4px", opacity: 1, overflow: "clip" },
              ], { duration: 200, easing: "ease-out" });
            }
          }
          if (text.textContent !== status) text.textContent = status;
        }
        const statusKey = status?.toLowerCase() ?? "loading";
        if (badge.dataset.status !== statusKey) {
          badge.dataset.status = statusKey;
          if (!status) {
            badge.style.setProperty("--github-utils-runner-loading-delay", loadingDelay);
            badge.setAttribute("role", "img");
            badge.setAttribute("aria-label", "Loading runner status");
          } else {
            badge.style.removeProperty("--github-utils-runner-loading-delay");
            badge.removeAttribute("role");
            if (!url) badge.removeAttribute("aria-label");
          }
        }
        if (title) {
          if (title.lastElementChild !== badge) {
            if (badge.parentElement === title && title.moveBefore) title.moveBefore(badge, null);
            else title.append(badge);
          }
        } else if (!badge.parentElement) {
          if (inside) name.append(badge);
          else name.after(badge);
        }
        keep.add(badge);
      }
    }
    for (const badge of document.querySelectorAll(`.${BADGE}`)) {
      if (!keep.has(badge)) badge.remove();
    }
  }

  async function loadJobs(state, login) {
    state.jobsRequested = true;
    try {
      const response = await chrome.runtime.sendMessage({ type: "github-utils:active-jobs", login });
      if (state.controller.signal.aborted) return;
      if (!Array.isArray(response?.jobs)) {
        throw new Error(response?.error ?? "The local helper did not return a job list.");
      }
      if (response.repository?.toLowerCase() !== state.repository.toLowerCase()) {
        throw new Error("The local helper replied for a different repository.");
      }

      const path = `https://github.com/${state.repository}/actions/runs/`;
      const rows = response.jobs.map(job => {
        if (typeof job?.runId !== "string" || !/^[1-9]\d*$/.test(job.runId) ||
            typeof job.jobId !== "string" || !/^[1-9]\d*$/.test(job.jobId)) {
          throw new Error("The local helper returned an invalid run or job ID.");
        }
        const ids = new Set(typeof job.runnerId === "string" && /^[1-9]\d*$/.test(job.runnerId)
          ? [job.runnerId] : []);
        const names = new Set(typeof job.runnerName === "string" && job.runnerName
          ? [job.runnerName] : []);
        return { url: `${path}${job.runId}/job/${job.jobId}`, ids, names, selfHosted: job.selfHosted === true };
      });
      state.jobs = { ids: indexRows(rows, "ids"), names: indexRows(rows, "names") };
      scheduleUpdate();
    } catch (error) {
      if (!state.controller.signal.aborted) {
        console.warn("[Github-Utils] Unable to link active runner jobs.", error.message);
      }
    }
  }

  function nextSettingsPage(main, url) {
    const links = main.querySelectorAll(
      'a[rel~="next"][href], .pagination a[href], .paginate-container a[href], nav[aria-label="Pagination"] a[href]',
    );
    const next = new Set();
    for (const link of links) {
      if (link.getAttribute("aria-disabled") === "true" ||
          (!link.relList.contains("next") &&
            !/^next(?: page)?$/i.test(link.getAttribute("aria-label") || getText(link)))) continue;
      const destination = new URL(link.getAttribute("href"), url);
      if (destination.origin !== url.origin || destination.pathname !== url.pathname) {
        throw new Error("Unexpected runner settings pagination link.");
      }
      destination.hash = "";
      next.add(destination.href);
    }
    if (next.size > 1) throw new Error("Ambiguous runner settings pagination.");
    const href = next.values().next().value;
    return href ? new URL(href) : null;
  }

  function isRepositorySettings(page, repository, url) {
    const expected = repository.toLowerCase();
    const meta = page.querySelector(REPOSITORY_META)?.content;
    if (meta) return meta.toLowerCase() === expected;

    // Repository settings can omit the repository metadata; check the selected Settings tab.
    return [...page.querySelectorAll('header nav a[data-tab-item][aria-current="page"][href]')]
      .some(link => {
        const href = link.getAttribute("href");
        if (!URL.canParse(href, url)) return false;
        const target = new URL(href, url);
        return target.origin === url.origin && target.pathname.toLowerCase() === `/${expected}/settings`;
      });
  }

  async function loadStatuses(state) {
    const signal = AbortSignal.any([state.controller.signal, AbortSignal.timeout(20_000)]);
    const visited = new Set();
    const rows = [];
    let url = new URL(`/${state.repository}/settings/actions/runners`, location.origin);
    try {
      while (url) {
        if (visited.has(url.href)) throw new Error("Repeated runner settings page.");
        visited.add(url.href);
        const response = await fetch(url, {
          credentials: "same-origin",
          redirect: "error",
          cache: "no-store",
          headers: { Accept: "text/html" },
          signal,
        });
        if (!response.ok) throw new Error(`Runner settings returned HTTP ${response.status}.`);
        // Keep settings markup inert; never insert it into the Actions page.
        const template = document.createElement("template");
        template.innerHTML = await response.text();
        const page = template.content;
        const main = page.querySelector("main");
        if (!main || !isRepositorySettings(page, state.repository, url)) {
          throw new Error("GitHub did not return the expected runner settings page.");
        }
        rows.push(...readRows(main, state.repository, url, true));
        url = nextSettingsPage(main, url);
      }
      if (!rows.some(row => row.status)) {
        throw new Error("No recognized runner statuses on the settings page.");
      }
      signal.throwIfAborted();
      state.source = { ids: indexRows(rows, "ids"), names: indexRows(rows, "names") };
    } catch (error) {
      if (!state.controller.signal.aborted) {
        console.warn("[Github-Utils] Unable to read runner statuses.", error.message);
      }
    } finally {
      if (!state.controller.signal.aborted) scheduleUpdate();
      state.loadingSince = undefined;
    }
  }

  function update() {
    scheduled = false;
    const repository = getRepository();
    if (active && active.repository !== repository) {
      active.controller.abort();
      active = null;
      render([], null);
    }
    if (!repository) return;
    const main = document.querySelector("main");
    const rows = main ? readRows(main, repository, new URL(location.href)) : [];
    if (rows.length && !active) {
      active = { repository, controller: new AbortController(), source: null, loadingSince: performance.now() };
      void loadStatuses(active);
    }
    if (active && !active.jobsRequested) {
      const login = document.querySelector('meta[name="user-login"]')?.content;
      if (login) void loadJobs(active, login);
    }
    render(rows, active);
  }

  function scheduleUpdate() {
    if (!scheduled && (active || getRepository())) {
      scheduled = true;
      // Restore loading pills before paint if GitHub replaces the initial runner markup.
      if (active?.loadingSince !== undefined) queueMicrotask(update);
      else window.setTimeout(update, 50);
    }
  }

  new MutationObserver(scheduleUpdate).observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["href", "content", "aria-current", "data-runner-id", "data-runner-name"],
  });
  for (const event of ["turbo:load", "turbo:render", "turbo:frame-load", "pjax:end", "soft-nav:end"]) {
    document.addEventListener(event, scheduleUpdate);
  }
  window.addEventListener("popstate", scheduleUpdate);
  window.navigation?.addEventListener("navigatesuccess", scheduleUpdate);
  update();
})();

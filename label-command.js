(() => {
  "use strict";

  const EDITOR_SELECTOR = [
    "slash-command-expander textarea",
    'textarea[name="pull_request[body]"]',
    'textarea[name="comment[body]"]',
    'textarea[name="pull_request_review[body]"]',
    "textarea.js-comment-field",
    "textarea.js-comment-body",
    ".js-comment-edit-form textarea",
    ".js-inline-comment-form textarea",
    ".js-slash-command-surface textarea",
  ].join(", ");
  const cache = new Map();
  let command = null;
  let fallback = null;
  let picker = null;
  let dismissed = null;
  let optionId = 0;

  function getRepository() {
    const repository = document.querySelector(
      'meta[name="octolytics-dimension-repository_nwo"]',
    )?.content;
    if (!repository) return null;
    const path = location.pathname.slice(`/${repository}`.length);
    return location.pathname.startsWith(`/${repository}/`) &&
      (/^\/pull\/(?:\d+|new)(?:\/|$)/.test(path) ||
        /^\/compare(?:\/|$)/.test(path))
      ? repository
      : null;
  }

  function getCommand(editor) {
    const repository = getRepository();
    if (
      !repository ||
      !(editor instanceof HTMLTextAreaElement) ||
      !editor.matches(EDITOR_SELECTOR) ||
      editor.disabled ||
      editor.readOnly ||
      editor.selectionStart !== editor.selectionEnd
    ) {
      return null;
    }
    const end = editor.selectionStart;
    const match = /(?:^|\n)\/([a-z]*)$/i.exec(editor.value.slice(0, end));
    if (!match || !"labels".startsWith(match[1].toLowerCase())) return null;
    return {
      editor,
      repository,
      text: match[1],
      start: end - match[1].length - 1,
      end,
      value: editor.value,
    };
  }

  function createCommandOption(template) {
    const option = document.createElement("li");
    option.id = `github-utils-label-command-${++optionId}`;
    option.className = template?.className ?? "";
    option.classList.add("github-utils-label-command");
    option.setAttribute("role", "option");
    option.dataset.text = "Labels";
    const text = document.createElement("span");
    text.className = "github-utils-label-command-text";
    const name = document.createElement("strong");
    name.textContent = "Labels";
    const description = document.createElement("span");
    description.className = "github-utils-label-command-description";
    description.textContent = "Insert a repository label URL";
    text.append(name, description);
    option.append(text);
    return option;
  }

  function position(surface, editor) {
    if (!surface.matches(":popover-open") || !editor.isConnected) return;
    const anchor = editor.getBoundingClientRect();
    const width = surface.offsetWidth;
    const height = surface.offsetHeight;
    surface.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - width - 8))}px`;
    surface.style.top = `${
      anchor.bottom + height + 6 <= innerHeight - 8
        ? anchor.bottom + 6
        : Math.max(8, Math.min(anchor.top - height - 6, innerHeight - height - 8))
    }px`;
  }

  function removeFallback() {
    fallback?.remove();
    fallback = null;
  }

  function updateCommand() {
    if (picker) return;
    command = getCommand(document.activeElement);
    if (
      !command ||
      (dismissed?.editor === command.editor &&
        dismissed.value === command.value &&
        dismissed.end === command.end)
    ) {
      removeFallback();
      return;
    }
    const expander = command.editor.closest("slash-command-expander");
    const lists = [
      ...(expander?.querySelectorAll(".js-slash-command-menu-items") ?? []),
    ];
    const nativeList = lists.find(list =>
      [...list.querySelectorAll(
        '[role="option"]:not(.github-utils-label-command):not([aria-disabled="true"])',
      )].some(option => option.getClientRects().length > 0),
    );
    if (nativeList) {
      removeFallback();
      if (!nativeList.querySelector(".github-utils-label-command")) {
        const template = nativeList.querySelector('[role="option"]');
        nativeList.append(createCommandOption(template));
      }
      return;
    }
    for (const list of lists) {
      list.querySelector(".github-utils-label-command")?.remove();
    }
    // GitHub removes its own menu when no built-in command matches the query.
    if (!fallback) {
      fallback = document.createElement("ul");
      fallback.className = "github-utils-label-command-menu";
      fallback.setAttribute("popover", "manual");
      fallback.setAttribute("role", "listbox");
      fallback.setAttribute("aria-label", "Slash commands");
      const option = createCommandOption();
      option.setAttribute("aria-selected", "true");
      fallback.append(option);
      document.body.append(fallback);
      fallback.showPopover();
    }
    position(fallback, command.editor);
  }

  function parseLabels(html, url, repository) {
    const page = new DOMParser().parseFromString(html, "text/html");
    const embedded = page.querySelector(
      'script[data-target="react-app.embeddedData"]',
    );
    const repo = embedded
      ? JSON.parse(embedded.textContent).payload?.labelsRoute?.data?.repository
      : null;
    if (
      repo?.nameWithOwner !== repository ||
      !Array.isArray(repo.labels?.edges)
    ) {
      throw new Error("GitHub's repository label list could not be read.");
    }
    const labels = repo.labels.edges.map(({ node }) => {
      if (typeof node?.name !== "string" || !node.name) {
        throw new Error("GitHub returned an invalid label.");
      }
      return {
        name: node.name,
        description: typeof node.description === "string" ? node.description : "",
        color: /^[a-f0-9]{6}$/i.test(node.color) ? `#${node.color}` : null,
        url: `${location.origin}/${repository}/labels/${encodeURIComponent(node.name)}`,
      };
    });
    const next = page.querySelector(
      'main a[rel~="next"][href]:not([aria-disabled="true"])',
    );
    const nextUrl = next ? new URL(next.getAttribute("href"), url) : null;
    if (
      nextUrl &&
      (nextUrl.origin !== location.origin ||
        nextUrl.pathname !== `/${repository}/labels`)
    ) {
      throw new Error("GitHub returned an unexpected labels pagination link.");
    }
    return { labels, nextUrl, total: repo.labels.totalCount };
  }

  function renderLabels(state) {
    if (picker !== state) return;
    const query = state.search.value.trim().toLocaleLowerCase();
    const labels = state.labels.filter(label =>
      `${label.name} ${label.description}`.toLocaleLowerCase().includes(query),
    );
    state.list.replaceChildren();
    state.selected = labels.length ? 0 : -1;
    for (const label of labels) {
      const option = document.createElement("li");
      option.id = `github-utils-label-option-${++optionId}`;
      option.className = "github-utils-label-option";
      option.setAttribute("role", "option");
      const swatch = document.createElement("span");
      swatch.className = "github-utils-label-swatch";
      swatch.setAttribute("aria-hidden", "true");
      if (label.color) swatch.style.backgroundColor = label.color;
      const text = document.createElement("span");
      text.className = "github-utils-label-option-text";
      const name = document.createElement("strong");
      name.textContent = label.name;
      text.append(name);
      if (label.description) {
        const description = document.createElement("small");
        description.textContent = label.description;
        text.append(description);
      }
      option.append(swatch, text);
      option.addEventListener("mousedown", event => event.preventDefault());
      option.addEventListener("click", () => insertLabel(state, label));
      state.list.append(option);
    }
    state.visibleLabels = labels;
    selectOption(state, state.selected);
    state.status.textContent =
      state.error ??
      (state.loading
        ? `Loading labels (${state.labels.length} found)...`
        : labels.length
          ? `${labels.length} ${labels.length === 1 ? "label" : "labels"}`
          : state.labels.length
            ? "No matching labels."
            : "This repository has no labels.");
    state.action.hidden = state.loading;
    state.action.textContent = state.error ? "Retry" : "Refresh";
    position(state.surface, state.command.editor);
  }

  function selectOption(state, index) {
    state.selected = index;
    const options = [...state.list.children];
    for (const [position, option] of options.entries()) {
      option.setAttribute("aria-selected", String(position === index));
    }
    if (index >= 0) {
      state.search.setAttribute("aria-activedescendant", options[index].id);
      options[index].scrollIntoView({ block: "nearest" });
    } else {
      state.search.removeAttribute("aria-activedescendant");
    }
  }

  function closePicker(restoreFocus = false) {
    if (!picker) return;
    const state = picker;
    picker = null;
    state.controller?.abort();
    state.surface.remove();
    dismissed = getCommand(state.command.editor);
    if (restoreFocus && state.command.editor.isConnected) {
      state.command.editor.focus({ preventScroll: true });
    }
  }

  function insertLabel(state, label) {
    const { editor, value, start, end, repository } = state.command;
    if (
      !editor.isConnected ||
      editor.value !== value ||
      editor.disabled ||
      editor.readOnly ||
      getRepository() !== repository
    ) {
      state.error = "The draft changed. Close this picker and type /label again.";
      renderLabels(state);
      return;
    }
    closePicker();
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(start, end);
    const expected = value.slice(0, start) + label.url + value.slice(end);
    const inserted = document.execCommand("insertText", false, label.url);
    if (!inserted) {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      ).set;
      setter.call(editor, expected);
      editor.setSelectionRange(start + label.url.length, start + label.url.length);
      editor.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          composed: true,
          inputType: "insertText",
          data: label.url,
        }),
      );
    }
  }

  async function loadLabels(state, refresh = false) {
    state.controller?.abort();
    const controller = new AbortController();
    state.controller = controller;
    state.loading = true;
    state.error = null;
    state.labels = [];
    renderLabels(state);
    try {
      if (!refresh && cache.has(state.command.repository)) {
        state.labels = cache.get(state.command.repository);
      } else {
        const repository = state.command.repository;
        let url = new URL(`/${repository}/labels`, location.origin);
        const visited = new Set();
        const labels = new Map();
        let total;
        while (url) {
          if (visited.has(url.href)) {
            throw new Error("GitHub's labels pagination repeated a page.");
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
          if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}.`);
          const page = parseLabels(await response.text(), url, repository);
          for (const label of page.labels) labels.set(label.name, label);
          total = page.total;
          state.labels = [...labels.values()];
          renderLabels(state);
          url = page.nextUrl;
        }
        if (Number.isInteger(total) && state.labels.length !== total) {
          throw new Error("GitHub did not return all repository labels. Please retry.");
        }
        cache.set(repository, state.labels);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      state.error = `Could not load all labels: ${error.message}`;
      console.error("[Github-Utils] Unable to load repository labels.", error);
    } finally {
      if (!controller.signal.aborted) {
        state.loading = false;
        renderLabels(state);
      }
    }
  }

  function openPicker(context) {
    if (!context || picker) return;
    removeFallback();
    command = null;
    const surface = document.createElement("div");
    surface.className = "github-utils-label-picker";
    surface.setAttribute("popover", "auto");
    surface.setAttribute("role", "dialog");
    surface.setAttribute("aria-label", "Repository labels");
    const heading = document.createElement("div");
    heading.className = "github-utils-label-picker-heading";
    const title = document.createElement("strong");
    title.textContent = "Labels";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Close";
    cancel.addEventListener("click", () => closePicker(true));
    heading.append(title, cancel);
    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = "Find a label...";
    search.setAttribute("autofocus", "");
    search.setAttribute("role", "combobox");
    search.setAttribute("aria-label", "Find a repository label");
    search.setAttribute("aria-autocomplete", "list");
    search.setAttribute("aria-expanded", "true");
    const list = document.createElement("ul");
    list.id = `github-utils-label-list-${++optionId}`;
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", "Repository labels");
    search.setAttribute("aria-controls", list.id);
    const footer = document.createElement("div");
    footer.className = "github-utils-label-picker-footer";
    const status = document.createElement("span");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    const action = document.createElement("button");
    action.type = "button";
    footer.append(status, action);
    surface.append(heading, search, list, footer);
    const state = {
      command: context,
      surface,
      search,
      list,
      status,
      action,
      labels: [],
      visibleLabels: [],
      selected: -1,
    };
    picker = state;
    search.addEventListener("input", () => renderLabels(state));
    surface.addEventListener("keydown", event => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        closePicker(true);
      } else if (event.target === search) {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const count = state.visibleLabels.length;
          if (count) {
            selectOption(
              state,
              (state.selected + (event.key === "ArrowDown" ? 1 : -1) + count) % count,
            );
          }
        } else if (event.key === "Enter") {
          event.preventDefault();
          event.stopImmediatePropagation();
          if (state.selected >= 0) insertLabel(state, state.visibleLabels[state.selected]);
        }
      }
    });
    action.addEventListener("click", () => void loadLabels(state, true));
    surface.addEventListener("toggle", event => {
      if (event.newState === "closed" && picker === state) closePicker();
    });
    document.body.append(surface);
    surface.showPopover();
    search.focus({ preventScroll: true });
    void loadLabels(state);
  }

  document.addEventListener("mousedown", event => {
    if (event.target.closest?.(".github-utils-label-command")) event.preventDefault();
  }, true);
  document.addEventListener("click", event => {
    if (!event.target.closest?.(".github-utils-label-command")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openPicker(getCommand(document.activeElement) ?? command);
  }, true);
  document.addEventListener("keydown", event => {
    if (
      event.isComposing ||
      event.keyCode === 229 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey
    ) {
      return;
    }
    const context = getCommand(event.target);
    if (!context || picker) return;
    if (
      event.key === "Enter" &&
      (/^labels?$/i.test(context.text) || fallback)
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openPicker(context);
    } else if (event.key === "Escape" && fallback) {
      event.preventDefault();
      event.stopImmediatePropagation();
      dismissed = context;
      removeFallback();
    } else if (fallback && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener("input", event => {
    if (event.target.matches?.(EDITOR_SELECTOR)) {
      dismissed = null;
      updateCommand();
    }
  });
  document.addEventListener("focusin", () => {
    if (!picker) updateCommand();
  });
  document.addEventListener("selectionchange", () => {
    if (!picker && fallback) updateCommand();
  });
  new MutationObserver(() => {
    if (picker && !picker.command.editor.isConnected) closePicker();
    if (!picker) updateCommand();
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "hidden"],
  });
  const onNavigation = () => {
    closePicker();
    removeFallback();
    command = null;
    dismissed = null;
  };
  for (const event of ["turbo:load", "pjax:end", "soft-nav:end"]) {
    document.addEventListener(event, onNavigation);
  }
  window.addEventListener("popstate", onNavigation);
  window.navigation?.addEventListener("navigatesuccess", onNavigation);
  const reposition = () => {
    if (picker) position(picker.surface, picker.command.editor);
    if (fallback && command) position(fallback, command.editor);
  };
  window.addEventListener("resize", reposition);
  document.addEventListener("scroll", reposition, true);
})();

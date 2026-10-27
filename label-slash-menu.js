(() => {
  "use strict";

  const ENABLED_ATTRIBUTE = "data-github-utils-labels-enabled";
  const states = new WeakMap();
  let active = null;
  let optionId = 0;

  function getState(expander) {
    const source = expander.getAttribute("data-slash-command-url");
    if (!states.has(expander) || states.get(expander).source !== source) {
      states.get(expander)?.controller?.abort();
      states.set(expander, { expander, source, ready: false });
    }
    return states.get(expander);
  }

  function createOption(template) {
    const option = template.cloneNode(true);
    for (const element of option.querySelectorAll(
      "form, input, script, style, include-fragment",
    )) {
      element.remove();
    }
    for (const element of [option, ...option.querySelectorAll("*")]) {
      for (const attribute of [...element.attributes]) {
        if (
          attribute.name.startsWith("on") ||
          [
            "id", "data-url", "href", "action", "formaction", "aria-selected",
            "aria-labelledby", "aria-describedby", "aria-activedescendant",
            "data-combobox-option-default",
          ].includes(attribute.name)
        ) {
          element.removeAttribute(attribute.name);
        }
      }
      if (element instanceof HTMLButtonElement) element.type = "button";
    }
    const description = option.querySelector(".command-description");
    const walker = document.createTreeWalker(option, NodeFilter.SHOW_TEXT);
    let title;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (
        node.textContent.trim() &&
        !description?.contains(node) &&
        !node.parentElement.closest("svg, [hidden]")
      ) {
        title = node;
        break;
      }
    }
    if (!description || !title) {
      throw new Error("GitHub's slash command item layout could not be read.");
    }
    title.textContent = "Labels";
    description.textContent = "Insert a repository label URL";
    option.id = `github-utils-label-command-${++optionId}`;
    option.classList.add("github-utils-label-command");
    option.setAttribute("role", "option");
    option.setAttribute("data-text", "Labels");
    return option;
  }

  function captureTemplate(state, menu) {
    const list = menu.querySelector(".js-slash-command-menu-items");
    const template = list?.querySelector(
      '[role="option"]:not(.github-utils-label-command):not([aria-disabled="true"])',
    );
    if (!template) return false;
    state.option = createOption(template);
    state.shell = menu.cloneNode(true);
    state.shell.querySelector(".js-slash-command-menu-items").replaceChildren();
    return true;
  }

  function reportError(state, error) {
    if (state.controller?.signal.aborted) return;
    state.failed = true;
    console.error("[Github-Utils] Unable to extend GitHub's slash menu.", error);
    let status = state.expander.querySelector(".github-utils-label-menu-error");
    if (!status) {
      status = document.createElement("p");
      status.className = "github-utils-label-menu-error color-fg-danger f6";
      status.setAttribute("role", "status");
      state.expander.append(status);
    }
    status.textContent =
      `Could not extend GitHub's slash menu: ${error.message} ` +
      "You can still type /label and press Enter to open repository labels.";
  }

  async function loadTemplate(state) {
    if (state.controller || state.failed) return;
    const controller = new AbortController();
    state.controller = controller;
    try {
      const repository = document.querySelector(
        'meta[name="octolytics-dimension-repository_nwo"]',
      )?.content;
      const source = state.expander.getAttribute("data-slash-command-url");
      if (!repository || !source) {
        throw new Error("GitHub's native slash command source is unavailable.");
      }
      const url = new URL(source, location.origin);
      if (
        url.origin !== location.origin ||
        url.pathname !== `/${repository}/slash_apps`
      ) {
        throw new Error("GitHub's slash command source is unexpected.");
      }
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
      const page = new DOMParser().parseFromString(await response.text(), "text/html");
      const menu = page.querySelector(".js-slash-command-menu");
      if (!menu || !captureTemplate(state, menu)) {
        throw new Error("GitHub's native slash command menu could not be read.");
      }
    } catch (error) {
      if (!controller.signal.aborted) reportError(state, error);
    } finally {
      if (state.controller === controller) state.controller = null;
      if (!controller.signal.aborted && !state.failed) reconcile();
    }
  }

  function reconcile() {
    const editor = document.activeElement;
    const expander = editor?.closest?.("slash-command-expander");
    if (
      !(editor instanceof HTMLTextAreaElement) ||
      !expander?.hasAttribute(ENABLED_ATTRIBUTE)
    ) {
      if (active) {
        active.ready = false;
        active.controller?.abort();
        active = null;
      }
      return;
    }
    const state = getState(expander);
    if (active && active !== state) {
      active.ready = false;
      active.controller?.abort();
    }
    active = state;
    if (
      !state.ready ||
      state.value !== editor.value ||
      state.caret !== editor.selectionEnd ||
      state.failed
    ) {
      return;
    }
    const menu = [...expander.querySelectorAll(".js-slash-command-menu")]
      .find(element => element.getClientRects().length > 0);
    const list = menu?.querySelector(".js-slash-command-menu-items");
    try {
      if (list) {
        if (!list.querySelector(".github-utils-label-command")) {
          if (captureTemplate(state, menu)) {
            list.append(createOption(state.option));
          } else if (state.option) {
            list.append(createOption(state.option));
          }
        }
        return;
      }
      if (state.shell && state.option) {
        if (typeof expander.setMenu !== "function") {
          throw new Error("GitHub's native slash menu controls are unavailable.");
        }
        const replacement = state.shell.cloneNode(true);
        replacement.querySelector(".js-slash-command-menu-items")
          .append(createOption(state.option));
        expander.setMenu(replacement);
      } else if (state.query) {
        // A directly typed /label may have no native results from which to capture the shell.
        void loadTemplate(state);
      }
    } catch (error) {
      reportError(state, error);
    }
  }

  document.addEventListener("text-expander-change", event => {
    const expander = event.target;
    if (
      !expander.matches?.("slash-command-expander") ||
      !expander.hasAttribute(ENABLED_ATTRIBUTE) ||
      event.detail?.key !== "/" ||
      typeof event.detail.text !== "string" ||
      !"labels".startsWith(event.detail.text.toLowerCase())
    ) {
      return;
    }
    const editor = expander.querySelector("textarea");
    if (editor !== document.activeElement) return;
    const state = getState(expander);
    state.failed = false;
    expander.querySelector(".github-utils-label-menu-error")?.remove();
    state.ready = true;
    state.value = editor.value;
    state.caret = editor.selectionEnd;
    state.query = event.detail.text;
    queueMicrotask(reconcile);
  }, true);
  document.addEventListener("input", event => {
    const expander = event.target.closest?.("slash-command-expander");
    if (expander) {
      getState(expander).ready = false;
      expander.querySelector(".github-utils-label-menu-error")?.remove();
    }
  }, true);
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    const expander = event.target.closest?.("slash-command-expander");
    if (expander) {
      const state = getState(expander);
      state.ready = false;
      state.controller?.abort();
    }
  }, true);
  document.addEventListener("focusin", reconcile);
  new MutationObserver(reconcile).observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [ENABLED_ATTRIBUTE, "data-slash-command-url"],
  });
})();

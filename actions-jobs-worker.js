"use strict";

const inFlight = new Map();

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== "github-utils:active-jobs" ||
      sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab ||
      !URL.canParse(sender.url)) return;

  const url = new URL(sender.url);
  const repository = /^\/([a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100})\/actions\/runners\/?$/i
    .exec(url.pathname)?.[1];
  const tabs = url.searchParams.getAll("tab");
  if (url.origin !== "https://github.com" || !repository ||
      tabs.length !== 1 || tabs[0] !== "self-hosted" ||
      typeof message.login !== "string" || !/^[a-z0-9][a-z0-9_-]{0,38}$/i.test(message.login)) return;

  const key = `${repository.toLowerCase()}:${message.login.toLowerCase()}`;
  let lookup = inFlight.get(key);
  if (!lookup) {
    lookup = chrome.runtime.sendNativeMessage("com.github_utils.actions_jobs", {
      repository,
      login: message.login,
    }).finally(() => inFlight.delete(key));
    inFlight.set(key, lookup);
  }
  lookup.then(result => reply({ ...result, repository }), error => reply({ error: error.message }));
  return true;
});

const BLOCKED_SITES_KEY = "blockedSites";
const BLOCK_PAGE_PATH = "/homescreen.html";

function buildRules(sites) {
  return sites.map((site, index) => ({
    id: index + 1,
    priority: 1,
    action: {
      type: "redirect",
      redirect: { extensionPath: BLOCK_PAGE_PATH }
    },
    condition: {
      urlFilter: `||${site}^`,
      resourceTypes: ["main_frame"]
    }
  }));
}

async function updateBlockingRules() {
  const { blockedSites = [] } = await chrome.storage.local.get(BLOCKED_SITES_KEY);
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map((rule) => rule.id);
  const addRules = buildRules(Array.isArray(blockedSites) ? blockedSites : []);

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules
  });
}

chrome.runtime.onInstalled.addListener(() => {
  updateBlockingRules();
});

chrome.runtime.onStartup.addListener(() => {
  updateBlockingRules();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes[BLOCKED_SITES_KEY]) {
    updateBlockingRules();
  }
});

chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL("homescreen.html") });
});

chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel
    .open({ windowId: tab.windowId })
    .then(() => {
      chrome.runtime
        .sendMessage({ event: 'open', tabId: tab.id, windowId: tab.windowId })
        .catch(() => {});
    })
    .catch(() => {});
});

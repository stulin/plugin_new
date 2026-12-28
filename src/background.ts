function enableActionSidePanel(): void {
  const sidePanelApi = chrome.sidePanel;
  if (!sidePanelApi || typeof sidePanelApi.setPanelBehavior !== "function") return;
  try {
    void sidePanelApi.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
      // Older Chrome builds may not support the behavior flag; the action still
      // works when the side panel is opened from the browser UI.
    });
  } catch {
    // Keep the service worker healthy on browsers where the API changed.
  }
}

chrome.runtime.onInstalled.addListener(enableActionSidePanel);
chrome.runtime.onStartup.addListener(enableActionSidePanel);
enableActionSidePanel();

import type {
  ContentRequest,
  ContentResponse,
  FillResult,
} from "./shared/types";
import { detectAts } from "./content/adapters";
import { fillTarget } from "./content/filler";
import { resolveTarget, scanDocument } from "./content/scanner";

chrome.runtime.onMessage.addListener(
  (
    message: ContentRequest,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: ContentResponse) => void,
  ) => {
    if (!message || typeof message !== "object") return false;

    if (message.type === "SCAN_FIELDS") {
      try {
        const { fields } = scanDocument(document);
        sendResponse({
          ok: true,
          ats: detectAts(location.hostname).name,
          fields,
        });
      } catch (error) {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "Unable to scan this page",
        });
      }
      return false;
    }

    if (message.type === "FILL_FIELDS") {
      void (async () => {
        const results: FillResult[] = [];
        for (const item of message.items ?? []) {
          const target = resolveTarget(item.ref);
          if (!target) {
            results.push({
              ref: item.ref,
              status: "stale",
              message: "The page changed; scan again before filling",
            });
            continue;
          }
          try {
            const outcome = await fillTarget(target, item.value);
            results.push({ ref: item.ref, ...outcome });
          } catch (error) {
            results.push({
              ref: item.ref,
              status: "error",
              message: error instanceof Error ? error.message : "Fill failed",
            });
          }
        }
        sendResponse({ ok: true, results });
      })();
      return true;
    }

    return false;
  },
);

export {};

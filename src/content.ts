import type {
  ContentRequest,
  ContentResponse,
  FillResult,
} from "./shared/types";
import { detectAts } from "./content/adapters";
import { fillTarget } from "./content/filler";
import { parseFillItems, type FillItem } from "./content/protocol";
import { resolveTarget, scanDocument } from "./content/scanner";

async function fillItems(items: FillItem[]): Promise<FillResult[]> {
  const results: FillResult[] = [];
  for (const item of items) {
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
    } catch {
      results.push({
        ref: item.ref,
        status: "error",
        message: "Unable to fill this field safely",
      });
    }
  }
  return results;
}

chrome.runtime.onMessage.addListener(
  (
    rawMessage: unknown,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: ContentResponse) => void,
  ) => {
    if (sender.id !== chrome.runtime.id) return false;
    if (!rawMessage || typeof rawMessage !== "object") return false;
    const message = rawMessage as ContentRequest;

    if (message.type === "SCAN_FIELDS") {
      try {
        const { fields } = scanDocument(document);
        sendResponse({
          ok: true,
          ats: detectAts(location.hostname).name,
          fields,
        });
      } catch {
        sendResponse({
          ok: false,
          error: "Unable to scan this page safely",
        });
      }
      return false;
    }

    if (message.type === "FILL_FIELDS") {
      const items = parseFillItems(message.items);
      if (!items) {
        sendResponse({ ok: false, error: "Invalid fill request" });
        return false;
      }
      void fillItems(items)
        .then((results) => sendResponse({ ok: true, results }))
        .catch(() => sendResponse({ ok: false, error: "Unable to fill fields safely" }));
      return true;
    }

    return false;
  },
);

export {};

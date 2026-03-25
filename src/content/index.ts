// Content script — runs on every page
// Responsibilities:
// 1. Report current page node ID back to background for element selection
// 2. Handle pick mode: let user click/highlight elements to create ElementNodes

let pickModeActive = false;
let currentPageId: string | null = null;
let overlay: HTMLDivElement | null = null;
let hoverTarget: Element | null = null;

// --- Get current page's node ID from background ---

function getCurrentPageId(): void {
  chrome.runtime.sendMessage(
    {
      type: "PAGE_VISIT",
      url: location.href,
      title: document.title,
      favicon: getFavicon(),
      ogImage: getOgImage(),
      tabId: 0, // background uses sender.tab.id
    },
    (response) => {
      if (chrome.runtime.lastError) return;
    }
  );
}

function getFavicon(): string {
  const link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
  return link?.href ?? `${location.origin}/favicon.ico`;
}

function getOgImage(): string | null {
  const og = document.querySelector<HTMLMetaElement>(
    'meta[property="og:image"], meta[name="og:image"], meta[property="twitter:image"]'
  );
  return og?.content ?? null;
}

// --- Pick mode ---

function enablePickMode(): void {
  if (pickModeActive) return;
  pickModeActive = true;

  overlay = document.createElement("div");
  overlay.id = "rc-pick-overlay";
  overlay.style.cssText = `
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    cursor: crosshair;
    background: rgba(99, 102, 241, 0.05);
    pointer-events: none;
  `;
  document.body.appendChild(overlay);

  const badge = document.createElement("div");
  badge.id = "rc-pick-badge";
  badge.textContent = "Pick Mode — click an element or select text. Press Esc to exit.";
  badge.style.cssText = `
    position: fixed;
    bottom: 16px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483647;
    background: #6366f1;
    color: white;
    padding: 8px 16px;
    border-radius: 8px;
    font-family: sans-serif;
    font-size: 13px;
    pointer-events: none;
  `;
  document.body.appendChild(badge);

  document.addEventListener("mouseover", onMouseOver, true);
  document.addEventListener("mouseout", onMouseOut, true);
  document.addEventListener("click", onPickClick, true);
  document.addEventListener("keydown", onPickKeydown, true);
  document.addEventListener("mouseup", onTextSelect, true);
}

function disablePickMode(): void {
  if (!pickModeActive) return;
  pickModeActive = false;

  document.getElementById("rc-pick-overlay")?.remove();
  document.getElementById("rc-pick-badge")?.remove();
  clearHighlight();

  document.removeEventListener("mouseover", onMouseOver, true);
  document.removeEventListener("mouseout", onMouseOut, true);
  document.removeEventListener("click", onPickClick, true);
  document.removeEventListener("keydown", onPickKeydown, true);
  document.removeEventListener("mouseup", onTextSelect, true);
}

function clearHighlight(): void {
  if (hoverTarget) {
    (hoverTarget as HTMLElement).style.outline = "";
    (hoverTarget as HTMLElement).style.outlineOffset = "";
    hoverTarget = null;
  }
}

function onMouseOver(e: MouseEvent): void {
  clearHighlight();
  const el = e.target as HTMLElement;
  if (el.id?.startsWith("rc-")) return;
  hoverTarget = el;
  el.style.outline = "2px solid #6366f1";
  el.style.outlineOffset = "2px";
}

function onMouseOut(e: MouseEvent): void {
  const el = e.target as HTMLElement;
  if (el === hoverTarget) clearHighlight();
}

function onPickKeydown(e: KeyboardEvent): void {
  if (e.key === "Escape") {
    disablePickMode();
    chrome.runtime.sendMessage({ type: "DISABLE_PICK_MODE" });
  }
}

function onPickClick(e: MouseEvent): void {
  e.preventDefault();
  e.stopPropagation();

  const el = e.target as HTMLElement;
  if (el.id?.startsWith("rc-")) return;

  // Check for selected text first
  const selection = window.getSelection()?.toString().trim();
  if (selection) {
    sendElement(selection, "text");
    return;
  }

  // Image
  if (el.tagName === "IMG") {
    sendElement((el as HTMLImageElement).src, "image");
    return;
  }

  // Text content of element
  const text = el.innerText?.trim();
  if (text) {
    sendElement(text.slice(0, 2000), "text");
  }
}

function onTextSelect(): void {
  if (!pickModeActive) return;
  const selection = window.getSelection()?.toString().trim();
  if (selection && selection.length > 3) {
    sendElement(selection, "text");
  }
}

function sendElement(content: string, elementType: "text" | "image"): void {
  chrome.runtime.sendMessage(
    {
      type: "GET_SESSION",
    },
    (response) => {
      if (!response?.session) return;
      const session = response.session;
      // Find the node for current URL
      const pageNode = session.nodes.find(
        (n: { type: string; url: string }) => n.type === "page" && n.url === location.href
      );
      if (!pageNode) return;

      chrome.runtime.sendMessage({
        type: "ELEMENT_SELECTED",
        content,
        elementType,
        parentPageId: pageNode.id,
      });

      // Flash feedback
      showPickFeedback();
    }
  );
}

function showPickFeedback(): void {
  const flash = document.createElement("div");
  flash.textContent = "Added to canvas";
  flash.style.cssText = `
    position: fixed;
    bottom: 56px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483647;
    background: #22c55e;
    color: white;
    padding: 6px 14px;
    border-radius: 6px;
    font-family: sans-serif;
    font-size: 13px;
    pointer-events: none;
    opacity: 1;
    transition: opacity 0.4s ease;
  `;
  document.body.appendChild(flash);
  setTimeout(() => {
    flash.style.opacity = "0";
    setTimeout(() => flash.remove(), 400);
  }, 1200);
}

// --- Listen for messages from background ---

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "ENABLE_PICK_MODE") enablePickMode();
  if (message.type === "DISABLE_PICK_MODE") disablePickMode();
});

// Report page visit on load
if (document.readyState === "complete") {
  getCurrentPageId();
} else {
  window.addEventListener("load", getCurrentPageId);
}

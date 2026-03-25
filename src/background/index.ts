import type {
  ResearchSession,
  ResearchNode,
  ResearchEdge,
  PageNode,
  ElementNode,
  ContentMessage,
  UIMessage,
} from "@shared/types";
import {
  saveSession,
  getSession,
  getActiveSessionId,
  setActiveSessionId,
  generateId,
} from "@shared/storage";

// In-memory reference to active session for fast access
let activeSession: ResearchSession | null = null;
// Track last visited page per tab for edge creation
const tabLastPage: Map<number, string> = new Map();

// --- Session management ---

async function startSession(name: string): Promise<ResearchSession> {
  const session: ResearchSession = {
    id: generateId(),
    name,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    active: true,
    nodes: [],
    edges: [],
  };
  activeSession = session;
  await saveSession(session);
  await setActiveSessionId(session.id);
  broadcastToCanvas({ type: "SESSION_STARTED", session });
  return session;
}

async function stopSession(): Promise<void> {
  if (!activeSession) return;
  activeSession.active = false;
  activeSession.updatedAt = Date.now();
  await saveSession(activeSession);
  await setActiveSessionId(null);
  broadcastToCanvas({ type: "SESSION_STOPPED", sessionId: activeSession.id });
  activeSession = null;
  tabLastPage.clear();
}

async function restoreSession(): Promise<void> {
  const id = await getActiveSessionId();
  if (!id) return;
  const session = await getSession(id);
  if (session?.active) {
    activeSession = session;
    // Rebuild tab tracking from existing nodes isn't possible on restore,
    // so we just resume accepting new nodes.
  }
}

// --- Node creation ---

async function captureScreenshot(tabId: number, windowId: number): Promise<string | null> {
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 60 });
    return dataUrl;
  } catch {
    return null;
  }
}

async function addPageNode(
  url: string,
  title: string,
  favicon: string,
  ogImage: string | null,
  tabId: number,
  windowId?: number
): Promise<void> {
  if (!activeSession) return;

  // Avoid duplicate nodes for the same URL in this session
  const existing = activeSession.nodes.find(
    (n) => n.type === "page" && (n as PageNode).url === url
  );

  let nodeId: string;

  if (existing) {
    nodeId = existing.id;
    // Update screenshot if we now have one and didn't before
    const existingPage = existing as PageNode;
    if (!existingPage.screenshot && windowId) {
      const screenshot = await captureScreenshot(tabId, windowId);
      if (screenshot) {
        existingPage.screenshot = screenshot;
        activeSession.updatedAt = Date.now();
        await saveSession(activeSession);
        broadcastToCanvas({ type: "GRAPH_UPDATE", session: activeSession });
      }
    }
  } else {
    const screenshot = windowId ? await captureScreenshot(tabId, windowId) : null;

    const node: PageNode = {
      id: generateId(),
      type: "page",
      url,
      title: title || url,
      favicon,
      ogImage,
      screenshot,
      timestamp: Date.now(),
      tabId,
    };
    activeSession.nodes.push(node);
    nodeId = node.id;

    const lastPageId = tabLastPage.get(tabId);
    let edge: ResearchEdge | undefined;

    if (lastPageId && lastPageId !== nodeId) {
      edge = {
        id: generateId(),
        source: lastPageId,
        target: nodeId,
        type: "navigation",
      };
      activeSession.edges.push(edge);
    }

    activeSession.updatedAt = Date.now();
    await saveSession(activeSession);
    broadcastToCanvas({ type: "NODE_ADDED", node, edge });
  }

  tabLastPage.set(tabId, nodeId);
}

async function addElementNode(
  content: string,
  elementType: "text" | "image",
  parentPageId: string
): Promise<void> {
  if (!activeSession) return;

  const node: ElementNode = {
    id: generateId(),
    type: "element",
    parentPageId,
    content,
    elementType,
    timestamp: Date.now(),
  };

  const edge: ResearchEdge = {
    id: generateId(),
    source: parentPageId,
    target: node.id,
    type: "contains",
  };

  activeSession.nodes.push(node);
  activeSession.edges.push(edge);
  activeSession.updatedAt = Date.now();
  await saveSession(activeSession);
  broadcastToCanvas({ type: "NODE_ADDED", node, edge });
}

// --- Broadcasting ---

function broadcastToCanvas(message: object): void {
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach((tab) => {
      if (tab.id && tab.url?.startsWith(chrome.runtime.getURL("dist/src/canvas"))) {
        chrome.tabs.sendMessage(tab.id, message);
      }
    });
  });
}

// --- Tab tracking ---

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (!activeSession) return;
  if (changeInfo.status !== "complete") return;
  if (!tab.url || tab.url.startsWith("chrome://") || tab.url.startsWith("chrome-extension://")) return;

  addPageNode(
    tab.url,
    tab.title ?? "",
    tab.favIconUrl ?? "",
    null, // og:image will come from the content script PAGE_VISIT message
    tabId,
    tab.windowId
  );
});

chrome.tabs.onRemoved.addListener((tabId) => {
  tabLastPage.delete(tabId);
});

// --- Message handling ---

chrome.runtime.onMessage.addListener((message: UIMessage | ContentMessage, sender, sendResponse) => {
  (async () => {
    switch (message.type) {
      case "START_SESSION": {
        const session = await startSession(message.name);
        sendResponse({ success: true, session });
        break;
      }
      case "STOP_SESSION": {
        await stopSession();
        sendResponse({ success: true });
        break;
      }
      case "GET_SESSION": {
        sendResponse({ session: activeSession });
        break;
      }
      case "SAVE_SESSION": {
        sendResponse({ session: activeSession });
        break;
      }
      case "LOAD_SESSION": {
        activeSession = message.session;
        activeSession.active = true;
        await saveSession(activeSession);
        await setActiveSessionId(activeSession.id);
        broadcastToCanvas({ type: "GRAPH_UPDATE", session: activeSession });
        sendResponse({ success: true });
        break;
      }
      case "ENABLE_PICK_MODE": {
        if (sender.tab?.id) {
          chrome.tabs.sendMessage(sender.tab.id, { type: "ENABLE_PICK_MODE" });
        } else {
          // Broadcast to active tab
          chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0]?.id) chrome.tabs.sendMessage(tabs[0].id, { type: "ENABLE_PICK_MODE" });
          });
        }
        sendResponse({ success: true });
        break;
      }
      case "DISABLE_PICK_MODE": {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (tabs[0]?.id) chrome.tabs.sendMessage(tabs[0].id, { type: "DISABLE_PICK_MODE" });
        });
        sendResponse({ success: true });
        break;
      }
      case "PAGE_VISIT": {
        await addPageNode(message.url, message.title, message.favicon, message.ogImage, message.tabId);
        sendResponse({ success: true });
        break;
      }
      case "ELEMENT_SELECTED": {
        await addElementNode(message.content, message.elementType, message.parentPageId);
        sendResponse({ success: true });
        break;
      }
    }
  })();
  return true; // keep message channel open for async response
});

// --- Sidebar action click ---

chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId });
});

// Restore active session on startup
restoreSession();

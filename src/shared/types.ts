export type NodeType = "page" | "element";

export interface PageNode {
  id: string;
  type: "page";
  url: string;
  title: string;
  favicon: string;
  ogImage: string | null;      // og:image URL from page meta tags
  screenshot: string | null;   // data URL from captureVisibleTab
  timestamp: number;
  tabId: number;
}

export interface ElementNode {
  id: string;
  type: "element";
  parentPageId: string;
  content: string;       // selected text or image src
  elementType: "text" | "image";
  timestamp: number;
}

export type ResearchNode = PageNode | ElementNode;

export interface ResearchEdge {
  id: string;
  source: string;        // node id
  target: string;        // node id
  type: "navigation" | "contains";
}

export interface ResearchSession {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  active: boolean;
  nodes: ResearchNode[];
  edges: ResearchEdge[];
}

// Messages between extension components
export type BackgroundMessage =
  | { type: "SESSION_STARTED"; session: ResearchSession }
  | { type: "SESSION_STOPPED"; sessionId: string }
  | { type: "NODE_ADDED"; node: ResearchNode; edge?: ResearchEdge }
  | { type: "GRAPH_UPDATE"; session: ResearchSession }
  | { type: "ENABLE_PICK_MODE" }
  | { type: "DISABLE_PICK_MODE" };

export type ContentMessage =
  | { type: "PAGE_VISIT"; url: string; title: string; favicon: string; ogImage: string | null; tabId: number }
  | { type: "ELEMENT_SELECTED"; content: string; elementType: "text" | "image"; parentPageId: string };

export type UIMessage =
  | { type: "START_SESSION"; name: string }
  | { type: "STOP_SESSION" }
  | { type: "GET_SESSION" }
  | { type: "SAVE_SESSION" }
  | { type: "LOAD_SESSION"; session: ResearchSession }
  | { type: "ENABLE_PICK_MODE" }
  | { type: "DISABLE_PICK_MODE" };

import { useEffect, useRef, useCallback } from "react";
import { Tldraw, Editor, createShapeId } from "tldraw";
import { AssetRecordType, toRichText } from "@tldraw/tlschema";
import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCenter,
  forceCollide,
  SimulationNodeDatum,
  SimulationLinkDatum,
} from "d3-force";
import type { ResearchSession, ResearchNode, ResearchEdge, PageNode, ElementNode } from "@shared/types";
import { PageNodeShapeUtil } from "./PageNodeShape";
import { ElementNodeShapeUtil } from "./ElementNodeShape";

// ElementNodeShapeUtil kept registered so any persisted element-node shapes
// don't cause unknown-type errors before populateEditor clears them.
const customShapeUtils = [PageNodeShapeUtil, ElementNodeShapeUtil];

// ---- Force-directed layout ----

interface ForceNode extends SimulationNodeDatum {
  id: string;
  x: number;
  y: number;
}

interface FLink extends SimulationLinkDatum<ForceNode> {
  source: string;
  target: string;
}

function circumradius(w: number, h: number, padding = 24): number {
  return Math.sqrt((w / 2) ** 2 + (h / 2) ** 2) + padding;
}

function runForceLayout(
  nodes: ResearchNode[],
  edges: ResearchEdge[],
  sizes: Map<string, { w: number; h: number }>
): Map<string, { x: number; y: number }> {
  const forceNodes: ForceNode[] = nodes.map((n) => ({ id: n.id, x: 0, y: 0 }));
  const forceLinks: FLink[] = edges.map((e) => ({ source: e.source, target: e.target }));

  const simulation = forceSimulation<ForceNode>(forceNodes)
    .force(
      "link",
      forceLink<ForceNode, FLink>(forceLinks)
        .id((d) => d.id)
        .distance((link) => {
          const s = sizes.get((link.source as ForceNode).id) ?? { w: 200, h: 100 };
          const t = sizes.get((link.target as ForceNode).id) ?? { w: 200, h: 100 };
          return circumradius(s.w, s.h, 0) + circumradius(t.w, t.h, 0) + 20;
        })
    )
    .force("charge", forceManyBody().strength(-400))
    .force("center", forceCenter(0, 0))
    .force(
      "collide",
      forceCollide<ForceNode>((d) => {
        const size = sizes.get(d.id) ?? { w: 200, h: 100 };
        return circumradius(size.w, size.h);
      })
        .strength(1)
        .iterations(4)
    )
    .stop();

  for (let i = 0; i < 500; i++) simulation.tick();

  const positions = new Map<string, { x: number; y: number }>();
  forceNodes.forEach((n) => positions.set(n.id, { x: n.x ?? 0, y: n.y ?? 0 }));
  return positions;
}

// ---- Populate editor from session ----

const PAGE_W = 260;
const PAGE_H = Math.round(PAGE_W * (9 / 16)) + 52;
// Note shapes have a fixed ~200px width; estimate height for layout only
const NOTE_W = 200;
const NOTE_H_EST = 100;
const IMG_W = 200;

function loadImageSize(src: string): Promise<{ w: number; h: number }> {
  const fallback = { w: IMG_W, h: Math.round(IMG_W * (9 / 16)) };
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) return resolve(fallback);
      const ratio = img.naturalWidth / img.naturalHeight;
      resolve({ w: IMG_W, h: Math.min(Math.max(Math.round(IMG_W / ratio), 60), 500) });
    };
    img.onerror = () => resolve(fallback);
    img.src = src;
  });
}

async function populateEditor(editor: Editor, session: ResearchSession) {
  const allIds = editor.getCurrentPageShapeIds();
  if (allIds.size > 0) editor.deleteShapes([...allIds]);
  if (session.nodes.length === 0) return;

  // Pre-load actual image dimensions for accurate layout and shape sizing
  const imageNodes = session.nodes.filter(
    (n): n is ElementNode => n.type !== "page" && (n as ElementNode).elementType === "image"
  );
  const imageSizeEntries = await Promise.all(
    imageNodes.map((n) => loadImageSize(n.content).then((size) => [n.id, size] as const))
  );
  const imageSizes = new Map(imageSizeEntries);

  // Build sizes for force layout
  const sizes = new Map<string, { w: number; h: number }>();
  for (const node of session.nodes) {
    if (node.type === "page") {
      sizes.set(node.id, { w: PAGE_W, h: PAGE_H });
    } else {
      const e = node as ElementNode;
      sizes.set(
        node.id,
        e.elementType === "image"
          ? (imageSizes.get(node.id) ?? { w: IMG_W, h: Math.round(IMG_W * (9 / 16)) })
          : { w: NOTE_W, h: NOTE_H_EST }
      );
    }
  }

  const positions = runForceLayout(session.nodes, session.edges, sizes);

  // Create TLDraw image assets
  const assetIdByNodeId = new Map<string, ReturnType<typeof AssetRecordType.createId>>();
  const imageAssets = imageNodes.map((n) => {
    const assetId = AssetRecordType.createId();
    assetIdByNodeId.set(n.id, assetId);
    const size = imageSizes.get(n.id) ?? { w: IMG_W, h: Math.round(IMG_W * (9 / 16)) };
    return {
      id: assetId,
      type: "image" as const,
      typeName: "asset" as const,
      props: {
        name: n.id,
        src: n.content,
        w: size.w,
        h: size.h,
        mimeType: null,
        isAnimated: false,
      },
      meta: {},
    };
  });
  if (imageAssets.length > 0) editor.createAssets(imageAssets);

  const nodeShapes = session.nodes.map((node) => {
    const pos = positions.get(node.id) ?? { x: 0, y: 0 };

    if (node.type === "page") {
      const p = node as PageNode;
      return {
        id: createShapeId(node.id),
        type: "page-node" as const,
        x: pos.x - PAGE_W / 2,
        y: pos.y - PAGE_H / 2,
        props: {
          url: p.url,
          title: p.title,
          favicon: p.favicon,
          ogImage: p.ogImage,
          screenshot: p.screenshot,
          w: PAGE_W,
          h: PAGE_H,
          minimized: false,
        },
      };
    }

    const e = node as ElementNode;

    if (e.elementType === "image") {
      const size = imageSizes.get(node.id) ?? { w: IMG_W, h: Math.round(IMG_W * (9 / 16)) };
      return {
        id: createShapeId(node.id),
        type: "image" as const,
        x: pos.x - size.w / 2,
        y: pos.y - size.h / 2,
        props: {
          assetId: assetIdByNodeId.get(node.id)!,
          w: size.w,
          h: size.h,
          crop: null,
          playing: false,
          url: "",
          flipX: false,
          flipY: false,
          altText: "",
        },
      };
    }

    // Text excerpt → native note shape (auto-grows height to fit content)
    return {
      id: createShapeId(node.id),
      type: "note" as const,
      x: pos.x - NOTE_W / 2,
      y: pos.y - NOTE_H_EST / 2,
      props: {
        richText: toRichText(e.content),
        color: "violet" as const,
        labelColor: "black" as const,
        size: "s" as const,
        font: "sans" as const,
        align: "start" as const,
        verticalAlign: "start" as const,
        growY: 0,
        fontSizeAdjustment: 0,
        url: "",
        scale: 1,
      },
    };
  });

  editor.createShapes(nodeShapes);

  // Arrows with bindings
  const validEdges = session.edges.filter(
    (e) => positions.has(e.source) && positions.has(e.target)
  );

  if (validEdges.length > 0) {
    editor.createShapes(
      validEdges.map((edge) => ({
        id: createShapeId(edge.id),
        type: "arrow" as const,
        x: 0,
        y: 0,
        props: {
          kind: "arc" as const,
          dash: "draw" as const,
          size: "s" as const,
          fill: "none" as const,
          color: (edge.type === "navigation" ? "red" : "green") as "red" | "green",
          labelColor: "black" as const,
          bend: 0,
          start: { x: 0, y: 0 },
          end: { x: 0, y: 0 },
          arrowheadStart: "none" as const,
          arrowheadEnd: "arrow" as const,
          text: "",
          labelPosition: 0.5,
          font: "draw" as const,
          scale: 1,
          elbowMidPoint: 0.5,
        },
      }))
    );

    for (const edge of validEdges) {
      editor.createBindings([
        {
          type: "arrow",
          fromId: createShapeId(edge.id),
          toId: createShapeId(edge.source),
          props: {
            terminal: "start" as const,
            normalizedAnchor: { x: 0.5, y: 0.5 },
            isExact: false,
            isPrecise: false,
            snap: "none" as const,
          },
        },
        {
          type: "arrow",
          fromId: createShapeId(edge.id),
          toId: createShapeId(edge.target),
          props: {
            terminal: "end" as const,
            normalizedAnchor: { x: 0.5, y: 0.5 },
            isExact: false,
            isPrecise: false,
            snap: "none" as const,
          },
        },
      ]);
    }
  }

  editor.zoomToFit({ animation: { duration: 400 } });
}

// ---- Main component ----

export default function CanvasApp() {
  const editorRef = useRef<Editor | null>(null);
  const sessionRef = useRef<ResearchSession | null>(null);

  const loadSession = useCallback((session: ResearchSession) => {
    sessionRef.current = session;
    if (editorRef.current) {
      void populateEditor(editorRef.current, session);
    }
  }, []);

  useEffect(() => {
    chrome.runtime.sendMessage({ type: "GET_SESSION" }, (res) => {
      if (res?.session) loadSession(res.session);
    });
  }, [loadSession]);

  useEffect(() => {
    function onMessage(message: { type: string; session?: ResearchSession }) {
      if (
        ["GRAPH_UPDATE", "NODE_ADDED", "SESSION_STARTED"].includes(message.type) &&
        message.session
      ) {
        loadSession(message.session);
      }
    }

    chrome.runtime.onMessage.addListener(onMessage);

    const poll = setInterval(() => {
      chrome.runtime.sendMessage({ type: "GET_SESSION" }, (res) => {
        if (chrome.runtime.lastError) return;
        if (!res?.session) return;
        const current = sessionRef.current;
        if (!current || res.session.updatedAt > current.updatedAt) {
          loadSession(res.session);
        }
      });
    }, 3000);

    return () => {
      chrome.runtime.onMessage.removeListener(onMessage);
      clearInterval(poll);
    };
  }, [loadSession]);

  return (
    <div style={{ width: "100vw", height: "100vh" }}>
      <Tldraw
        shapeUtils={customShapeUtils}
        onMount={(editor) => {
          editorRef.current = editor;
          chrome.runtime.sendMessage({ type: "GET_SESSION" }, (res) => {
            if (res?.session) loadSession(res.session);
          });
        }}
      />
    </div>
  );
}

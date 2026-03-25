import { useEffect, useRef } from "react";
import { ShapeUtil, TLBaseShape, HTMLContainer, Rectangle2d, T, Editor } from "tldraw";

export type ElementNodeShapeProps = {
  content: string;
  elementType: "text" | "image";
  parentPageId: string;
  w: number;
  h: number;
};

export type ElementNodeShape = TLBaseShape<"element-node", ElementNodeShapeProps>;

const W = 200;
const HEADER_H = 24;
const MIN_TEXT_H = 60;

// Separate React component so we can use hooks
function ExcerptCard({
  shape,
  editor,
}: {
  shape: ElementNodeShape;
  editor: Editor;
}) {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const newH = el.offsetHeight;
      const current = editor.getShape<ElementNodeShape>(shape.id);
      if (!current || Math.abs(newH - current.props.h) <= 1) return;
      editor.updateShape<ElementNodeShape>({
        id: shape.id,
        type: "element-node",
        props: { h: newH },
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [shape.id, editor]);

  return (
    <div ref={cardRef} style={card}>
      <div style={iconRow}>
        <span style={icon}>✦</span>
        <span style={typeLabel}>Excerpt</span>
      </div>
      <p style={textContent}>
        {shape.props.content}
      </p>
    </div>
  );
}

export class ElementNodeShapeUtil extends ShapeUtil<ElementNodeShape> {
  static override type = "element-node" as const;

  static override props = {
    content: T.string,
    elementType: T.literalEnum("text", "image"),
    parentPageId: T.string,
    w: T.number,
    h: T.number,
  };

  override getDefaultProps(): ElementNodeShapeProps {
    return {
      content: "",
      elementType: "text",
      parentPageId: "",
      w: W,
      h: MIN_TEXT_H,
    };
  }

  override getGeometry(shape: ElementNodeShape) {
    return new Rectangle2d({
      width: shape.props.w,
      height: shape.props.h,
      isFilled: true,
    });
  }

  override component(shape: ElementNodeShape) {
    return (
      <HTMLContainer>
        <ExcerptCard shape={shape} editor={this.editor} />
      </HTMLContainer>
    );
  }

  override indicator(shape: ElementNodeShape) {
    return <rect width={shape.props.w} height={shape.props.h} rx={8} />;
  }
}

// ---- Styles ----

const card: React.CSSProperties = {
  width: "100%",
  background: "#1a1a2e",
  border: "1.5px solid #6366f133",
  borderRadius: 8,
  padding: "8px 10px",
  display: "flex",
  flexDirection: "column",
  gap: 6,
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  boxShadow: "0 2px 12px rgba(99,102,241,0.1)",
  cursor: "default",
  userSelect: "none",
  boxSizing: "border-box",
};

const iconRow: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 5,
  flexShrink: 0,
  height: HEADER_H,
};

const icon: React.CSSProperties = {
  fontSize: 10,
  color: "#6366f1",
};

const typeLabel: React.CSSProperties = {
  fontSize: 9,
  fontWeight: 600,
  color: "#6366f1",
  textTransform: "uppercase",
  letterSpacing: "0.06em",
};

const textContent: React.CSSProperties = {
  fontSize: 11,
  color: "#b0b0c8",
  lineHeight: 1.5,
  margin: 0,
  whiteSpace: "pre-wrap",
  wordBreak: "break-word",
};


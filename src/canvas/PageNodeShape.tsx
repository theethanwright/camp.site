import {
  ShapeUtil,
  TLBaseShape,
  HTMLContainer,
  Rectangle2d,
  T,
  Editor,
} from "tldraw";

export type PageNodeShapeProps = {
  url: string;
  title: string;
  favicon: string;
  ogImage: string | null;
  screenshot: string | null;
  w: number;
  h: number;
  minimized: boolean;
};

export type PageNodeShape = TLBaseShape<"page-node", PageNodeShapeProps>;

const EXPANDED_W = 260;
const FOOTER_H = 52;          // fixed footer height
const MIN_IMAGE_H = 80;       // never shorter than this
const MAX_IMAGE_H = 400;      // never taller than this
// Default image area = 16:9 placeholder until real image loads
const DEFAULT_IMAGE_H = Math.round(EXPANDED_W * (9 / 16));
const EXPANDED_H = DEFAULT_IMAGE_H + FOOTER_H;
const MINI_W = 220;
const MINI_H = 44;

export class PageNodeShapeUtil extends ShapeUtil<PageNodeShape> {
  static override type = "page-node" as const;

  static override props = {
    url: T.string,
    title: T.string,
    favicon: T.string,
    ogImage: T.nullable(T.string),
    screenshot: T.nullable(T.string),
    w: T.number,
    h: T.number,
    minimized: T.boolean,
  };

  override getDefaultProps(): PageNodeShapeProps {
    return {
      url: "",
      title: "Untitled",
      favicon: "",
      ogImage: null,
      screenshot: null,
      w: EXPANDED_W,
      h: EXPANDED_H,
      minimized: false,
    };
  }

  override getGeometry(shape: PageNodeShape) {
    return new Rectangle2d({
      width: shape.props.minimized ? MINI_W : shape.props.w,
      height: shape.props.minimized ? MINI_H : shape.props.h,
      isFilled: true,
    });
  }

  override component(shape: PageNodeShape) {
    const { url, title, favicon, ogImage, screenshot, minimized } = shape.props;
    const imageUrl = screenshot || ogImage;
    const domain = getDomain(url);

    // Resize the card to match the image's natural aspect ratio
    const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
      const img = e.currentTarget;
      if (!img.naturalWidth || !img.naturalHeight) return;
      const ratio = img.naturalWidth / img.naturalHeight;
      const imageH = Math.round(Math.min(Math.max(EXPANDED_W / ratio, MIN_IMAGE_H), MAX_IMAGE_H));
      const newH = imageH + FOOTER_H;
      if (Math.abs(newH - shape.props.h) > 2) {
        this.editor.updateShape<PageNodeShape>({
          id: shape.id,
          type: "page-node",
          props: { h: newH },
        });
      }
    };

    // Use onPointerDown instead of onClick — TLDraw intercepts pointerdown at the
    // canvas level before click events can fire on child elements.
    const handleOpen = (e: React.PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      window.open(url, "_blank");
    };

    const handleToggle = (e: React.PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      this.editor.updateShape<PageNodeShape>({
        id: shape.id,
        type: "page-node",
        props: { minimized: !minimized },
      });
    };

    if (minimized) {
      return (
        <HTMLContainer>
          <div style={miniCard}>
            {favicon && (
              <img
                src={favicon}
                style={faviconStyle}
                onError={(e) => ((e.target as HTMLImageElement).style.display = "none")}
              />
            )}
            <span style={miniTitle}>{truncate(title, 30)}</span>
            <div style={miniActions}>
              <button style={actionBtn} onPointerDown={handleOpen} title="Open in new tab">↗</button>
              <button style={actionBtn} onPointerDown={handleToggle} title="Expand">⊞</button>
            </div>
          </div>
        </HTMLContainer>
      );
    }

    return (
      <HTMLContainer>
        <div style={expandedCard}>
          {/* Screenshot / og:image / placeholder */}
          <div style={imageArea}>
            {imageUrl ? (
              <img
                src={imageUrl}
                style={screenshotImg}
                onLoad={handleImageLoad}
                onError={(e) => ((e.target as HTMLImageElement).style.display = "none")}
              />
            ) : (
              <div style={imagePlaceholder}>
                <span style={placeholderDomain}>{domain}</span>
              </div>
            )}
          </div>

          {/* Footer */}
          <div style={cardFooter}>
            <div style={footerLeft}>
              {favicon && (
                <img
                  src={favicon}
                  style={faviconStyle}
                  onError={(e) => ((e.target as HTMLImageElement).style.display = "none")}
                />
              )}
              <div style={titleBlock}>
                <span style={cardTitle}>{truncate(title, 28)}</span>
                <span style={cardDomain}>{domain}</span>
              </div>
            </div>
            <div style={footerActions}>
              <button style={actionBtn} onPointerDown={handleOpen} title="Open in new tab">↗</button>
              <button style={actionBtn} onPointerDown={handleToggle} title="Minimize">⊟</button>
            </div>
          </div>
        </div>
      </HTMLContainer>
    );
  }

  override indicator(shape: PageNodeShape) {
    const w = shape.props.minimized ? MINI_W : shape.props.w;
    const h = shape.props.minimized ? MINI_H : shape.props.h;
    return <rect width={w} height={h} rx={10} />;
  }
}

function getDomain(url: string): string {
  try {
    return new URL(url).hostname.replace("www.", "");
  } catch {
    return url;
  }
}

function truncate(str: string, n: number): string {
  return str.length > n ? str.slice(0, n - 1) + "…" : str;
}

// ---- Styles ----

const expandedCard: React.CSSProperties = {
  width: "100%",
  height: "100%",
  background: "#1e1e24",
  border: "1.5px solid #2e2e38",
  borderRadius: 10,
  overflow: "hidden",
  display: "flex",
  flexDirection: "column",
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  boxShadow: "0 4px 24px rgba(0,0,0,0.4)",
  cursor: "default",
  userSelect: "none",
};

const miniCard: React.CSSProperties = {
  width: "100%",
  height: "100%",
  background: "#1e1e24",
  border: "1.5px solid #2e2e38",
  borderRadius: 10,
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: "0 10px",
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  boxShadow: "0 2px 12px rgba(0,0,0,0.3)",
  cursor: "default",
  userSelect: "none",
};

const imageArea: React.CSSProperties = {
  flex: 1,
  overflow: "hidden",
  background: "#13131a",
  position: "relative",
  minHeight: MIN_IMAGE_H,
};

const screenshotImg: React.CSSProperties = {
  width: "100%",
  height: "100%",
  objectFit: "cover",
  objectPosition: "top center",
  display: "block",
};

const imagePlaceholder: React.CSSProperties = {
  width: "100%",
  height: "100%",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)",
};

const placeholderDomain: React.CSSProperties = {
  color: "#4a4a6a",
  fontSize: 13,
  fontFamily: "monospace",
};

const cardFooter: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "8px 10px",
  borderTop: "1px solid #2e2e38",
  gap: 6,
  flexShrink: 0,
};

const footerLeft: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  overflow: "hidden",
  flex: 1,
};

const titleBlock: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
};

const cardTitle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  color: "#e0e0e8",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const cardDomain: React.CSSProperties = {
  fontSize: 10,
  color: "#555568",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const footerActions: React.CSSProperties = {
  display: "flex",
  gap: 4,
  flexShrink: 0,
};

const miniActions: React.CSSProperties = {
  display: "flex",
  gap: 4,
  marginLeft: "auto",
  flexShrink: 0,
};

const miniTitle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 500,
  color: "#e0e0e8",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  flex: 1,
};

const faviconStyle: React.CSSProperties = {
  width: 14,
  height: 14,
  borderRadius: 3,
  flexShrink: 0,
};

const actionBtn: React.CSSProperties = {
  background: "transparent",
  border: "1px solid #2e2e38",
  borderRadius: 5,
  color: "#888",
  fontSize: 11,
  width: 22,
  height: 22,
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 0,
  flexShrink: 0,
  pointerEvents: "all",
};

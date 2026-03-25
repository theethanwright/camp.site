import { useState, useEffect, useRef } from "react";
import type { ResearchSession } from "@shared/types";

type View = "home" | "active";

export default function SidebarPanel() {
  const [view, setView] = useState<View>("home");
  const [session, setSession] = useState<ResearchSession | null>(null);
  const [sessionName, setSessionName] = useState("");
  const [pickMode, setPickMode] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function poll() {
      chrome.runtime.sendMessage({ type: "GET_SESSION" }, (res) => {
        if (chrome.runtime.lastError) return;
        const s = res?.session ?? null;
        setSession(s);
        setView(s ? "active" : "home");
      });
    }
    poll();
    const interval = setInterval(poll, 2000);
    return () => clearInterval(interval);
  }, []);

  function startSession() {
    const name = sessionName.trim() || `Session ${new Date().toLocaleDateString()}`;
    chrome.runtime.sendMessage({ type: "START_SESSION", name }, (res) => {
      if (res?.session) {
        setSession(res.session);
        setView("active");
        setSessionName("");
      }
    });
  }

  function stopSession() {
    chrome.runtime.sendMessage({ type: "STOP_SESSION" }, () => {
      setSession(null);
      setView("home");
      setPickMode(false);
    });
  }

  function openCanvas() {
    chrome.tabs.create({ url: chrome.runtime.getURL("dist/src/canvas/index.html") });
  }

  function saveSession() {
    if (!session) return;
    const blob = new Blob([JSON.stringify(session, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${session.name.replace(/\s+/g, "-")}.rcsession`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function loadSession(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const loaded = JSON.parse(ev.target?.result as string) as ResearchSession;
        chrome.runtime.sendMessage({ type: "LOAD_SESSION", session: loaded }, (res) => {
          if (res?.success) {
            setSession(loaded);
            setView("active");
          }
        });
      } catch {
        alert("Invalid session file.");
      }
    };
    reader.readAsText(file);
  }

  function togglePickMode() {
    const next = !pickMode;
    setPickMode(next);
    chrome.runtime.sendMessage({ type: next ? "ENABLE_PICK_MODE" : "DISABLE_PICK_MODE" });
  }

  const pageCount = session?.nodes.filter((n) => n.type === "page").length ?? 0;
  const elementCount = session?.nodes.filter((n) => n.type === "element").length ?? 0;

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div style={styles.logo}>
          <span style={styles.logoIcon}>◈</span>
          <span style={styles.logoText}>Camp.site</span>
        </div>
        {session && (
          <div style={styles.activePill}>
            <span style={styles.activeDot} />
            Live
          </div>
        )}
      </div>

      {view === "home" && (
        <div style={styles.content}>
          <p style={styles.subtitle}>
            Start a session to begin mapping your research automatically.
          </p>
          <input
            style={styles.input}
            type="text"
            placeholder="Session name (optional)"
            value={sessionName}
            onChange={(e) => setSessionName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && startSession()}
          />
          <button style={styles.primaryBtn} onClick={startSession}>
            Start Session
          </button>
          <div style={styles.divider} />
          <button style={styles.ghostBtn} onClick={() => fileInputRef.current?.click()}>
            Load Session File
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".rcsession,.json"
            style={{ display: "none" }}
            onChange={loadSession}
          />
        </div>
      )}

      {view === "active" && session && (
        <div style={styles.content}>
          <div style={styles.sessionCard}>
            <div style={styles.sessionName}>{session.name}</div>
            <div style={styles.sessionMeta}>
              Started {new Date(session.createdAt).toLocaleTimeString()}
            </div>
          </div>

          <div style={styles.statsRow}>
            <Stat label="Pages" value={pageCount} />
            <Stat label="Elements" value={elementCount} />
            <Stat label="Connections" value={session.edges.length} />
          </div>

          <button style={styles.primaryBtn} onClick={openCanvas}>
            Open Canvas
          </button>

          <button
            style={{ ...styles.secondaryBtn, ...(pickMode ? styles.pickActive : {}) }}
            onClick={togglePickMode}
          >
            {pickMode ? "Exit Pick Mode" : "Pick Elements"}
          </button>

          <div style={styles.divider} />

          <button style={styles.ghostBtn} onClick={saveSession}>
            Save Session File
          </button>
          <button style={{ ...styles.ghostBtn, ...styles.dangerBtn }} onClick={stopSession}>
            Stop Session
          </button>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div style={styles.stat}>
      <div style={styles.statValue}>{value}</div>
      <div style={styles.statLabel}>{label}</div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: "flex",
    flexDirection: "column",
    height: "100vh",
    background: "#0f0f10",
    color: "#e5e5e5",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "16px",
    borderBottom: "1px solid #1e1e22",
  },
  logo: { display: "flex", alignItems: "center", gap: 8 },
  logoIcon: { fontSize: 18, color: "#6366f1" },
  logoText: { fontWeight: 600, fontSize: 15, letterSpacing: "-0.02em" },
  activePill: {
    display: "flex",
    alignItems: "center",
    gap: 5,
    background: "#1a1a2e",
    border: "1px solid #22c55e33",
    borderRadius: 20,
    padding: "3px 10px",
    fontSize: 12,
    color: "#22c55e",
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: "50%",
    background: "#22c55e",
    boxShadow: "0 0 6px #22c55e",
  },
  content: { display: "flex", flexDirection: "column", gap: 10, padding: 16, flex: 1 },
  subtitle: { fontSize: 13, color: "#888", lineHeight: 1.5, marginBottom: 4 },
  input: {
    background: "#1a1a1e",
    border: "1px solid #2a2a2e",
    borderRadius: 8,
    color: "#e5e5e5",
    fontSize: 14,
    padding: "9px 12px",
    outline: "none",
  },
  primaryBtn: {
    background: "#6366f1",
    color: "white",
    border: "none",
    borderRadius: 8,
    padding: "10px 16px",
    fontSize: 14,
    fontWeight: 500,
    cursor: "pointer",
  },
  secondaryBtn: {
    background: "#1a1a1e",
    color: "#e5e5e5",
    border: "1px solid #2a2a2e",
    borderRadius: 8,
    padding: "10px 16px",
    fontSize: 14,
    cursor: "pointer",
  },
  pickActive: { border: "1px solid #6366f1", color: "#818cf8" },
  ghostBtn: {
    background: "transparent",
    color: "#888",
    border: "1px solid #2a2a2e",
    borderRadius: 8,
    padding: "9px 16px",
    fontSize: 13,
    cursor: "pointer",
  },
  dangerBtn: { color: "#f87171", borderColor: "#f8717133" },
  divider: { height: 1, background: "#1e1e22", margin: "4px 0" },
  sessionCard: {
    background: "#1a1a1e",
    border: "1px solid #2a2a2e",
    borderRadius: 10,
    padding: "12px 14px",
  },
  sessionName: { fontWeight: 600, fontSize: 15 },
  sessionMeta: { fontSize: 12, color: "#666", marginTop: 3 },
  statsRow: { display: "flex", gap: 8 },
  stat: {
    flex: 1,
    background: "#1a1a1e",
    border: "1px solid #2a2a2e",
    borderRadius: 8,
    padding: "10px 8px",
    textAlign: "center",
  },
  statValue: { fontSize: 22, fontWeight: 700, color: "#6366f1", lineHeight: 1 },
  statLabel: { fontSize: 11, color: "#666", marginTop: 4 },
};

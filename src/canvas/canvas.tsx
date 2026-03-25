import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import CanvasApp from "./CanvasApp";
import "tldraw/tldraw.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CanvasApp />
  </StrictMode>
);

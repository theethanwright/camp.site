import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import SidebarPanel from "./SidebarPanel";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SidebarPanel />
  </StrictMode>
);

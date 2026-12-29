import { createRoot } from "react-dom/client";
import LegacyPage from "./LegacyPage.jsx";
import ownerSource from "./templates/owner.html?raw";
import "../app.css";

createRoot(document.getElementById("root")).render(
  <LegacyPage source={ownerSource} scripts={["auth.js", "data-sync.js", "app.js", "pemilik.js", "ai-assistant.js", "settings.js"]} />,
);

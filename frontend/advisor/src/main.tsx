import { AppMaintenance, BrandErrorBoundary, installAppIcon } from '@have/shared/brand'
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createAppI18n } from "@have/shared/i18n";
import { initializeTelemetry } from "@have/shared/telemetry/react";
import "@have/shared/styles";
import App from "./app/App";
import { advisorResources } from "./app/i18n";

import { preferredAppearance, resolvedAppearance } from "./components/Appearance";

document.documentElement.dataset.advisorTheme = resolvedAppearance(preferredAppearance(), matchMedia("(prefers-color-scheme: dark)").matches);
installAppIcon();
initializeTelemetry("advisor");
const i18n = await createAppI18n("advisor");
i18n.addResourceBundle("en", "advisor", advisorResources.en);
i18n.addResourceBundle("ar", "advisor", advisorResources.ar);
createRoot(document.getElementById("root")!).render(
  <StrictMode><BrandErrorBoundary app="advisor">
    <AppMaintenance app="advisor" />
    <App />
  </BrandErrorBoundary></StrictMode>,
);

import { createRoot } from "react-dom/client";
import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { ScrollToTop } from "@/components/ScrollToTop";
import "./index.css";

// If the app's code fails to download (a stale tab or a dropped connection),
// reload once instead of leaving an error screen; the flag stops a reload loop.
const App = lazy(() =>
  import("./App").then(
    (module) => {
      sessionStorage.removeItem("hj:app-reload");
      return module;
    },
    (error) => {
      if (!sessionStorage.getItem("hj:app-reload")) {
        sessionStorage.setItem("hj:app-reload", "1");
        window.location.reload();
        return new Promise<never>(() => {});
      }
      throw error;
    },
  ),
);
const SampleGame = lazy(() => import("./features/sample-game/SampleGame"));

// Fast OAuth bridge redirect — fires before React boots so the system browser
// shows hoopjournal.me in the iOS dialog, then immediately navigates to the
// lovable.app broker without waiting for the full SPA to hydrate.
if (window.location.pathname === '/oauth-bridge') {
  const params = new URLSearchParams(window.location.search);
  const brokerUrl = params.get('broker_url');
  if (brokerUrl) {
    console.log('[OAuthBridge] Fast redirect to broker:', brokerUrl);
    window.location.replace(brokerUrl);
    // Stop execution — don't mount React
  } else {
    window.location.replace('/');
  }
} else {
  // Keep shell visible during auth flows — Index.tsx calls __dismissShell after route resolves.
  // For non-auth cold starts, dismiss after React mounts and first paint.
  const isAuthFlow = window.location.search.includes('postAuth') ||
    window.location.pathname === '/auth/callback';
  createRoot(document.getElementById("root")!).render(
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <BrowserRouter>
        <ScrollToTop />
        <Sonner />
        <Suspense fallback={<div role="status" className="p-6 text-center">Loading Hoop Journal…</div>}>
          <Routes>
            <Route path="/demo" element={<SampleGame />} />
            <Route path="/*" element={<App />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ThemeProvider>,
  );
  if (!isAuthFlow) {
    // Use rAF to ensure React has painted before removing shell
    requestAnimationFrame(() => {
      (window as any).__dismissShell?.();
    });
  }
}

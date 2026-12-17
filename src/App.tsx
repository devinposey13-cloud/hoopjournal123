import { lazy, useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { ProfileProvider } from "@/components/profile/ProfileProvider";
import { PlanContext, usePlanState } from "@/hooks/usePlanState";
import { GlobalPaywall } from "@/components/paywall/GlobalPaywall";
import { OfflineIndicator } from "@/components/OfflineIndicator";
import { isNativeApp, getPlatform } from "@/lib/platform";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import Index from "./pages/Index";
import GameDetail from "./pages/GameDetail";
import PublicProfile from "./pages/PublicProfile";
import ResetPassword from "./pages/ResetPassword";
import Pricing from "./pages/Pricing";
import Billing from "./pages/Billing";
import Upgrade from "./pages/Upgrade";
import OnboardingFinish from "./pages/OnboardingFinish";
import Rewards from "./pages/Rewards";
import RingOfHonor from "./pages/RingOfHonor";
import Log from "./pages/Log";
import Progress from "./pages/Progress";
import Profile from "./pages/Profile";
import NotFound from "./pages/NotFound";
import Notifications from "./pages/Notifications";
import OAuthCallback from "./pages/OAuthCallback";
import ParentDashboard from "./pages/ParentDashboard";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import TermsOfService from "./pages/TermsOfService";
import EULA from "./pages/EULA";
import ClaimCard from "./pages/ClaimCard";
import DeleteAccount from "./pages/DeleteAccount";
import { AppleAuthDebugOverlay } from "./components/settings/AppleAuthDebugOverlay";

const Courtside = lazy(() => import("./features/courtside/Courtside"));

const queryClient = new QueryClient();
const SavedGames = lazy(() => import("./features/courtside/SavedGames"));

// Check for OAuth errors in URL on app load
function OAuthErrorHandler() {
  useEffect(() => {
    const url = new URL(window.location.href);
    const error = url.searchParams.get('error') || new URLSearchParams(url.hash.slice(1)).get('error');
    const errorDesc = url.searchParams.get('error_description') || new URLSearchParams(url.hash.slice(1)).get('error_description');
    if (error) {
      console.error('[OAuth] URL error:', error, errorDesc);
      setTimeout(() => {
        toast.error(errorDesc || error || 'Sign-in failed');
      }, 100);
      url.searchParams.delete('error');
      url.searchParams.delete('error_description');
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  return null;
}

// Log runtime environment on startup and initialize Apple Auth
function RuntimeLogger() {
  useEffect(() => {
    const platform = getPlatform();
    const native = isNativeApp();
    console.log(`[Runtime] Platform: ${platform}, isNative: ${native}, UA: ${navigator.userAgent}`);

    // Initialize Apple JS SDK for native iOS/Web sign in
    import('@/lib/apple-auth').then(({ initAppleAuth }) => {
      initAppleAuth();
    });
  }, []);

  return null;
}


function PlanProvider({ children }: { children: React.ReactNode }) {
  const planState = usePlanState();
  return <PlanContext.Provider value={planState}>{children}</PlanContext.Provider>;
}

function OldScorebookRedirect() {
  const location = useLocation();
  return <Navigate replace to={"/mode/courtside/saved-games" + location.search} />;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <PlanProvider>
        <ProfileProvider>
          <TooltipProvider>
            <OfflineIndicator />
            <Toaster />
            <OAuthErrorHandler />
            <RuntimeLogger />
            <AppleAuthDebugOverlay />
            <GlobalPaywall />

            <Routes>
              <Route path="/auth/callback" element={<OAuthCallback />} />

              <Route path="/" element={<Index />} />
              <Route path="/mode/courtside" element={<Courtside />} />
              <Route path="/mode/courtside/sample" element={<Courtside sample />} />
              <Route path="/mode/courtside/saved-games" element={<SavedGames />} />
              <Route path="/team-mode" element={<OldScorebookRedirect />} />
              <Route path="/log" element={<Log />} />
              <Route path="/log/:subTab" element={<Log />} />
              <Route path="/progress" element={<Progress />} />
              <Route path="/progress/:subTab" element={<Progress />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/pricing" element={<Pricing />} />
              <Route path="/billing" element={<Billing />} />
              <Route path="/settings/billing" element={<Billing />} />
              <Route path="/upgrade" element={<Upgrade />} />
              <Route path="/onboarding/finish" element={<OnboardingFinish />} />
              <Route path="/onboarding/pricing-preview" element={<OnboardingFinish />} />
              <Route path="/rewards" element={<Rewards />} />
              <Route path="/ring-of-honor" element={<RingOfHonor />} />
              <Route path="/game/:id" element={<GameDetail />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/game/scheduled/:scheduledId" element={<GameDetail />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/parent/:token" element={<ParentDashboard />} />
              <Route path="/privacy" element={<PrivacyPolicy />} />
              <Route path="/terms" element={<TermsOfService />} />
              <Route path="/eula" element={<EULA />} />
              <Route path="/claim" element={<ClaimCard />} />
              <Route path="/delete-account" element={<DeleteAccount />} />
              <Route path="/:username" element={<PublicProfile />} />
              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </TooltipProvider>
        </ProfileProvider>
      </PlanProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;

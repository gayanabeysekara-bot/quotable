// The published marketing page: the real landing page + studio components in static mode.
// Waitlist sign-ups go to the page's shared database when the viewer can write to it.
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { PresenceApp } from "@/components/PresenceApp";
import { SiteModeContext, type SiteMode } from "@/lib/site-mode";

type Db = { doc: (path: string) => { set: (v: Record<string, unknown>) => Promise<unknown> } };
type UserCap = { id: () => Promise<string> };
type ClaudeRuntime = { use: (name: string) => Promise<unknown> };

function StaticSite() {
  const [mode, setMode] = useState<SiteMode>({ static: true, submitWaitlist: null });
  useEffect(() => {
    const claude = (window as unknown as { claude?: ClaudeRuntime }).claude;
    if (!claude?.use) return;
    (async () => {
      const [db, user] = (await Promise.all([claude.use("db"), claude.use("user")])) as [Db | null, UserCap | null];
      if (!db || !user) return;
      const id = await user.id();
      setMode({
        static: true,
        // One sign-up per visitor; only the page owner and editors can read the list.
        submitWaitlist: async (email, plan, billing) => {
          await db.doc(`waitlist/${id}`).set({ email: email.trim().toLowerCase(), plan, billing, createdAt: new Date().toISOString() });
        },
      });
    })().catch(() => {});
  }, []);
  return (
    <SiteModeContext.Provider value={mode}>
      <PresenceApp />
    </SiteModeContext.Provider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StaticSite />
  </StrictMode>,
);

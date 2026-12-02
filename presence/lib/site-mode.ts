"use client";
// "static" = the published marketing page (no server): no accounts, Generate plays a
// render preview, paid plans collect waitlist sign-ups through `submitWaitlist`.
import { createContext, useContext } from "react";
import type { Billing, PlanId } from "./plans";

export type SiteMode = {
  static: boolean;
  /** Static page only: store a waitlist sign-up. Null when it can't be stored here. */
  submitWaitlist?: ((email: string, plan: PlanId, billing: Billing) => Promise<void>) | null;
};

export const SiteModeContext = createContext<SiteMode>({ static: false });
export const useSiteMode = () => useContext(SiteModeContext);

import { Suspense } from "react";
import { AccountView } from "@/components/AccountView";

export const metadata = { title: "Account — Presence by Wellnox Studio" };

export default function AccountPage() {
  return (
    <Suspense>
      <AccountView />
    </Suspense>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { AuthPanel } from "@/components/sell/auth-panel";

export function LoginClient() {
  const router = useRouter();
  return (
    <AuthPanel
      initialMode="login"
      title="Welcome back"
      description="Sign in to track your sell requests and pickups."
      onSignedIn={() => {
        // Only follow same-site paths, never a full address.
        const next = new URLSearchParams(window.location.search).get("next");
        router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : "/account");
        router.refresh();
      }}
    />
  );
}

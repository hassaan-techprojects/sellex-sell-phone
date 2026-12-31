import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/shell";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s | SellEx Admin" },
  robots: { index: false, follow: false },
};

// Staff-only area. The shell checks the sign-in and sends everyone else to /login.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* The admin is a dense work tool: a slightly smaller base size fits more on screen. */}
      <style>{"html{font-size:87.5%}"}</style>
      <Suspense
        fallback={
          <div className="grid min-h-svh place-items-center bg-canvas text-sm text-muted" role="status">
            Checking your staff sign-in…
          </div>
        }
      >
        <AdminShell>{children}</AdminShell>
      </Suspense>
    </>
  );
}

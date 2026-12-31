import type { Metadata } from "next";
import { Dashboard } from "@/components/admin/sections/dashboard";

export const metadata: Metadata = { title: "Dashboard" };

export default function Page() {
  return <Dashboard />;
}

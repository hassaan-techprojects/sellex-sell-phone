import type { Metadata } from "next";
import { Settings } from "@/components/admin/sections/staff";

export const metadata: Metadata = { title: "Admin Settings" };

export default function Page() {
  return <Settings />;
}

import type { Metadata } from "next";
import { Reports } from "@/components/admin/sections/reports";

export const metadata: Metadata = { title: "Reports" };

export default function Page() {
  return <Reports />;
}

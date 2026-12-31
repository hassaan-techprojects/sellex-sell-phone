import type { Metadata } from "next";
import { FinancePage } from "@/components/admin/sections/money";

export const metadata: Metadata = { title: "Finance & Profit" };

export default function Page() {
  return <FinancePage />;
}

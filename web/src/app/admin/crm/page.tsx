import type { Metadata } from "next";
import { Crm } from "@/components/admin/sections/crm";

export const metadata: Metadata = { title: "Sell Visitors" };

export default function Page() {
  return <Crm />;
}

import type { Metadata } from "next";
import { Inventory } from "@/components/admin/sections/money";

export const metadata: Metadata = { title: "Inventory" };

export default function Page() {
  return <Inventory />;
}

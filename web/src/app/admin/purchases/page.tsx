import type { Metadata } from "next";
import { Purchases } from "@/components/admin/sections/money";

export const metadata: Metadata = { title: "Purchases" };

export default function Page() {
  return <Purchases />;
}

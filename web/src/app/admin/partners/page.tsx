import type { Metadata } from "next";
import { Partners } from "@/components/admin/sections/money";

export const metadata: Metadata = { title: "Partners" };

export default function Page() {
  return <Partners />;
}

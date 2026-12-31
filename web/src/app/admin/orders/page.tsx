import type { Metadata } from "next";
import { Orders } from "@/components/admin/sections/orders";

export const metadata: Metadata = { title: "Orders Management" };

export default function Page() {
  return <Orders />;
}

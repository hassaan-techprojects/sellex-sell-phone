import type { Metadata } from "next";
import { Permissions } from "@/components/admin/sections/people";

export const metadata: Metadata = { title: "Permissions" };

export default function Page() {
  return <Permissions />;
}

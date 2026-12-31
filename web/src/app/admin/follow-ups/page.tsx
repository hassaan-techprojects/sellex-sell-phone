import type { Metadata } from "next";
import { Followups } from "@/components/admin/sections/followups";

export const metadata: Metadata = { title: "Follow-ups" };

export default function Page() {
  return <Followups />;
}

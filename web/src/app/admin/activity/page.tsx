import type { Metadata } from "next";
import { Activity } from "@/components/admin/sections/people";

export const metadata: Metadata = { title: "Activity Logs" };

export default function Page() {
  return <Activity />;
}

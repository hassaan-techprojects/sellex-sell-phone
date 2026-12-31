import type { Metadata } from "next";
import { Statuses } from "@/components/admin/sections/people";

export const metadata: Metadata = { title: "Disable / Enable" };

export default function Page() {
  return <Statuses />;
}

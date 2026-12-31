import type { Metadata } from "next";
import { LeadDetail } from "@/components/admin/sections/lead-detail";

export const metadata: Metadata = { title: "Lead details" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LeadDetail id={id} />;
}

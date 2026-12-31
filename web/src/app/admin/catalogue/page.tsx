import type { Metadata } from "next";
import { Catalogue } from "@/components/admin/sections/catalogue";

export const metadata: Metadata = { title: "Phone Brands" };

export default function Page() {
  return <Catalogue />;
}

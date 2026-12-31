import type { Metadata } from "next";
import { UsersPage } from "@/components/admin/sections/people";

export const metadata: Metadata = { title: "Users" };

export default function Page() {
  return <UsersPage />;
}

import type { Metadata } from "next";
import { AccountClient } from "@/components/account/account-client";
import { Container } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "My account",
  robots: { index: false, follow: false },
};

export default function AccountPage() {
  return (
    <main className="bg-canvas">
      <Container className="py-8 sm:py-12">
        <AccountClient />
      </Container>
    </main>
  );
}

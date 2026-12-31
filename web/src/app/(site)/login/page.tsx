import type { Metadata } from "next";
import { Clock3, IndianRupee, Truck } from "lucide-react";
import { LoginClient } from "@/components/sell/login-client";
import { Container } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Login or Sign Up",
  robots: { index: false, follow: true },
};

const points = [
  { icon: IndianRupee, title: "Know your price first", text: "See the most we pay before you share anything." },
  { icon: Truck, title: "Pickup from your door", text: "We collect your phone anywhere we serve in Bengaluru." },
  { icon: Clock3, title: "Track every request", text: "Follow each sell request from submitted to sold." },
];

export default function LoginPage() {
  return (
    <main className="bg-canvas">
      <Container className="py-6 lg:flex lg:min-h-[calc(100svh-4rem)] lg:items-center lg:justify-center lg:py-[3svh]">
        <div className="mx-auto grid w-full max-w-4xl overflow-hidden rounded-[1.75rem] border border-line bg-surface shadow-card lg:grid-cols-[0.9fr_1fr]">
          {/* Deep wine panel: what signing in gets you. */}
          <section className="relative hidden flex-col justify-between overflow-hidden bg-[#6a1830] p-9 text-white lg:flex" aria-label="Why sign in">
            <span aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-[#7d1c38]" />
            <span aria-hidden className="pointer-events-none absolute -bottom-20 -left-10 size-48 rounded-full bg-[#59172e]" />

            <div className="relative">
              <h1 className="font-display text-[1.9rem] font-extrabold leading-[1.1] tracking-tight text-white">Your old phone, sold without the hassle.</h1>
              <ul className="mt-7 grid gap-4">
                {points.map(({ icon: Icon, title, text }) => (
                  <li key={title} className="flex gap-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-tag text-night">
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span>
                      <strong className="block text-sm font-semibold">{title}</strong>
                      <span className="block text-[0.8rem] leading-snug text-white/70">{text}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <p className="relative mt-8 border-t border-white/15 pt-4 text-[0.8rem] text-white/65">
              SellEx staff sign in here too. You&apos;ll go straight to the admin.
            </p>
          </section>

          <section className="flex items-center px-5 py-8 sm:px-10 lg:px-11 lg:py-7">
            <LoginClient />
          </section>
        </div>
      </Container>
    </main>
  );
}

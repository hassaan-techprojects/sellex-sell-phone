import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui/primitives";
import { BRANDS } from "@/data/site";

export function SiteFooter() {
  return (
    <footer className="mt-auto bg-black text-white/70">
      <Container className="grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div className="lg:col-span-2">
          <Image src="/images/logo.jpg" alt="SellEx" width={120} height={30} className="h-7 w-auto" />
          <p className="mt-4 max-w-sm text-sm leading-relaxed">
            Turn the smartphone you no longer use into money in your pocket, with a clear estimate and doorstep pickup across
            Bengaluru.
          </p>
        </div>
        <nav aria-label="Popular brands">
          <h2 className="text-sm font-bold text-white">Sell by brand</h2>
          <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            {BRANDS.slice(0, 8).map((b) => (
              <li key={b.slug}>
                <Link href={`/sell/${b.slug}`} className="hover:text-white">
                  {b.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Company">
          <h2 className="text-sm font-bold text-white">SellEx</h2>
          <ul className="mt-4 space-y-2 text-sm">
            <li><Link href="/sell" className="hover:text-white">Sell your phone</Link></li>
            <li><Link href="/#how-it-works" className="hover:text-white">How it works</Link></li>
            <li><Link href="/#faq" className="hover:text-white">FAQ</Link></li>
            <li><Link href="/login" className="hover:text-white">Login / Sign up</Link></li>
          </ul>
        </nav>
      </Container>
      <div className="border-t border-white/10">
        <Container className="flex flex-col gap-2 py-5 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p>© 2027 Sellex. All rights reserved.</p>
          <p>Designed &amp; Developed By <a href="https://www.zelrus.in/" target="_blank" rel="noopener noreferrer" className="text-white hover:underline">Zelrus Technologies</a></p>
          <p>Doorstep pickup available in Bengaluru Urban.</p>
          <a href="#main" aria-label="Back to top" className="font-semibold text-white hover:underline">Back to top ↑</a>
        </Container>
      </div>
    </footer>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LocationPicker, type Pickup } from "@/components/sell/location-picker";
import { Button } from "@/components/ui/button";
import { Alert, Skeleton } from "@/components/ui/primitives";
import { formatINR } from "@/lib/format";

type PriceState =
  | { status: "loading" }
  | { status: "ready"; price: number }
  | { status: "unset" }
  | { status: "error" };

export function PricePanel({ brand, model, storage }: { brand: string; model: string; storage: string }) {
  const router = useRouter();
  const [price, setPrice] = useState<PriceState>({ status: "loading" });
  const [pickup, setPickup] = useState<Pickup | null>(null);
  const [attempt, setAttempt] = useState(0);

  // The API also records a sell lead when a signed-in customer views a price.
  useEffect(() => {
    const controller = new AbortController();
    const q = new URLSearchParams({ brand, model, storage });
    fetch(`/api/admin/public-price?${q}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Price lookup failed"))))
      .then((d) =>
        setPrice(d.available && d.price != null ? { status: "ready", price: Number(d.price) } : { status: "unset" })
      )
      .catch((e) => e.name !== "AbortError" && setPrice({ status: "error" }));
    return () => controller.abort();
  }, [brand, model, storage, attempt]);

  const proceed = () => {
    if (!pickup || price.status !== "ready") return;
    const q = new URLSearchParams({ brand, model, storage, pin: pickup.pin, area: pickup.area });
    router.push(`/sell/evaluate?${q}`);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-card bg-night p-6 text-white sm:p-8">
        <p className="text-sm font-semibold text-white/70">Get up to</p>
        {price.status === "loading" && <Skeleton className="mt-2 h-12 w-48 bg-white/15" />}
        {price.status === "ready" && (
          <p className="mt-1 animate-rise font-display text-5xl font-extrabold tracking-tight text-white">{formatINR(price.price)}</p>
        )}
        {price.status === "unset" && <p className="mt-2 text-2xl font-bold text-white">Price not set yet</p>}
        {price.status === "error" && <p className="mt-2 text-2xl font-bold text-white">Price unavailable</p>}
        <p className="mt-3 text-sm text-white/70">
          This is the highest price for a phone in perfect condition. Your final offer depends on the condition questions next.
        </p>
      </div>

      {price.status === "unset" && (
        <Alert tone="warning">
          We haven’t set a price for this variant yet, so it can’t be sold online right now. Please check back soon or choose
          another phone.
        </Alert>
      )}
      {price.status === "error" && (
        <Alert tone="danger" className="flex items-center justify-between gap-3">
          <span>We couldn’t check the price. Check your connection and try again.</span>
          <Button variant="secondary" onClick={() => setAttempt((a) => a + 1)}>
            Retry
          </Button>
        </Alert>
      )}

      {price.status === "ready" && (
        <>
          <LocationPicker value={pickup} onChange={setPickup} />
          {/* Sticky on mobile so the main action is always in reach. */}
          <div className="sticky bottom-0 -mx-4 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
            <Button size="lg" className="w-full" disabled={!pickup} onClick={proceed}>
              {pickup ? "Check my phone’s condition" : "Choose a pickup area to continue"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

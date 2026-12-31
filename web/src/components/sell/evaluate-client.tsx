"use client";

import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { EvaluationFlow } from "@/components/sell/evaluation-flow";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/primitives";
import { BENGALURU_PINS } from "@/data/bengaluru-pins";

// Reads the chosen phone and pickup area from the URL and checks them before
// starting the questions. The server re-checks everything again on submit.
export function EvaluateClient() {
  const params = useSearchParams() ?? new URLSearchParams();
  const brand = params.get("brand") || "";
  const model = params.get("model") || "";
  const storage = params.get("storage") || "";
  const pin = params.get("pin") || "";
  const area = params.get("area") || "";

  const device = useMemo(() => ({ brand, model, storage, pin, area }), [brand, model, storage, pin, area]);
  const validArea = Boolean(BENGALURU_PINS[pin]?.includes(area));

  if (!brand || !model || !storage || !validArea) {
    return (
      <EmptyState
        title="Let’s start with your phone"
        description="We need your phone model, storage and pickup area before the condition check. Please choose them again."
        action={<LinkButton href="/sell">Choose my phone</LinkButton>}
      />
    );
  }

  return <EvaluationFlow device={device} />;
}

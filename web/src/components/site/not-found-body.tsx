import { LinkButton } from "@/components/ui/button";
import { Container } from "@/components/ui/primitives";

// Shared 404 message; the pages around it supply the header and footer.
export function NotFoundBody() {
  return (
    <div className="flex flex-1 items-center">
      <Container className="py-20 text-center">
        <p className="font-display text-6xl font-extrabold text-wine-600">404</p>
        <h1 className="mt-4 text-3xl font-extrabold">We couldn’t find that page</h1>
        <p className="mx-auto mt-3 max-w-md text-muted">
          The link may be old, or the phone may no longer be listed. You can start again by choosing your phone.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <LinkButton href="/" variant="secondary" size="lg">
            Go to home
          </LinkButton>
          <LinkButton href="/sell" size="lg">
            Sell a phone
          </LinkButton>
        </div>
      </Container>
    </div>
  );
}

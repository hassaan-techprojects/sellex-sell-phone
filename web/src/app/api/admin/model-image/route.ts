import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { str } from "@/lib/http";

// Picture for a model that has no photo saved, in the same order as the old
// site: an image link staff saved in the dashboard, then the matching
// Wikipedia article picture, then a simple drawing so no model is blank.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const brand = str(q.get("brand"), 60);
  const model = str(q.get("model"), 120);
  const name = model.toLowerCase().startsWith(brand.toLowerCase()) ? model : `${brand} ${model}`.trim();

  if (name) {
    try {
      const own = await db().query<{ value: string }>(
        "SELECT value FROM site_records WHERE section='images' AND is_active AND lower(title)=lower($1) LIMIT 1",
        [name]
      );
      const saved = own.rows[0]?.value;
      if (saved && /^https:\/\//i.test(saved)) return redirect(saved);

      const thumb = await wikipediaThumbnail(name);
      if (thumb) return redirect(thumb);
    } catch (error) {
      console.error("Model image:", error instanceof Error ? error.message : error);
    }
  }
  return drawing(name);
}

function redirect(url: string) {
  const response = NextResponse.redirect(url, 302);
  response.headers.set("Cache-Control", "public, max-age=86400");
  return response;
}

const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9+]/g, "");

async function wikipediaThumbnail(name: string): Promise<string | null> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "search",
    gsrsearch: name,
    gsrlimit: "5",
    prop: "pageimages",
    piprop: "thumbnail",
    pithumbsize: "400",
  });
  const response = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, {
    headers: { "User-Agent": "SellEx/1.0" },
    signal: AbortSignal.timeout(5000),
    next: { revalidate: 86400 },
  });
  if (!response.ok) return null;
  const data = (await response.json()) as {
    query?: { pages?: Record<string, { title: string; thumbnail?: { source: string } }> };
  };
  const page = Object.values(data.query?.pages ?? {}).find((p) => p.thumbnail && plain(p.title) === plain(name));
  const source = page?.thumbnail?.source;
  return source && /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(source) ? source : null;
}

function drawing(name: string) {
  const label = name.slice(0, 34).replace(/[&<>"']/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 360"><rect width="300" height="360" fill="#fff"/><g stroke="#222" stroke-width="4"><rect x="45" y="35" width="100" height="250" rx="18" fill="#70283d"/><rect x="155" y="35" width="100" height="250" rx="18" fill="#222"/><circle cx="182" cy="66" r="13" fill="#555"/><circle cx="182" cy="100" r="13" fill="#555"/></g><rect x="73" y="43" width="44" height="9" rx="4" fill="#000"/><text x="150" y="325" text-anchor="middle" font-family="sans-serif" font-size="15">${label}</text></svg>`;
  return new NextResponse(svg, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=86400",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}

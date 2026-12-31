// URL-safe slug for model names and storage labels: "iPhone 15 Pro" -> "iphone-15-pro".
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/\+/g, "-plus")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Image for a catalogue model. Saved links can be an https URL, one of our own
// paths (such as /api/admin/model-photo/12), or a file path from the old site
// ("assets/Models/iphone/iPhone 12.png", now under public/). Anything else, or
// no link, falls back to the model-image route (saved link, Wikipedia, drawing).
export function modelImage(url: string | null | undefined, brand: string, model: string): string {
  const value = url?.trim();
  if (value) {
    if (/^https:\/\//i.test(value)) return value;
    if (value.startsWith("/") && !value.startsWith("//")) return value;
    if (/^assets\/[\w ./+()-]+\.(png|jpe?g|webp)$/i.test(value) && !value.includes("..")) {
      return "/" + value.split("/").map(encodeURIComponent).join("/");
    }
  }
  return `/api/admin/model-image?${new URLSearchParams({ brand, model })}`;
}

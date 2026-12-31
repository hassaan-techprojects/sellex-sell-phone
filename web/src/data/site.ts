// Public site content. Copy is taken from the current SellEx site; do not add
// invented statistics, reviews or contact details here.

export const SITE = {
  name: "SellEx",
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://sellex-sell-phone.vercel.app",
  tagline: "Sell old phones online with clear pricing",
  serviceArea: "Bengaluru",
};

export type Brand = { name: string; slug: string; logo: string };

// Brand names must match device_catalog_brands.name exactly.
export const BRANDS: Brand[] = [
  { name: "Apple", slug: "apple", logo: "/brands/apple.png" },
  { name: "Samsung", slug: "samsung", logo: "/brands/samsung.png" },
  { name: "OnePlus", slug: "oneplus", logo: "/brands/oneplus.png" },
  { name: "Google", slug: "google", logo: "/brands/google.png" },
  { name: "Xiaomi", slug: "xiaomi", logo: "/brands/xiaomi.png" },
  { name: "Vivo", slug: "vivo", logo: "/brands/vivo.png" },
  { name: "OPPO", slug: "oppo", logo: "/brands/oppo.png" },
  { name: "realme", slug: "realme", logo: "/brands/realme.png" },
  { name: "Motorola", slug: "motorola", logo: "/brands/motorola.png" },
  { name: "POCO", slug: "poco", logo: "/brands/poco.png" },
  { name: "iQOO", slug: "iqoo", logo: "/brands/iqoo.png" },
  { name: "Nothing", slug: "nothing", logo: "/brands/nothing.png" },
  { name: "CMF", slug: "cmf", logo: "/brands/cmf.png" },
  { name: "ASUS", slug: "asus", logo: "/brands/asus.png" },
];

export function brandBySlug(slug: string): Brand | undefined {
  return BRANDS.find((b) => b.slug === slug.toLowerCase());
}

export const STEPS = [
  {
    title: "Choose your phone",
    body: "Select your smartphone brand and model to begin. We’ll guide you through the details needed to identify your device.",
  },
  {
    title: "Share its condition",
    body: "Answer a few simple questions about the display, body, battery and working condition.",
  },
  {
    title: "Review your next step",
    body: "See the available evaluation and collection details before you decide to proceed.",
  },
];

export const BENEFITS = [
  {
    title: "Easy doorstep pickup",
    body: "Enjoy the convenience of a hassle-free doorstep pickup service. We come to you, saving you time and effort.",
    image: "/images/sellex-benefit-pickup.jpg",
  },
  {
    title: "Assured best price",
    body: "Get a clear evaluation based on your phone model and its condition, so you can understand the value before proceeding.",
    image: "/images/sellex-benefit-price.jpg",
  },
  {
    title: "People-first support",
    body: "Real help when you need it. Our team is here to guide you through the selling process and keep every step clear.",
    image: "/images/sellex-benefit-support.jpg",
  },
];

export const FAQS = [
  {
    q: "How do I sell my phone with SellEx?",
    a: "Start by choosing your phone brand and model. Then share the requested details about its condition and review the available next steps.",
  },
  {
    q: "Which phone brands can I sell?",
    a: "You can sell phones from Apple, Samsung, OnePlus, Google, Xiaomi, Vivo, OPPO, realme, Motorola, POCO, iQOO, Nothing, CMF and ASUS. The models available are shown in the catalogue for each brand.",
  },
  {
    q: "How is my phone’s value evaluated?",
    a: "The evaluation considers the phone model and the condition details you share, including its display, body, battery and working functions.",
  },
  {
    q: "Do I have to proceed after seeing the evaluation?",
    a: "No. Review the available evaluation and collection details first. You can decide whether you want to proceed.",
  },
  {
    q: "Can I sell a phone with damage or faults?",
    a: "Yes. Share the phone’s condition honestly during the guided questions. The evaluation will take the details you provide into account.",
  },
  {
    q: "Where is pickup available?",
    a: "Doorstep pickup is currently available across Bengaluru Urban. You choose your area by PIN code before the evaluation.",
  },
];

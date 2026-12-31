import Image from "next/image";
import Link from "next/link";
import { BRANDS, type Brand } from "@/data/site";

export function BrandGrid({ brands = BRANDS }: { brands?: Brand[] }) {
  return (
    <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-7">
      {brands.map((brand) => (
        <li key={brand.slug}>
          <Link
            href={`/sell/${brand.slug}`}
            className="group flex aspect-[4/3] flex-col lg:aspect-auto lg:h-[clamp(5.5rem,15svh,8.5rem)] items-center justify-center gap-2 rounded-card border border-line bg-surface p-3 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-wine-300 hover:shadow-lift"
          >
            <Image
              src={brand.logo}
              alt=""
              width={96}
              height={48}
              className="h-9 w-auto max-w-[80%] object-contain transition-transform duration-200 group-hover:scale-105"
            />
            <span className="text-xs font-semibold text-muted group-hover:text-wine-700">{brand.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

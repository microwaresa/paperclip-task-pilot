import { useQuery } from "@tanstack/react-query";
import { brandQuery } from "@/lib/settings.functions";
import { DEFAULT_BRAND } from "@/lib/brand";

/** The admin-configured store name, for use inside text. */
export function StoreName() {
  return <>{useQuery(brandQuery).data?.storeName ?? DEFAULT_BRAND.storeName}</>;
}

/** Logo image when uploaded, otherwise the store name as text. */
export function StoreLogo({ className = "", imgClass = "h-9" }: { className?: string; imgClass?: string }) {
  const b = useQuery(brandQuery).data ?? DEFAULT_BRAND;
  if (b.logoUrl) return <img src={b.logoUrl} alt={b.storeName} className={`${imgClass} w-auto max-w-40 object-contain`} />;
  return <span className={className}>{b.storeName}<span className="text-accent">.</span></span>;
}

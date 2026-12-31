export function formatINR(value: number): string {
  return "₹" + Math.round(value).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

// One price calculation for the whole site: the staff routes use the same
// deduction chart as the customer pages (src/lib/price.ts), handed over by
// src/pages/api/legacy/[...path].ts.
const shared = () => globalThis.__sellexLegacy;

module.exports = {
  priceFor: (...args) => shared().priceFor(...args),
  validReport: (report) => shared().validReport(report),
};

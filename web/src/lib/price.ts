// Universal Evaluation Percentage Chart: the same deductions for every brand,
// model and storage. Percentages are added together and taken once from the
// Get Upto price. Ported unchanged from server/price.js.
type Chart = Record<string, Record<string, number>>;

const chart: Chart = {
  "Screen Condition": { "Minor Spot": 5, "Major Spot": 12 },
  "Touch Glass Condition": {
    "Minor Scratches or less than 2 scratches": 2,
    "Heavy Scratches": 5,
    "Screen Cracked or Glass Broken": 20,
  },
  "Back Panel Condition": {
    "Minor Scratches or less than 2 scratches": 2,
    "Heavy Scratches": 5,
    "Back Panel Broken": 12,
  },
  "Center or Side Panel Condition": {
    "Minor dents or scratches": 2,
    "Major dents or heavy scratches": 5,
    "Center panel cracked or buttons missing or bent panel": 15,
  },
  "Original charger of the device": { No: 1 },
  "Box with the same IMEI": { No: 1 },
  "Bill with the same IMEI": { No: 2 },
};

const faults: [string, number][] = [
  ["Battery Health is 83% or below or battery issue", 5],
  ["Front Camera not working", 8],
  ["Back Camera not working", 12],
  ["Camera Glass Broken", 5],
  ["Network problem", 20],
  ["Speaker not working", 4],
  ["Mic not working", 4],
  ["Touch ID or Face ID not working", 15],
  ["Volume Button not working", 3],
  ["WiFi or Bluetooth not working", 8],
  ["Charging Port not working", 6],
  ["Proximity Sensor not working", 3],
  ["Power button not working", 4],
  ["Ear Speaker not working", 4],
  ["Vibrator not working", 2],
];
for (const [fault, percent] of faults) chart[fault] = { Yes: percent };

// One answered question: [section, label, answer]. Extra items are ignored.
export type ReportRow = unknown[];

export type Deduction = { label: string; answer: string; percent: number };

export function priceFor(upto: number | string, report: ReportRow[]) {
  const applied = new Map<string, Deduction>();
  for (const [, label, answer] of report) {
    if (typeof label !== "string" || typeof answer !== "string") continue;
    const percent =
      Object.hasOwn(chart, label) && Object.hasOwn(chart[label], answer)
        ? chart[label][answer]
        : 0;
    if (percent) applied.set(label, { label, answer, percent });
  }
  const percent = [...applied.values()].reduce((sum, a) => sum + a.percent, 0);
  const price = Math.round((Number(upto) * Math.max(0, 100 - percent)) / 100);
  return { upto: Number(upto), percent, price, applied: [...applied.values()] };
}

export function validReport(r: unknown): r is ReportRow[] {
  return Array.isArray(r) && r.length >= 25 && r.length <= 60 && r.every(Array.isArray);
}

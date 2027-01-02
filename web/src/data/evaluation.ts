// Evaluation questions, copied word-for-word from the current site
// (assets/js/apple-flow.js). The labels and answers feed the server-side
// deduction chart in lib/price.ts, so they must not be reworded.

export const OVERALL_QUESTIONS: [question: string, help: string][] = [
  ["Is the phone in proper working condition?", "Check if the phone powers on and confirm that it is in working condition."],
  ["Is the touchscreen on your phone working properly?", "Check the touch screen functionality of your phone."],
  [
    "Is the phone’s display original?",
    "Select Yes if the screen was never changed or was changed by an Authorized Service Center. Select No if it was changed at a local shop or an Unauthorized Service Center.",
  ],
  ["Is there a valid warranty for your phone?", "You’ll get a better price if your device has a manufacturer warranty."],
];

// [label, isFault]
export type PhysicalGroup = { key: string; title: string; options: [string, boolean][] };

export const PHYSICAL_GROUPS: PhysicalGroup[] = [
  { key: "screen", title: "Screen Condition", options: [["No Spot", false], ["Minor Spot", true], ["Major Spot", true]] },
  {
    key: "glass",
    title: "Touch Glass Condition",
    options: [
      ["No Scratch or Crack", false],
      ["Minor Scratches or less than 2 scratches", true],
      ["Heavy Scratches", true],
      ["Screen Cracked or Glass Broken", true],
    ],
  },
  {
    key: "back",
    title: "Back Panel Condition",
    options: [
      ["No defect on back panel", false],
      ["Minor Scratches or less than 2 scratches", true],
      ["Heavy Scratches", true],
      ["Back Panel Broken", true],
    ],
  },
  {
    key: "side",
    title: "Center or Side Panel Condition",
    options: [
      ["No defect on center panel", false],
      ["Minor dents or scratches", true],
      ["Major dents or heavy scratches", true],
      ["Center panel cracked or buttons missing or bent panel", true],
    ],
  },
];

// [key, label]
export const FUNCTIONAL_OPTIONS: [string, string][] = [
  ["battery", "Battery Issue"],
  ["frontCamera", "Front Camera not working"],
  ["backCamera", "Back Camera not working"],
  ["cameraGlass", "Camera Glass Broken"],
  ["network", "Network problem"],
  ["speaker", "Speaker not working"],
  ["mic", "Mic not working"],
  ["biometric", "Touch ID or Face ID not working"],
  ["volume", "Volume Button not working"],
  ["wireless", "WiFi or Bluetooth not working"],
  ["charging", "Charging Port not working"],
  ["proximity", "Proximity Sensor not working"],
  ["power", "Power button not working"],
  ["earSpeaker", "Ear Speaker not working"],
  ["vibrator", "Vibrator not working"],
];

export const WARRANTY_RANGES = [
  "Purchase date below 3 months",
  "Purchase date between 3 to 6 months",
  "Purchase date between 6 to 11 months",
  "Above 11 months",
];

// Short form used in the report row (matches the old report exactly).
const WARRANTY_REPORT = ["Below 3 months", "3 to 6 months", "6 to 11 months", "Above 11 months"];

export const ACCESSORIES: [string, string][] = [
  ["charger", "Original charger of the device"],
  ["box", "Box with the same IMEI"],
  ["bill", "Bill with the same IMEI"],
];

export type Answers = {
  overall: ({ index: number; answer: "Yes" | "No" })[];
  physical: Record<string, string>;
  functional: string[];
  warranty: string | null; // "range-0".."range-3" | "custom" | null
  customAge: string;
  batteryHealth: string;
  accessories: string[];
};

export const EMPTY_ANSWERS: Answers = {
  overall: [],
  physical: {},
  functional: [],
  warranty: null,
  customAge: "",
  batteryHealth: "",
  accessories: [],
};

export function hasFault(a: Answers): boolean {
  const overallFault = a.overall.some((x) => x.index < 3 && x.answer === "No");
  const physicalFault = PHYSICAL_GROUPS.some((g) => g.options.find((o) => o[0] === a.physical[g.key])?.[1]);
  return overallFault || physicalFault || a.functional.length > 0;
}

// The 27-row report the server prices from. Same rows and wording as the old site.
export function buildReport(a: Answers): [string, string, string][] {
  const yes = (v: boolean) => (v ? "Yes" : "No");
  const fault = hasFault(a);
  const age = fault
    ? "Skipped (fault reported)"
    : a.warranty === "custom"
      ? `${a.customAge} month(s)`
      : a.warranty?.startsWith("range-")
        ? WARRANTY_REPORT[Number(a.warranty.slice(-1))]
        : "Not answered";
  return [
    ...OVERALL_QUESTIONS.map(
      ([q], i) => ["Overall condition", q, a.overall.find((x) => x.index === i)?.answer || "Not answered"] as [string, string, string]
    ),
    ...PHYSICAL_GROUPS.map((g) => ["Physical condition", g.title, a.physical[g.key] || "Not answered"] as [string, string, string]),
    ...FUNCTIONAL_OPTIONS.map(([key, label]) => ["Functional issue", label, yes(a.functional.includes(key) || (key === "battery" && /^\\d+$/.test(a.batteryHealth) && Number(a.batteryHealth) <= 83))] as [string, string, string]),
    ["Warranty", "Age of the mobile", age],
    ...ACCESSORIES.map(([key, label]) => ["Accessories", label, yes(a.accessories.includes(key))] as [string, string, string]),
  ];
}

// Evaluation summary saved with the sell request (same shape the admin reads today).
export function buildSummary(a: Answers) {
  const fault = hasFault(a);
  return {
    overallQuestions: OVERALL_QUESTIONS.map(([question, help], index) => ({
      question,
      help,
      answer: a.overall.find((x) => x.index === index)?.answer || null,
    })),
    overallAnswers: a.overall,
    physicalGroups: PHYSICAL_GROUPS.map((g) => ({ key: g.key, title: g.title, answer: a.physical[g.key] || null })),
    physicalAnswers: a.physical,
    functionalIssues: FUNCTIONAL_OPTIONS.filter(([key]) => a.functional.includes(key)).map(([key, label]) => ({ key, label })),
    functionalSelected: a.functional,
    batteryHealthPercent: a.batteryHealth || null,
    warranty: { value: a.warranty, customAgeMonths: a.customAge || null, skipped: fault },
    hasFault: fault,
    report: buildReport(a),
  };
}

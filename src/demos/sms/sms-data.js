// Six of the 315 invented messages, and what nine readers made of them. No message here is a real person's.
//
// From https://github.com/Aman4563/verbatim-sms at e8b680c: texts and right answers in data/dev.jsonl, readings in
// results/outcomes/dev, totals in results/summary.json. The messages are CC BY 4.0. An AI wrote them and their labels,
// and no person has checked the labels.
//
// How the six were picked, without looking at any reading: for English and Hinglish, one message about money going out,
// one about money coming in and one about no payment. Of each group the message whose ID has the lowest SHA-256, and
// never two of the same kind.

/** The fields in the order of every reading below. */
export const FIELDS = ["Direction", "Amount", "Account", "Name"];

/** `payments` counts the payments, of 220, that a reader got fully right. */
export const TOOLS = [
  { name: "altslate small", kind: "Model", payments: 139 },
  { name: "IndicFin-Edge v2", kind: "Model", payments: 56 },
  { name: "txnparse", kind: "Rules", payments: 38 },
  { name: "A dozen lines of mine", kind: "Rules", payments: 20 },
  { name: "PennyWise", kind: "Rules", payments: 19 },
  { name: "transaction-sms-parser", kind: "Rules", payments: 14 },
  { name: "indian-bank-sms-parser", kind: "Rules", payments: 2 },
  { name: "smsledger", kind: "Rules", payments: 0 },
  { name: "omoi-sms-parser", kind: "Rules", payments: 0 },
];
export const PAYMENTS = 220;

/**
 * In `text`, brackets hold what can be tapped. `gold` has the direction, then the right amount, account and names.
 * `reads` has one word for each tool, with a letter for each field: r right, w wrong, i invented, m missing, n not
 * offered by the tool.
 */
export const MESSAGES = [
  {
    id: "en-upi-string-4",
    from: "JM-SIBSMS-T",
    text: "Dr. INR [3352.50] A/c ..[978] [13Apr26] [19:41:26]. UPI/DR/[610348771764]/[SAI KRUPA VEGETABLES]/[saikrupavegetablestest2006@paytm]/order. Bal INR [84,221.16]CR. [South Indian Bank]",
    gold: ["out", ["3352.50"], ["978"], ["SAI KRUPA VEGETABLES", "saikrupavegetablestest2006@paytm"]],
    reads: "rrrw rrmr mmmm mrmm mmmm mrrw mmmm mmmm mmnm",
  },
  {
    id: "en-otp-card-2",
    from: "CP-MAHABK-T",
    text: "[874800] is the OTP for your purchase of Rs [3,316.00] at [Nykaa], card xx[1353]. It works for [5 min]. Nobody from [Bank of Maharashtra] will ever ask you for it.",
    gold: ["none", [], [], []],
    why: "A one-time password is not a payment.",
    reads: "rrrr iiii rrrr rrrr rrrr iiir rrrr rrrr rrnr",
  },
  {
    id: "en-neft-credit-info-2",
    from: "BP-BOBSMS-S",
    text: "Dear Customer, INR [61,764.50] credited in your A/c XX[9742] on [04-Oct-26]. Info: NEFT-[N27726755620230]-[NAVDEEP ENGINEERING WORKS]. Avl Bal INR [1,21,603.75]. -[Bank of Baroda]",
    gold: ["in", ["61,764.50"], ["9742"], ["NAVDEEP ENGINEERING WORKS"]],
    reads: "rrrr wrrw rrrm rrrm rrrm rrrm mmmm mmmm rnnn",
  },
  {
    id: "hg-bill-paid-5",
    from: "TM-AXISBK-T",
    text: "Bill bhar diya gaya! [Mahanagar Gas], consumer no [245408534], Rs [3,365]. Paise [29.09.2026] ko [Axis Bank] a/c X[505] se debit hue. Receipt [CWX3791279]",
    english: "The bill is paid! The money left your account on that day.",
    gold: ["out", ["3,365"], ["505"], ["Mahanagar Gas"]],
    reads: "rrrr rrrr rrrm mrrm mmmm rrrm mmmm mmmm mmnm",
  },
  {
    id: "hg-refund-4",
    from: "VM-AXISBK-S",
    text: "Aapka [Lenskart] wala refund aa gaya hai: Rs.[6,102] a/c no. ending [4877] mein [03-12-2026] ko credit kar diye gaye. Dhanyavaad, [Axis Bank]",
    english: "Your refund has arrived and is in your account.",
    gold: ["in", ["6,102"], ["4877"], ["Lenskart"]],
    reads: "rrrr rrmr rrmm mrmm mmmm rrrw mmmm mmmm rnnn",
  },
  {
    id: "hg-collect-2",
    from: "AX-PSBANK-S",
    text: "[Airtel Postpaid] ([airtelpostpaidtest5982@paytm]) ne UPI par aapse Rs.[2,260] maange hain. Dena hai to [PSB] app mein PIN daalein, nahi to Decline karein. [03/03] [2:17 pm]",
    english: "They ask you for this amount. To pay, enter your PIN in the app. If not, decline.",
    gold: ["none", [], [], []],
    why: "Somebody only asks for money. Nothing has been paid.",
    reads: "iwri iiri rrrr rrrr iirr iiri rrrr rrrr rrnr",
  },
];

/** The message in pieces: plain text, and `tap` for what stood in brackets. */
export const pieces = (text) => text.split(/(\[[^\]]+\])/).filter(Boolean).map((t) => (t[0] === "[" ? { tap: t.slice(1, -1) } : { t }));

/** A reading counts only if every field that the tool offers is right, as the project scores it. */
export const full = (read) => /^[rn]+$/.test(read) && !(read.includes("n") && read !== "rrnr");

/** What the visitor read, in the same letters as the tools. `said` is a direction and the three words tapped, or null. */
export function mine([direction, ...gold], [said, ...taps]) {
  const none = direction === "none";
  return [
    said === direction ? "r" : said === "none" ? "m" : none ? "i" : "w",
    ...gold.map((right, i) => (none ? (taps[i] === null ? "r" : "i") : taps[i] === null ? "m" : right.includes(taps[i]) ? "r" : "w")),
  ].join("");
}

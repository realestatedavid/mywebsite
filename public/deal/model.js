// Every dollar on the page and on the private activity page comes from here.
export const defaults = {
  price: 400000, reno: null, value: null, rent: null,
  deposit: 10000, advance: 80, rehabFunded: 100, rate: 10.5, points: 1,
  lenderFees: 2050, legal: 1605, recording: 457, lenderTitle: 175,
  builderInsurance: 2400, utilities: 250, taxRate: 11.58, drawFee: 199,
  renoMonths: 3, refiMonths: 2,
  refiRate: 7.25, refiLtv: 75, minDscr: 1, refiPoints: 1,
  refiLender: 2550, refiLegal: 2700, insurance: 2400, escrowMonths: 4,
  allowance: 10,
};
// label, unit, min, max
export const fields = {
  price: ["Purchase price", "$", 1, 5e6],
  reno: ["Renovation budget", "$", 0, 2e6],
  value: ["Finished value", "$", 1, 1e7],
  rent: ["Monthly rent", "$", 0, 50000],
  deposit: ["Deposit", "$", 0, 1e6],
  advance: ["Purchase financed", "%", 0, 100],
  rehabFunded: ["Renovation financed", "%", 0, 100],
  rate: ["Hard money rate", "%", 0, 30],
  points: ["Hard money points", "%", 0, 10],
  lenderFees: ["Lender processing, appraisal, courier", "$", 0, 50000],
  legal: ["Attorney, title search, plot plan", "$", 0, 50000],
  recording: ["Recording fees", "$", 0, 50000],
  lenderTitle: ["Lender's title insurance", "$", 0, 50000],
  builderInsurance: ["Builder's risk insurance (1 year)", "$", 0, 50000],
  utilities: ["Monthly utilities during project", "$", 0, 10000],
  taxRate: ["Property tax per $1,000", "$", 0, 50],
  drawFee: ["Fee per draw", "$", 0, 5000],
  renoMonths: ["Renovation time", "mo", 1, 18],
  refiMonths: ["Lease and refinance", "mo", 0, 12],
  refiRate: ["Refinance rate", "%", 0, 20],
  refiLtv: ["Maximum loan-to-value (LTV)", "%", 1, 90],
  minDscr: ["Minimum DSCR", "x", 0.5, 2],
  refiPoints: ["Refinance points", "%", 0, 10],
  refiLender: ["Appraisal, rent report, underwriting", "$", 0, 50000],
  refiLegal: ["Attorney, title, recording, payoff", "$", 0, 50000],
  insurance: ["Rental insurance (1 year)", "$", 0, 50000],
  escrowMonths: ["Tax and insurance escrow", "mo", 0, 12],
  allowance: ["Vacancy and repairs (% of rent)", "%", 0, 60],
};
export const whole = ["renoMonths", "refiMonths", "escrowMonths"];

// Returns a usable number, null for blank, or undefined when it is out of range.
export function parse(name, raw) {
  const text = String(raw ?? "").trim().toLowerCase().replace(/[$,%\s]/g, "");
  if (!text) return null;
  const m = text.match(/^(\d+\.?\d*|\.\d+)([km]?)$/);
  if (!m) return undefined;
  const n = +m[1] * ({ k: 1e3, m: 1e6 }[m[2]] || 1);
  const [, , min, max] = fields[name];
  if (n < min || n > max || (whole.includes(name) && !Number.isInteger(n)))
    return undefined;
  return n;
}

const payment = (loan, rate, months = 360) => {
  const r = rate / 1200;
  return r ? (loan * r) / (1 - (1 + r) ** -months) : loan / months;
};
const loanFor = (pay, rate, months = 360) => {
  const r = rate / 1200;
  return r ? (pay * (1 - (1 + r) ** -months)) / r : pay * months;
};

export function compute(input) {
  const a = { ...defaults };
  for (const k of Object.keys(defaults)) if (input[k] != null) a[k] = input[k];
  const reno = a.reno ?? 0;
  const initial = (a.price * a.advance) / 100;
  const holdback = (reno * a.rehabFunded) / 100;
  const loan = initial + holdback;
  const monthRate = ((a.rate / 100 / 360) * 365) / 12;

  const down = a.price - initial;
  const costs = {
    points: (loan * a.points) / 100,
    lenderFees: a.lenderFees,
    legal: a.legal,
    // Massachusetts owner's policy matches my closing at $4.25 per $1,000.
    title: a.price * 0.00425 + a.lenderTitle,
    recording: a.recording,
  };
  const fees = Object.values(costs).reduce((x, y) => x + y, 0);
  const firstInterest = initial * monthRate;
  const toBuy = down + fees + firstInterest + a.builderInsurance;
  const atClosing = toBuy - a.deposit;

  // The lender reimburses work after it is done, so each month is paid up front.
  const months = [];
  const taxHolding = (a.price * a.taxRate) / 12000;
  let balance = initial, invested = toBuy, peak = toBuy, interest = 0;
  for (let m = 1; m <= a.renoMonths + a.refiMonths; m++) {
    const working = m <= a.renoMonths;
    const work = working ? reno / a.renoMonths : 0;
    const gross = working ? holdback / a.renoMonths : 0;
    const back = Math.max(0, gross - (gross ? a.drawFee : 0));
    const due = balance * monthRate;
    interest += due;
    invested += work + (m === 1 ? 0 : due) + taxHolding + a.utilities;
    peak = Math.max(peak, invested);
    invested -= back;
    // The full draw is owed even though the fee comes out of the wire.
    balance += gross;
    months.push({ month: m, working, work, interest: due, prepaid: m === 1,
      holding: taxHolding + a.utilities, back, invested, balance });
  }

  const payoff = balance;
  const insuranceMonthly = a.insurance / 12;
  const taxAt = (value) => (value * a.taxRate) / 12000;
  const fixedAt = (value) =>
    a.refiLender + a.refiLegal +
    a.escrowMonths * (taxAt(value) + insuranceMonthly);
  const share = a.refiPoints / 100;
  // Interest on the purchase money and on renovation money already drawn.
  const purchaseInterest = initial * monthRate * months.length;
  const drawInterest = interest - purchaseInterest;

  // Smallest loan, appraisal and rent that return every dollar.
  let need = null;
  const per = (a.escrowMonths * a.taxRate) / 12000;
  const ltv = a.refiLtv / 100;
  const base = payoff + invested + fixedAt(0);
  // If the appraisal sits right at the target, escrow grows with it.
  const value0 = base / (ltv * (1 - share) - per);
  if (value0 > 0) {
    const appraisal = Math.max(value0, 0);
    const taxValue = Math.max(appraisal, a.value ?? 0);
    const needLoan = (payoff + invested + fixedAt(taxValue)) / (1 - share);
    need = {
      loan: needLoan,
      value: Math.max(appraisal, needLoan / ltv),
      rent: a.minDscr * (payment(needLoan, a.refiRate) + taxAt(taxValue) + insuranceMonthly),
    };
  }

  let refi = null;
  if (a.value != null && a.rent != null) {
    const tax = taxAt(a.value);
    const byValue = a.value * ltv;
    const byRent = Math.max(
      0, loanFor(a.rent / a.minDscr - tax - insuranceMonthly, a.refiRate));
    const newLoan = Math.min(byValue, byRent);
    const refiPoints = newLoan * share;
    const escrow = a.escrowMonths * (tax + insuranceMonthly);
    const back = newLoan - payoff - refiPoints - a.refiLender - a.refiLegal - escrow;
    const principalInterest = payment(newLoan, a.refiRate);
    const housing = principalInterest + tax + insuranceMonthly;
    const reserve = (a.rent * a.allowance) / 100;
    refi = {
      byValue, byRent, loan: newLoan,
      limit: byRent < byValue ? "rent" : "value",
      points: refiPoints, escrow, back, left: invested - back,
      principalInterest, tax, insurance: insuranceMonthly, housing,
      dscr: a.rent / housing, afterMortgage: a.rent - housing,
      reserve, cashFlow: a.rent - housing - reserve,
    };
  }
  // Until there is a value and rent, assume the new loan only replaces the old one.
  const refiPointsCost = refi ? refi.points : payoff * share;
  const refiCost = refiPointsCost + a.refiLender + a.refiLegal;
  return { a, purchaseInterest, drawInterest, refiPointsCost, refiCost, initial, holdback, loan, down, costs, fees, firstInterest, toBuy,
    atClosing, months, interest, invested, peak, payoff, need, refi,
    holdMonths: months.length };
}

export const money = (n) =>
  (Math.round(n) < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US");
export const show = (name, value) => {
  if (value == null) return "Blank";
  const unit = fields[name][1];
  if (unit === "$") return "$" + value.toLocaleString("en-US");
  return value + (unit === "%" ? "%" : unit === "x" ? "x" : " mo");
};
export function verdict(r) {
  if (!r.refi) return null;
  const { back, left } = r.refi;
  if (back < 0)
    return { good: false, title: "Refinance shortfall", amount: -back,
      text: "The new loan does not cover the payoff and refinance costs. This amount is due at closing." };
  if (left > 0.5)
    return { good: false, title: "Cash remaining in the deal", amount: left,
      text: `${money(r.invested)} invested. ${money(back)} returned at refinance.` };
  return { good: true, title: "Full cash recovery", amount: back,
    text: `${money(r.invested)} invested. ${money(back)} returned at refinance.` };
}

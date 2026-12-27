import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  mergeSources,
  parseHelpPlans,
  parsePricingPage,
  validatePlans,
} from "./mailcheap-pricing.mjs";

const pricingHtml = readFileSync(new URL("./fixtures/mailcheap-pricing.html", import.meta.url), "utf8");
const helpHtml = readFileSync(new URL("./fixtures/mailcheap-plans.html", import.meta.url), "utf8");

const samplePlans = [
  { name: "Starter", emails: 20000, subs: 10000, monthly: 19, yearly: 190 },
  { name: "Growth", emails: 75000, subs: 40000, monthly: 39, yearly: 390 },
  { name: "Pro", emails: 200000, subs: 100000, monthly: 79, yearly: 790 },
  { name: "Scale", emails: 500000, subs: 250000, monthly: 149, yearly: 1490 },
  { name: "Max", emails: 2000000, subs: 1000000, monthly: 349, yearly: 3490 },
  { name: "Ultra", emails: 5000000, subs: 2500000, monthly: 799, yearly: 7990 },
];

test("parses monthly, yearly, and caps from the pricing page table and JSON-LD", () => {
  const parsed = parsePricingPage(pricingHtml);
  assert.equal(parsed.plans.length, 6);
  assert.deepEqual(parsed.plans[0], samplePlans[0]);
  assert.equal(parsed.plans[5].yearly, 7990);
  assert.equal(parsed.yearlyMonthsPaid, 10);
});

test("parses the plans help table and ignores the signup-limit table", () => {
  const parsed = parseHelpPlans(helpHtml);
  assert.equal(parsed.plans.length, 6);
  assert.equal(parsed.plans[1].name, "Growth");
  assert.equal(parsed.plans[1].emails, 75000);
  assert.equal(parsed.yearlyMonthsPaid, 10);
});

test("rejects a pricing page whose JSON-LD monthly price disagrees with the table", () => {
  const broken = pricingHtml.replace('"price":19', '"price":29');
  assert.throws(() => parsePricingPage(broken), /disagrees/);
});

test("mergeSources rejects a help page that disagrees with the pricing page", () => {
  const pricing = parsePricingPage(pricingHtml);
  const help = parseHelpPlans(helpHtml.replace("$19", "$29"));
  assert.throws(() => mergeSources(pricing, help), /disagree/);
});

test("validator accepts the current official plan list", () => {
  const result = validatePlans(samplePlans, samplePlans, { yearlyMonthsPaid: 10 });
  assert.equal(result.ok, true);
});

test("validator rejects a missing plan, a non-numeric price, and a jump over 50 percent", () => {
  const missing = validatePlans(samplePlans.slice(1), samplePlans, { yearlyMonthsPaid: 10 });
  assert.equal(missing.ok, false);
  assert.match(missing.errors.join(" "), /Missing expected plan: Starter/);

  const nonNumeric = validatePlans(
    samplePlans.map((plan, index) => (index === 0 ? { ...plan, monthly: "nineteen" } : plan)),
    samplePlans,
    { yearlyMonthsPaid: 10 },
  );
  assert.equal(nonNumeric.ok, false);
  assert.match(nonNumeric.errors.join(" "), /not numeric/);

  const jumped = validatePlans(
    samplePlans.map((plan, index) => (index === 0 ? { ...plan, monthly: 40, yearly: 400 } : plan)),
    samplePlans,
    { yearlyMonthsPaid: 10 },
  );
  assert.equal(jumped.ok, false);
  assert.match(jumped.errors.join(" "), /more than 50%/);
});

test("validator rejects a yearly price that is not 10 times monthly", () => {
  const result = validatePlans(
    samplePlans.map((plan, index) => (index === 0 ? { ...plan, yearly: 180 } : plan)),
    samplePlans,
    { yearlyMonthsPaid: 10 },
  );
  assert.equal(result.ok, false);
  assert.match(result.errors.join(" "), /yearly price/);
});

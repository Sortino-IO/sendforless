#!/usr/bin/env node
/**
 * Refresh src/data/mailcheap-pricing.json from MailCheap's official pages.
 * Exit 0 on success. Exit 2 when fetch, parse, or validation fails.
 * Does not commit. The GitHub Action commits only after this script succeeds.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildDataFile,
  loadOfficialPricing,
  plansEqual,
  validatePlans,
} from "./mailcheap-pricing.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataPath = join(root, "src/data/mailcheap-pricing.json");
const pagePath = join(root, "src/pages/pricing/mailcheap.mdx");
const datedPages = [
  pagePath,
  join(root, "src/pages/reviews/mailcheap.mdx"),
  join(root, "src/pages/compare/mailcheap-vs-beehiiv.mdx"),
  join(root, "src/pages/compare/mailcheap-vs-mailchimp.mdx"),
];

function todayIso(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function formatLongDate(iso) {
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${Number(match[3])} ${months[Number(match[2]) - 1]} ${match[1]}`;
}

function money(n) {
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}

function count(n) {
  return n.toLocaleString("en-US");
}

function descriptionFor(plan) {
  const text = `MailCheap pricing for 2026: ${plan.name} is ${money(plan.monthly)} a month for ${count(plan.emails)} emails and ${count(plan.subs)} subscribers. See every plan, yearly rates, and who each plan fits.`;
  return text;
}

function ledeFor(plan) {
  return `MailCheap pricing starts at ${money(plan.monthly)} a month on ${plan.name}, for ${count(plan.emails)} emails and ${count(plan.subs)} subscribers. Yearly billing is ${money(plan.yearly)}. There is no free hosted plan and no free trial.`;
}

function patchFrontmatter(source, data) {
  const starter = data.plans[0];
  const description = descriptionFor(starter);
  const lede = ledeFor(starter);
  if (description.length < 140 || description.length > 160) {
    throw new Error(
      `Generated meta description is ${description.length} characters. Keep it between 140 and 160.`,
    );
  }
  let next = source.replace(/^description:\s*".*"$/m, `description: "${description}"`);
  next = next.replace(/^lede:\s*".*"$/m, `lede: "${lede}"`);
  next = next.replace(/^dateModified:\s*.*$/m, `dateModified: ${data.checkedIso}`);
  return next;
}

function fail(message, extra = "") {
  const report = extra ? `${message}\n${extra}` : message;
  console.error(report);
  process.exitCode = 2;
  return report;
}

async function main() {
  const write = !process.argv.includes("--dry-run");
  let previous;
  try {
    previous = JSON.parse(readFileSync(dataPath, "utf8"));
  } catch (error) {
    fail(`Could not read the current MailCheap data file: ${error.message}`);
    return;
  }

  let parsed;
  try {
    parsed = await loadOfficialPricing();
  } catch (error) {
    fail("MailCheap price fetch or parse failed. Last known values were left unchanged.", error.message);
    return;
  }

  const validation = validatePlans(parsed.plans, previous.plans ?? [], {
    yearlyMonthsPaid: parsed.yearlyMonthsPaid,
  });
  if (!validation.ok) {
    fail(
      "MailCheap price validation failed. Last known values were left unchanged.",
      validation.errors.join("\n"),
    );
    return;
  }

  const checkedIso = todayIso();
  const next = buildDataFile(parsed, checkedIso);
  const unchanged =
    plansEqual(previous.plans, next.plans) && previous.yearlyMonthsPaid === next.yearlyMonthsPaid;

  if (!write) {
    console.log(JSON.stringify({ unchanged, data: next }, null, 2));
    return;
  }

  writeFileSync(dataPath, `${JSON.stringify(next, null, 2)}\n`);

  try {
    const page = readFileSync(pagePath, "utf8");
    writeFileSync(pagePath, patchFrontmatter(page, next));
    for (const datedPage of datedPages.slice(1)) {
      const source = readFileSync(datedPage, "utf8");
      writeFileSync(datedPage, source.replace(/^dateModified:\s*.*$/m, `dateModified: ${next.checkedIso}`));
    }
  } catch (error) {
    fail(`Prices were parsed, but the pricing page metadata could not be updated: ${error.message}`);
    return;
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        unchanged,
        checkedIso,
        checkedLabel: formatLongDate(checkedIso),
        sourceUrl: next.sourceUrl,
        plans: next.plans,
      },
      null,
      2,
    ),
  );
}

await main();

/**
 * Fetch, parse, and validate MailCheap hosted plan prices.
 * Official sources: https://mailcheap.ai/pricing and https://mailcheap.ai/help/plans
 */

export const EXPECTED_PLANS = ["Starter", "Growth", "Pro", "Scale", "Max", "Ultra"];
export const PRICING_URL = "https://mailcheap.ai/pricing";
export const HELP_URL = "https://mailcheap.ai/help/plans";
export const MAX_CHANGE_RATIO = 0.5;

const USER_AGENT =
  "sendforless-price-check/1.0 (+https://sendforless.com/how-we-compare/)";

export function parseMoney(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[,$\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

export function parseCount(value) {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[,\s]/g, "");
  if (!/^\d+$/.test(cleaned)) return null;
  return Number(cleaned);
}

function decodeEntities(text) {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function cellText(html) {
  return decodeEntities(html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}

function extractJsonLd(html) {
  const blocks = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html))) {
    try {
      blocks.push(JSON.parse(match[1]));
    } catch {
      // Ignore malformed blocks. The table parser is the fallback.
    }
  }
  return blocks;
}

function offersFromJsonLd(html) {
  const offers = [];
  for (const block of extractJsonLd(html)) {
    const nodes = Array.isArray(block) ? block : [block];
    for (const node of nodes) {
      if (!node || node["@type"] !== "SoftwareApplication" || !Array.isArray(node.offers)) continue;
      for (const offer of node.offers) {
        const name = typeof offer?.name === "string" ? offer.name.trim() : "";
        const monthly = parseMoney(offer?.price ?? offer?.priceSpecification?.price);
        const description = typeof offer?.description === "string" ? offer.description : "";
        const emails = parseCount(description.match(/([\d,]+)\s+emails/i)?.[1] ?? "");
        const subs = parseCount(description.match(/up to\s+([\d,]+)\s+subscribers/i)?.[1] ?? "");
        if (!name || monthly === null) continue;
        offers.push({ name, monthly, emails, subs });
      }
    }
  }
  return offers;
}

function tablesIn(html) {
  return [...html.matchAll(/<table\b[\s\S]*?<\/table>/gi)].map((match) => match[0]);
}

function tableContaining(html, marker) {
  return tablesIn(html).find((table) => table.includes(marker)) ?? null;
}

function rowsFromTable(tableHtml) {
  const rows = [];
  const re = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let match;
  while ((match = re.exec(tableHtml))) {
    const cells = [...match[1].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((cell) =>
      cellText(cell[2]),
    );
    if (cells.length) rows.push(cells);
  }
  return rows;
}

function moneyAmounts(text) {
  return [...text.matchAll(/\$?\s*([\d,]+(?:\.\d+)?)/g)]
    .map((match) => parseMoney(match[1]))
    .filter((value) => value !== null);
}

export function parsePricingPage(html) {
  if (typeof html !== "string" || html.length < 100) {
    throw new Error("Pricing page HTML is empty or too short.");
  }

  const table = tableContaining(html, "MailCheap Cloud prices in USD");
  if (!table) throw new Error("Pricing page is missing the plan comparison table.");

  const plans = [];
  for (const cells of rowsFromTable(table)) {
    if (cells.length < 4) continue;
    const name = cells[0];
    if (!EXPECTED_PLANS.includes(name) && !/^[A-Z][A-Za-z]+$/.test(name)) continue;
    if (name === "Plan") continue;
    const subs = parseCount(cells[1]);
    const emails = parseCount(cells[2]);
    const monthlyCell = moneyAmounts(cells[3] ?? "");
    const yearlyCell = moneyAmounts(cells[4] ?? cells[3] ?? "");
    const monthly = monthlyCell[0] ?? null;
    const yearly = yearlyCell[yearlyCell.length - 1] ?? monthlyCell[1] ?? null;
    if (!name || subs === null || emails === null || monthly === null || yearly === null) {
      throw new Error(`Could not parse pricing row for ${name || "unknown plan"}.`);
    }
    plans.push({ name, emails, subs, monthly, yearly });
  }

  if (!plans.length) throw new Error("Pricing table did not contain any plan rows.");

  const offers = offersFromJsonLd(html);
  if (offers.length) {
    for (const plan of plans) {
      const offer = offers.find((item) => item.name === plan.name);
      if (!offer) {
        throw new Error(`JSON-LD offers are missing the ${plan.name} plan.`);
      }
      if (offer.monthly !== plan.monthly) {
        throw new Error(
          `${plan.name} monthly price disagrees between the table (${plan.monthly}) and JSON-LD (${offer.monthly}).`,
        );
      }
      if (offer.emails !== null && offer.emails !== plan.emails) {
        throw new Error(`${plan.name} email cap disagrees between the table and JSON-LD.`);
      }
      if (offer.subs !== null && offer.subs !== plan.subs) {
        throw new Error(`${plan.name} subscriber cap disagrees between the table and JSON-LD.`);
      }
    }
  }

  const yearlyMonthsPaid = /yearly plan costs\s+(\d+)\s+months/i.test(html)
    ? Number(html.match(/yearly plan costs\s+(\d+)\s+months/i)[1])
    : /get\s+(\d+)\s+months free/i.test(html)
      ? 12 - Number(html.match(/get\s+(\d+)\s+months free/i)[1])
      : 10;

  return { plans, yearlyMonthsPaid, offers };
}

export function parseHelpPlans(html) {
  if (typeof html !== "string" || html.length < 100) {
    throw new Error("Plans help HTML is empty or too short.");
  }
  const table = tableContaining(html, "Emails a month");
  if (!table) throw new Error("Plans help page is missing the plan table.");
  const plans = [];
  for (const cells of rowsFromTable(table)) {
    if (cells.length < 4) continue;
    const name = cells[0];
    if (name === "Plan") continue;
    if (!EXPECTED_PLANS.includes(name)) continue;
    const emails = parseCount(cells[1]);
    const subs = parseCount(cells[2]);
    const monthly = parseMoney(cells[3]);
    if (emails === null || subs === null || monthly === null) {
      throw new Error(`Could not parse help row for ${name}.`);
    }
    plans.push({ name, emails, subs, monthly });
  }
  if (plans.length !== EXPECTED_PLANS.length) {
    throw new Error("Plans help table is missing one or more expected plans.");
  }
  const yearlyMonthsPaid = /yearly plan costs\s+(\d+)\s+months/i.test(html)
    ? Number(html.match(/yearly plan costs\s+(\d+)\s+months/i)[1])
    : 10;
  return { plans, yearlyMonthsPaid };
}

function changeRatio(next, prev) {
  if (prev === 0) return next === 0 ? 0 : 1;
  return Math.abs(next - prev) / Math.abs(prev);
}

export function validatePlans(nextPlans, previousPlans = [], options = {}) {
  const errors = [];
  const yearlyMonthsPaid = options.yearlyMonthsPaid ?? 10;
  const maxChange = options.maxChangeRatio ?? MAX_CHANGE_RATIO;

  if (!Array.isArray(nextPlans)) {
    return { ok: false, errors: ["Parsed plans are not a list."] };
  }

  const names = nextPlans.map((plan) => plan.name);
  for (const expected of EXPECTED_PLANS) {
    if (!names.includes(expected)) errors.push(`Missing expected plan: ${expected}.`);
  }
  for (const name of names) {
    if (!EXPECTED_PLANS.includes(name)) errors.push(`Unexpected plan name: ${name}.`);
  }
  if (new Set(names).size !== names.length) errors.push("Plan names are not unique.");

  let lastEmails = 0;
  let lastSubs = 0;
  let lastMonthly = 0;

  for (const plan of nextPlans) {
    const label = plan?.name || "unknown plan";
    for (const field of ["emails", "subs", "monthly", "yearly"]) {
      if (typeof plan?.[field] !== "number" || !Number.isFinite(plan[field])) {
        errors.push(`${label} ${field} is not numeric.`);
      }
    }
    if (!Number.isInteger(plan.emails) || plan.emails < 1000 || plan.emails > 50_000_000) {
      errors.push(`${label} email cap is outside the sane range.`);
    }
    if (!Number.isInteger(plan.subs) || plan.subs < 100 || plan.subs > 25_000_000) {
      errors.push(`${label} subscriber cap is outside the sane range.`);
    }
    if (plan.monthly < 1 || plan.monthly > 5000) {
      errors.push(`${label} monthly price is outside the sane range.`);
    }
    if (plan.yearly < plan.monthly || plan.yearly > plan.monthly * 12) {
      errors.push(`${label} yearly price is outside the sane range.`);
    }
    if (yearlyMonthsPaid >= 8 && yearlyMonthsPaid <= 12) {
      const expectedYearly = plan.monthly * yearlyMonthsPaid;
      if (Math.abs(plan.yearly - expectedYearly) > 0.01) {
        errors.push(
          `${label} yearly price ${plan.yearly} does not match ${yearlyMonthsPaid} months of the monthly price.`,
        );
      }
    }
    if (plan.emails <= lastEmails) errors.push(`${label} email cap did not increase.`);
    if (plan.subs <= lastSubs) errors.push(`${label} subscriber cap did not increase.`);
    if (plan.monthly <= lastMonthly) errors.push(`${label} monthly price did not increase.`);
    lastEmails = plan.emails;
    lastSubs = plan.subs;
    lastMonthly = plan.monthly;
  }

  if (previousPlans.length) {
    for (const plan of nextPlans) {
      const prev = previousPlans.find((item) => item.name === plan.name);
      if (!prev) continue;
      for (const field of ["emails", "subs", "monthly", "yearly"]) {
        if (changeRatio(plan[field], prev[field]) > maxChange) {
          errors.push(
            `${plan.name} ${field} changed by more than ${Math.round(maxChange * 100)}% (${prev[field]} to ${plan[field]}).`,
          );
        }
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

export function mergeSources(pricing, help) {
  const errors = [];
  for (const plan of pricing.plans) {
    const other = help.plans.find((item) => item.name === plan.name);
    if (!other) {
      errors.push(`Help page is missing ${plan.name}.`);
      continue;
    }
    if (other.monthly !== plan.monthly) {
      errors.push(`${plan.name} monthly price disagrees between pricing and help pages.`);
    }
    if (other.emails !== plan.emails) {
      errors.push(`${plan.name} email cap disagrees between pricing and help pages.`);
    }
    if (other.subs !== plan.subs) {
      errors.push(`${plan.name} subscriber cap disagrees between pricing and help pages.`);
    }
  }
  if (errors.length) {
    const error = new Error(errors.join(" "));
    error.details = errors;
    throw error;
  }
  return {
    sourceUrl: PRICING_URL,
    helpUrl: HELP_URL,
    yearlyMonthsPaid: pricing.yearlyMonthsPaid || help.yearlyMonthsPaid || 10,
    plans: pricing.plans,
  };
}

export async function fetchHtml(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, {
    headers: {
      "user-agent": USER_AGENT,
      accept: "text/html,application/xhtml+xml",
    },
    redirect: "follow",
  });
  if (!response.ok) {
    throw new Error(`Fetch failed for ${url}: HTTP ${response.status}`);
  }
  return response.text();
}

export async function loadOfficialPricing(fetchImpl = fetch) {
  const [pricingHtml, helpHtml] = await Promise.all([
    fetchHtml(PRICING_URL, fetchImpl),
    fetchHtml(HELP_URL, fetchImpl),
  ]);
  const pricing = parsePricingPage(pricingHtml);
  const help = parseHelpPlans(helpHtml);
  return mergeSources(pricing, help);
}

export function buildDataFile(parsed, checkedIso) {
  return {
    sourceUrl: parsed.sourceUrl,
    helpUrl: parsed.helpUrl,
    checkedIso,
    yearlyMonthsPaid: parsed.yearlyMonthsPaid,
    plans: parsed.plans.map((plan) => ({
      name: plan.name,
      emails: plan.emails,
      subs: plan.subs,
      monthly: plan.monthly,
      yearly: plan.yearly,
    })),
  };
}

export function plansEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

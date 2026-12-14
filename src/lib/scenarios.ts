/**
 * Subscriber-tier quotes for comparison tables.
 * One issue a week. Monthly and annual-effective stay in separate cells.
 * A missing published dollar is "Check current pricing".
 */
import {
  BEEHIIV_LITE,
  FLODESK_EMAIL_ANNUAL_MO,
  FLODESK_EMAIL_MONTHLY,
  GHOST_PUBLISHER,
  KIT_CREATOR_KNOWN,
  MAILCHIMP_ESSENTIALS,
  MAILCHIMP_STANDARD,
  emailsPerMonth,
  mailcheapPlan,
  mailerlitePlan,
  money,
  pickBand,
} from "./pricing";

export const SCENARIO_SUBS = [1000, 2500, 5000, 10000, 25000] as const;

export type ScenarioCell = { monthly: string; annual: string };

function tenMonths(monthly: number): number {
  return Math.round(((monthly * 10) / 12) * 100) / 100;
}

export function scenarioCell(platform: string, subs: number): ScenarioCell {
  const emails = emailsPerMonth(subs, 1);
  if (platform === "MailerLite") {
    const plan = mailerlitePlan(subs, emails);
    if (!plan) return { monthly: "Check current pricing", annual: "Check current pricing" };
    if (plan.monthly === 0) return { monthly: "$0 Free", annual: "$0 Free" };
    const annual = Math.round(plan.monthly * 0.9 * 100) / 100;
    return { monthly: `${money(plan.monthly)} ${plan.plan}`, annual: `${money(annual)} ${plan.plan}` };
  }
  if (platform === "Mailchimp") {
    if (subs <= 250) return { monthly: "$0 Free", annual: "$0 Free" };
    const essentials = pickBand(MAILCHIMP_ESSENTIALS, subs);
    const standard = pickBand(MAILCHIMP_STANDARD, subs);
    if (!essentials && !standard) return { monthly: "Check current pricing", annual: "Check current pricing" };
    const parts = [];
    if (essentials) parts.push(`${money(essentials.monthly)} Essentials`);
    if (standard) parts.push(`${money(standard.monthly)} Standard`);
    return { monthly: parts.join(". "), annual: "Check current pricing" };
  }
  if (platform === "beehiiv") {
    const lite = pickBand(BEEHIIV_LITE, subs);
    if (!lite) return { monthly: "Check current pricing", annual: "Check current pricing" };
    if (subs <= 2500) {
      return {
        monthly: `$0 Free. Lite ${money(lite.monthly)}`,
        annual: `$0 Free. Lite ${money(lite.yearlyMo ?? 0)}`,
      };
    }
    return { monthly: `${money(lite.monthly)} Lite`, annual: `${money(lite.yearlyMo ?? 0)} Lite` };
  }
  if (platform === "Ghost(Pro)") {
    if (subs <= 1000) return { monthly: "$18 Starter. Publisher $35", annual: "$15 Starter. Publisher $29" };
    const publisher = pickBand(GHOST_PUBLISHER, subs);
    if (!publisher) return { monthly: "Check current pricing", annual: "Check current pricing" };
    return {
      monthly: `${money(publisher.monthly)} Publisher`,
      annual: `${money(publisher.yearlyMo ?? 0)} Publisher`,
    };
  }
  if (platform === "Kit") {
    const creator = KIT_CREATOR_KNOWN.find((band) => subs <= band.max);
    if (subs <= 10000) {
      if (!creator) {
        return {
          monthly: "$0 Free for broadcasts. Creator: Check current pricing",
          annual: "$0 Free. Creator annual: Check current pricing",
        };
      }
      if (creator.max !== subs) {
        const ceiling = creator.max.toLocaleString("en-US");
        return {
          monthly: `$0 Free. Creator ${money(creator.monthly)} at ${ceiling}`,
          annual: `$0 Free. Creator ${money(tenMonths(creator.monthly))} at ${ceiling}`,
        };
      }
      return {
        monthly: `$0 Free. Creator ${money(creator.monthly)}`,
        annual: `$0 Free. Creator ${money(tenMonths(creator.monthly))}`,
      };
    }
    if (!creator) return { monthly: "Check current pricing", annual: "Check current pricing" };
    if (creator.max !== subs) {
      const ceiling = creator.max.toLocaleString("en-US");
      return {
        monthly: `Creator ${money(creator.monthly)} at ${ceiling}`,
        annual: `Creator ${money(tenMonths(creator.monthly))} at ${ceiling}`,
      };
    }
    return {
      monthly: `${money(creator.monthly)} Creator`,
      annual: `${money(tenMonths(creator.monthly))} Creator`,
    };
  }
  if (platform === "Flodesk") {
    return {
      monthly: `${money(FLODESK_EMAIL_MONTHLY)} Email`,
      annual: `${money(FLODESK_EMAIL_ANNUAL_MO)} Email`,
    };
  }
  if (platform === "Substack") return { monthly: "$0 platform fee", annual: "$0 platform fee" };
  if (platform === "Constant Contact") {
    return { monthly: "Check current pricing", annual: "Check current pricing" };
  }
  if (platform === "MailCheap") {
    const plan = mailcheapPlan(subs, emails);
    if (!plan) return { monthly: "Custom", annual: "Custom" };
    return { monthly: `${money(plan.monthly)} ${plan.name}`, annual: `${money(tenMonths(plan.monthly))} ${plan.name}` };
  }
  return { monthly: "Check current pricing", annual: "Check current pricing" };
}

export const FEE_MRR = [1000, 5000, 10000] as const;

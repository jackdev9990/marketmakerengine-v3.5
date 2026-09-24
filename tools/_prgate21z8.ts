import { isMarketRelease } from '../src/news/sources.ts';

/* The owner's friend's feed, verbatim from the screenshots. KEEP = real market releases the
   gate must pass; DROP = the noise the owner is fried by. */
const DROP = [
  'Outreach Named a Leader in B2G Revenue Orchestration Evaluation',
  'AM Best Affirms Credit Ratings of ECGC Limited',
  'RAINN Names Simintha Esson Chief Development Officer',
  'Avalara Brings Agentic AI Speed to Enterprise Integration with Versori by Avalara',
  'FoxPointe Solutions Launches AI Solutions to Help Organizations Adopt AI Securely and Strategically',
  'Reliability Incorporated Launches Reliability Workplace Solutions',
  'Axonius Named a Strong Performer in Proactive Security Platforms by Independent Research Firm',
  'C&D Technologies to Showcase Next-Generation Telecom Battery Solutions at SCTE TechExpo26',
  'STL strengthens its Neuralis portfolio with Pre-Terminated Fiber Bundle Assemblies to power hyperscale data centers',
  'Comviva Appoints Jeet Singh to Drive Global Growth, Transformation and Strategic Partnerships',
  "GLP MAKES CLEAN SWEEP OF THE HACKETT GROUP'S FALL 2026 SOLUTIONMAP, ONLY PROVIDER NAMED \"TOP TECH\" IN EVERY CATEGORY",
  'RINGANA Announces U.S. Expansion, Bringing 30 Years of Austrian Skincare and Life Science Innovation to the American Market',
  "Blake's Hard Cider Introduces American Haze, a Crisp, Dry Addition to its New American Series",
  'Sure and Recoop expand multi-peril disaster insurance nationwide, modernizing enrollment for employer-sponsored benefits',
  '41Caijing Serves as Designated Overseas Media Partner for SHOPLINE Shenzhen Event Supporting Chinese Brands Global Visibility',
  'Optimum and A+E Global Media Announce Expanded Multi-Year Agreement Bringing Customers More Entertainment',
  'CRFFC Announces West Coast Finance Forum in Newport Beach',
  'Ensemble and Penelope Health Announce Strategic Partnership',
  'In HelloNation, Early Childhood Education Expert Michele McElroy Explains the Difference Between Preschool and Pre-K',
  'Harbourfront Centre brings the celebrated masterpiece Sleuth to Toronto this fall',
  'TAPTIN Launches PartnerPX, Giving Suppliers and Clients One Shared View of Global Workforce Program Performance',
  'Metrc Extends Track-and-Trace Partnership with State of Colorado Department of Revenue (DOR) and Marijuana Enforcement Division (MED)',
  'Wolters Kluwer Survey: Patients Concerns About Medical AI Reveal Deep Trust Gaps Across Age, Gender, and Geography',
  'The Central America Bottling Corporation Announces Results of Cash Tender Offer for 5.250% Senior Guaranteed Sustainability-Linked Notes',
  'VegaShares Expands Product Suite with Autocallable Conservative Income ETF (VAIC)',
  'Fed hike strengthens the case for the front end of the US yield curve, says Payden & Rygel',
];
const KEEP = [
  'Perini Management Services, Inc. Awarded $43 Million U.S. Coast Guard Astoria Fast Response Cutter Homeport Phase 2 Project',
  'Mobix Labs Sees Over 100% Q4 Revenue Growth, Substantially Higher Gross Margin',
  'Lyft (LYFT) Shareholder Alert: Investigation of Potential Fiduciary Duty Breaches - Kehoe Law Firm, P.C.',
  'Similarweb Names Michael Akkerman as New Chief Executive Officer',
  'Baidu Inc. -- Moody\'s Ratings affirms Baidu\'s A3 ratings; revises outlook to negative',
  'Stewards Completes $90 Million Acquisition of Envy Pompano Beach, Expanding South Florida Real Estate Assets Portfolio',
];

let bad = 0;
for (const t of DROP) {
  if (isMarketRelease(t)) { console.log('FAIL kept noise: ' + t.slice(0, 70)); bad++; }
}
for (const t of KEEP) {
  if (!isMarketRelease(t)) { console.log('FAIL dropped real: ' + t.slice(0, 70)); bad++; }
}
console.log(bad === 0 ? `ALL GREEN (${DROP.length} dropped, ${KEEP.length} kept)` : `${bad} MISTAKES`);
process.exit(bad === 0 ? 0 : 1);

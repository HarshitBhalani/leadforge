/** Meta Ads mode sanity checks (no DB). Run: npx tsx scripts/dev/meta-check.ts */
import assert from "node:assert/strict";
import { metaScore, metaEmail, observations, priorityOf, type MetaFacts, type MetaSender } from "../../src/lib/meta";

const base = (o: Partial<MetaFacts> = {}): MetaFacts => ({
  name: "Luna Jewels", category: "Jewellery", countryCode: "GB", isChain: false, reachable: true, https: true,
  hasViewport: true, performance: 70, shop: "Shopify", products: 24, trust: {}, pixels: [], analytics: [], socials: {},
  email: "hi@luna.com", emailMxOk: true, phone: "+44 1", founder: null, status: null, adCount: null, ...o,
});
const maxed = base({
  trust: { reviews: true, returns: true, shipping: true, about: true, contactUrl: "/contact", offer: true, checkout: true },
  pixels: ["google_ads"], analytics: ["ga4"], founder: "Jane Doe",
  socials: { instagram: "ig", facebook: "fb", tiktok: "tt", pinterest: "p", youtube: "y" },
});
const sender: MetaSender = { name: "Sam", title: "", website: "", portfolio: "", proof: [] };
let n = 0;
const check = (name: string, fn: () => void) => { fn(); n++; console.log(`ok  ${name}`); };

check("weights: parts capped, total <= 100", () => {
  const maxes = { quality: 20, website: 20, opportunity: 25, growth: 20, contact: 15 };
  for (const status of ["active", "none", null] as const) for (const adCount of [null, 1, 9]) {
    const s = metaScore({ ...maxed, status, adCount });
    for (const p of s.parts) { assert.equal(p.max, maxes[p.key]); assert.ok(p.points >= 0 && p.points <= p.max, `${p.key} ${p.points}`); }
    assert.equal(s.total, s.parts.reduce((t, p) => t + p.points, 0));
    assert.ok(s.total <= 100 && s.fit);
  }
  assert.equal(Object.values(maxes).reduce((a, b) => a + b), 100);
});

check("not fit: unreachable, chain, agency", () => {
  for (const [f, re] of [[base({ reachable: false }), /open/], [base({ isChain: true }), /Chain/],
    [base({ name: "Bright Digital Marketing" }), /agency/], [base({ category: "Advertising agency" }), /agency/]] as const) {
    const s = metaScore(f);
    assert.equal(s.fit, false); assert.equal(s.total, 0); assert.match(s.reason ?? "", re);
  }
});

check("priority thresholds 80/60", () => {
  assert.equal(priorityOf(80), "high"); assert.equal(priorityOf(79), "medium");
  assert.equal(priorityOf(60), "medium"); assert.equal(priorityOf(59), "low"); assert.equal(priorityOf(0), "low");
});

check("A email mentions missing pixel only when absent", () => {
  const e = metaEmail(base({ status: "active", adCount: 5 }), sender, "Jane")!;
  assert.match(e.body, /didn't see the Meta Pixel/); assert.match(e.body, /^Hi Jane,/);
  const e2 = metaEmail(base({ status: "active", adCount: 5, pixels: ["meta"] }), sender, null)!;
  assert.doesNotMatch(e2.body, /Pixel/); assert.match(e2.body, /^Hi Luna Jewels team,/);
});

check("B email: 'couldn't find any currently active ads', never 'never advertised'", () => {
  const e = metaEmail(base({ status: "none" }), sender, null)!;
  assert.match(e.body, /couldn't find any currently active ads/);
  assert.doesNotMatch(e.body, /never (advertised|run|ran)/i);
});

check("C returns null", () => assert.equal(metaEmail(base({ status: null }), sender, "Jane"), null));

check("proof only when given", () => {
  for (const status of ["active", "none"] as const) {
    assert.doesNotMatch(metaEmail(base({ status }), sender, null)!.body, /A bit about me/);
    const b = metaEmail(base({ status }), { ...sender, proof: ["Scaled X to 4x ROAS"] }, null)!.body;
    assert.match(b, /A bit about me: Scaled X to 4x ROAS\./);
  }
});

check("observations never claim absent facts", () => {
  const bare = base({ shop: null, products: null, performance: null, analytics: [], pixels: [], hasViewport: null });
  const w = observations(bare).website.join(" ");
  assert.doesNotMatch(w, /Online store|Analytics|page speed|Promotes an offer|Meta Pixel fires|mobile/i);
  const o = observations(base({ status: "active", pixels: ["meta"], performance: 90, trust: { reviews: true } })).opportunities.join(" ");
  assert.doesNotMatch(o, /Install Meta Pixel|Faster mobile|Add reviews/);
  const full = observations({ ...maxed, pixels: ["meta"], performance: 30 }).website.join(" ");
  assert.doesNotMatch(full, /No Meta Pixel|No customer reviews|No returns/);
  assert.match(full, /Meta Pixel fires/);
});

console.log(`\n${n} checks passed`);

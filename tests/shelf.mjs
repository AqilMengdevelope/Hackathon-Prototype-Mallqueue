// Run: node --experimental-strip-types tests/shelf.mjs
// Pure tests: no live booking mutations and no external catalog dependency.
import assert from "node:assert/strict";
import { sampleCategories, sampleVendors, itemStatus, vendorStatus, statusWord, clockLabel, filterVendors, visibleItems } from "../lib/shelf.ts";

const products = sampleVendors.flatMap((r) => r.items);
assert.equal(sampleCategories.length, 8);
assert.equal(sampleVendors.length, 40);
assert.equal(products.length, 120);
assert.ok(sampleVendors.every((r) => r.sample));
assert.equal(new Set(sampleVendors.map((r) => r.booth)).size, 40);
assert.equal(products.filter((i) => i.status === "low").length, 1);
assert.ok(products.every((i) => i.left >= 0 && i.left <= i.total));
console.log("PASS sample catalog: 8 categories, 40 vendors, 120 products, explicit sample provenance");

assert.equal(itemStatus(0, 100), "out");
assert.equal(itemStatus(15, 100), "low");
assert.equal(itemStatus(16, 100), "ok");
assert.equal(vendorStatus([{status:"ok"},{status:"out"}]), "partial");
assert.equal(vendorStatus([{status:"out"}]), "out");
assert.equal(statusWord("partial"), "Some sold out");
console.log("PASS stock statuses: in stock, running low, sold out, partially sold out");

const filter = (cat = "", vendor = "", q = "") => filterVendors(sampleVendors, sampleCategories, cat, vendor, q);
assert.equal(filter("0").length, 4);
assert.equal(filter("7").length, 8);
assert.equal(filter("", "FA1").length, 1);
assert.equal(filter("0", "FA1").length, 0);
assert.equal(filter("", "", "  ICED LATTE  ")[0].booth, "BV1");
assert.equal(filter("", "", "FA1")[0].booth, "FA1");
assert.equal(filter("", "", "Beauty & Skincare").length, 6);
assert.equal(filter("", "", "does-not-exist").length, 0);
console.log("PASS filters: category, vendor, case-insensitive product/stall search, empty results");

const tote = sampleVendors.find((r) => r.booth === "FA1");
assert.equal(visibleItems(tote, "", "large").length, 3);
assert.equal(visibleItems(tote, "FA1", "large").length, 1);
assert.equal(visibleItems(tote, "FA1", "Tote & Thread").length, 3);
const beauty = filter("2");
assert.equal(beauty.at(-1).booth, "BS3");
assert.equal(clockLabel(600), "10:00 AM");
assert.equal(clockLabel(915), "3:15 PM");
console.log("PASS reference search semantics, low-stock ordering and simulation time formatting");
console.log("All shelf unit tests passed.");

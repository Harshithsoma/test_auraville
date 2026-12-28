import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JsonLd } from "../components/seo/json-ld";
import { ProductJsonLd } from "../components/product/product-json-ld";
import { buildFaqPageJsonLd } from "../lib/seo";
import { serializeJsonLd } from "../lib/serialize-json-ld";
import { parseShopFilters, SHOP_PAGE_SIZE, shopUrl } from "../lib/shop-filters";
import type { Product } from "../types/product";

const sampleText = ["Unicode café 中文", "quotes \" & <", "multiline\nvalue", String.fromCharCode(0x2028, 0x2029), "</SCRIPT>"].join(" ");

function parseScript(markup: string) {
  const scripts = Array.from(markup.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi));
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0]?.[0], markup);
  assert.doesNotMatch(scripts[0]![1]!, /[<>&\u2028\u2029]/u);
  return JSON.parse(scripts[0]![1]!);
}

test("inert JSON-LD text is HTML-safe and lossless", () => {
  const data = { [sampleText]: [sampleText, false, 0, null] };
  assert.deepEqual(JSON.parse(serializeJsonLd(data)), data);
  assert.deepEqual(parseScript(renderToStaticMarkup(createElement(JsonLd, { id: "test-json-ld", data }))), data);
});

test("product retains authentic schema fields and all availability states", () => {
  const product: Product = {
    id: "fixture", slug: "fixture", name: sampleText, description: sampleText, longDescription: sampleText,
    tagline: "Fixture", currency: "INR", image: "/fixture.png", gallery: [], category: "Fixture",
    price: 100, availability: "available", rating: 4.25, reviewCount: 4, popularity: 0,
    isFeatured: false, isBestSeller: false, isNew: true, ingredients: [], benefits: [],
    variants: [
      { id: "active", label: "Pack of 1", unit: "pack", price: 100, stock: 5, isActive: true },
      { id: "empty", label: "Pack of 2", unit: "pack", price: 200, stock: 0, isActive: true },
      { id: "soon", label: "Pack of 3", unit: "pack", price: 260, stock: 0, isActive: false }
    ]
  };
  const productData = parseScript(renderToStaticMarkup(createElement(ProductJsonLd, { product })));
  assert.equal(productData["@type"], "Product");
  assert.equal(productData.name, sampleText);
  assert.equal(productData.description, sampleText);
  assert.match(productData.url, /\/product\/fixture$/);
  assert.deepEqual(productData.aggregateRating, { "@type": "AggregateRating", ratingValue: 4.25, reviewCount: 4 });
  assert.deepEqual(productData.offers.map((offer: { price: number; availability: string }) => [offer.price, offer.availability]),
    [[100, "https://schema.org/InStock"], [200, "https://schema.org/OutOfStock"], [260, "https://schema.org/PreOrder"]]);
});

test("homepage FAQ renders without changing questions or answers", () => {
  const faq = buildFaqPageJsonLd([{ q: sampleText, a: sampleText }]);
  assert.deepEqual(parseScript(renderToStaticMarkup(createElement(JsonLd, { id: "faq", data: faq }))), faq);
});

test("Shop bounds and paging stay URL-backed and reject malformed inputs", () => {
  const parsed = parseShopFilters({ minPrice: "0", maxPrice: "100", sort: "price-asc", category: "Tea & snacks" });
  assert.equal(parsed.error, undefined);
  const url = new URL(shopUrl(parsed.filters), "https://example.invalid");
  assert.equal(url.searchParams.get("minPrice"), "0");
  assert.equal(url.searchParams.get("maxPrice"), "100");
  assert.equal(url.searchParams.get("category"), "Tea & snacks");
  assert.equal(shopUrl({ sort: "newest" }), "/products");
  assert.ok(parseShopFilters({ minPrice: "200", maxPrice: "100" }).error);
  assert.ok(parseShopFilters({ maxPrice: ["100", "200"] }).error);
  for (const value of ["", "-1", "1.5", "1e2", "2147483648"]) assert.ok(parseShopFilters({ maxPrice: value }).error);
  assert.equal(SHOP_PAGE_SIZE, 12);
});

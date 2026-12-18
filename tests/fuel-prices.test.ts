import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  FUEL_PRICES_BASE_URL,
  fetchFuelPrices,
  fuelPricesUrl,
  parseFuelPriceResponse,
  parseSpanishDecimal,
  stationsNearRoute,
  summarizePrices,
} from "../lib/context/fuel-prices.ts";

const fixtureUrl = new URL("./fixtures/fuel-prices.synthetic.json", import.meta.url);
const load = async () => JSON.parse(await readFile(fixtureUrl, "utf8")) as unknown;

test("parses Spanish decimals and never turns blanks into zero", () => {
  assert.equal(parseSpanishDecimal("1,559"), 1.559);
  assert.equal(parseSpanishDecimal("-4,010000"), -4.01);
  assert.equal(parseSpanishDecimal(""), undefined);
  assert.equal(parseSpanishDecimal("1.599"), undefined);
  assert.equal(parseSpanishDecimal(undefined), undefined);
});

test("parses the source snapshot with provenance and audit of rejected prices", async () => {
  const snapshot = parseFuelPriceResponse(await load());
  assert.equal(snapshot.provenance, "external");
  assert.equal(snapshot.sourceLocalIso, "2026-12-18T08:00:12");
  assert.equal(snapshot.stations.length, 4);
  const a = snapshot.stations.find((station) => station.id === "90001");
  assert.equal(a?.pricesEurPerL.gasoline95E5, 1.559);
  assert.equal(a?.pricesEurPerL.gasoline98E5, undefined);
  assert.equal(a?.latitude, 40.5);
  const d = snapshot.stations.find((station) => station.id === "90004");
  assert.equal(d?.latitude, undefined);
  assert.equal(d?.pricesEurPerL.gasoline95E5, undefined);
  assert.deepEqual(
    snapshot.rejectedPrices.map((rejected) => `${rejected.stationId}:${rejected.product}`).sort(),
    ["90003:dieselA", "90004:gasoline95E5"],
  );
});

test("summarizes only valid prices", async () => {
  const snapshot = parseFuelPriceResponse(await load());
  const gasoline = summarizePrices(snapshot.stations, "gasoline95E5");
  assert.equal(gasoline.stationCount, 3);
  assert.equal(gasoline.minEurPerL, 1.489);
  assert.equal(gasoline.medianEurPerL, 1.559);
  assert.equal(gasoline.maxEurPerL, 1.619);
  assert.equal(summarizePrices(snapshot.stations, "cng").stationCount, 0);
});

test("filters stations along a route corridor and skips stations without coordinates", async () => {
  const snapshot = parseFuelPriceResponse(await load());
  const route = [
    { latitude: 40.49, longitude: -3.99 },
    { latitude: 40.52, longitude: -4.02 },
  ];
  const near = stationsNearRoute(snapshot.stations, route, 3);
  assert.deepEqual(near.map((station) => station.id).sort(), ["90001", "90002"]);
});

test("builds endpoints and rejects malformed province ids", () => {
  assert.equal(fuelPricesUrl(), FUEL_PRICES_BASE_URL);
  assert.equal(fuelPricesUrl({ provinceId: "05" }), `${FUEL_PRICES_BASE_URL}FiltroProvincia/05`);
  assert.throws(() => fuelPricesUrl({ provinceId: "5" }));
});

test("fetches through an injected fetch and surfaces HTTP errors", async () => {
  const body = await load();
  const ok = (async () => new Response(JSON.stringify(body), { status: 200 })) as typeof fetch;
  assert.equal((await fetchFuelPrices(ok)).stations.length, 4);
  const failing = (async () => new Response("", { status: 503 })) as typeof fetch;
  await assert.rejects(fetchFuelPrices(failing), /503/);
});

test("rejects payloads without the station list", () => {
  assert.throws(() => parseFuelPriceResponse({ Fecha: "x" }));
});

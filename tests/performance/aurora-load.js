import http from "k6/http";
import { check, group, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";

/**
 * Aurora FX 3.0 — Consolidated Performance & Load Testing Suite (k6)
 *
 * Targets ONLY the local Aurora FX backend (never external providers).
 * Supports SCENARIO env var:
 *   - "smoke"      : Low-intensity functional & latency verification (2 VUs, 15s)
 *   - "ratelimit"  : Verifies default PublicApi rate limiter (60 req/60s) returns HTTP 429 cleanly
 *   - "full"       : Progressive ramp + sustained + controlled stress + spike + recovery
 *   - "cold_warm"  : Compares initial cold-path vs warmed-cache latencies
 *
 * Example (Docker):
 *   docker run --rm --network aurora-fx_aurora_internal -v ${PWD}/tests/performance:/scripts \
 *     -e BASE_URL=http://api:8080 -e SCENARIO=full grafana/k6:0.54.0 run /scripts/aurora-load.js
 */

const BASE_URL = (__ENV.BASE_URL || "http://api:8080").replace(/\/$/, "");
const BASE_URLS = (__ENV.BASE_URLS || BASE_URL)
  .split(",")
  .map((u) => u.trim().replace(/\/$/, ""))
  .filter(Boolean);
const SCENARIO = (__ENV.SCENARIO || "full").toLowerCase();
const EXPECT_RATE_LIMIT = SCENARIO === "ratelimit";

let rrIndex = 0;
function nextBaseUrl() {
  const idx = (__VU + rrIndex++) % BASE_URLS.length;
  return BASE_URLS[idx];
}

// Custom per-domain metrics
const latencyFx = new Trend("aurora_latency_fx", true);
const latencyCalculators = new Trend("aurora_latency_calculators", true);
const latencyHistory = new Trend("aurora_latency_history", true);
const latencyCatalog = new Trend("aurora_latency_catalog", true);
const latencyProviders = new Trend("aurora_latency_providers", true);
const latencyObservatory = new Trend("aurora_latency_observatory", true);
const latencySearch = new Trend("aurora_latency_search", true);

const expected429Count = new Counter("aurora_http_429_expected");
const unexpected429Count = new Counter("aurora_http_429_unexpected");
const server5xxCount = new Counter("aurora_http_5xx");
const successfulReqs = new Counter("aurora_successful_reqs");
const unexpectedErrorRate = new Rate("aurora_unexpected_error_rate");

const JSON_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json",
};

function buildScenarios() {
  if (SCENARIO === "observatory" || SCENARIO === "observatory_cold") {
    return { observatory: SCENARIO === "observatory_cold"
      ? { executor: "shared-iterations", vus: 1, iterations: 16, maxDuration: "60s", exec: "observatoryWorkload" }
      : { executor: "ramping-vus", startVUs: 1, stages: [{ duration: "10s", target: 10 }, { duration: "15s", target: 25 }, { duration: "10s", target: 50 }, { duration: "5s", target: 75 }, { duration: "10s", target: 1 }], exec: "observatoryWorkload" } };
  }
  if (SCENARIO === "smoke") {
    return {
      smoke: {
        executor: "constant-vus",
        vus: 2,
        duration: "15s",
        exec: "mixedWorkload",
      },
    };
  }

  if (SCENARIO === "ratelimit") {
    return {
      rate_limit_verification: {
        executor: "shared-iterations",
        vus: 5,
        iterations: 80,
        maxDuration: "30s",
        exec: "rateLimitProbe",
      },
    };
  }

  if (SCENARIO === "cold_warm") {
    return {
      cold_warm_probe: {
        executor: "per-vu-iterations",
        vus: 1,
        iterations: 5,
        maxDuration: "60s",
        exec: "mixedWorkload",
      },
    };
  }

  // "full": progressive ramp -> sustained -> controlled stress -> spike -> recovery
  return {
    smoke_warmup: {
      executor: "constant-vus",
      vus: 2,
      duration: "10s",
      startTime: "0s",
      exec: "mixedWorkload",
    },
    progressive_and_sustained: {
      executor: "ramping-vus",
      startVUs: 5,
      stages: [
        { duration: "15s", target: 15 },
        { duration: "20s", target: 25 },
        { duration: "30s", target: 25 }, // sustained load
      ],
      startTime: "10s",
      exec: "mixedWorkload",
    },
    controlled_stress_spike_recovery: {
      executor: "ramping-vus",
      startVUs: 25,
      stages: [
        { duration: "15s", target: 50 }, // controlled stress
        { duration: "10s", target: 75 }, // spike
        { duration: "15s", target: 10 }, // recovery
      ],
      startTime: "75s",
      exec: "mixedWorkload",
    },
  };
}

export const options = {
  scenarios: buildScenarios(),
  thresholds: EXPECT_RATE_LIMIT
    ? {
        aurora_http_5xx: ["count==0"],
        aurora_http_429_expected: ["count>0"],
        aurora_http_429_unexpected: ["count==0"],
      }
    : SCENARIO.startsWith("observatory") ? { aurora_latency_observatory: ["p(95)<500"], aurora_unexpected_error_rate: ["rate==0"], aurora_http_429_unexpected: ["count==0"], aurora_http_5xx: ["count==0"] } : {
        aurora_unexpected_error_rate: ["rate<0.01"],
        aurora_http_5xx: ["count==0"],
        aurora_http_429_unexpected: ["count==0"],
        aurora_latency_calculators: ["p(95)<200"],
        aurora_latency_fx: ["p(95)<300"],
        aurora_latency_catalog: ["p(95)<300"],
        aurora_latency_history: ["p(95)<1000"],
      },
  summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"],
};

function recordResponse(res, trendMetric, semanticCheckFn, tag) {
  if (res.status === 429) {
    if (EXPECT_RATE_LIMIT) {
      expected429Count.add(1);
    } else {
      unexpected429Count.add(1);
      unexpectedErrorRate.add(true);
      check(res, {
        [`${tag}: HTTP 200 & valid financial payload`]: () => false,
      });
    }
    return false;
  }

  if (res.status >= 500 || res.status === 0) {
    server5xxCount.add(1);
    unexpectedErrorRate.add(true);
    check(res, {
      [`${tag}: HTTP 200 & valid financial payload`]: () => false,
    });
    return false;
  }

  const okStatus = res.status === 200;
  let body = null;
  if (okStatus) {
    try {
      body = res.json();
    } catch {
      body = null;
    }
  }

  const okSemantic = okStatus && body !== null && semanticCheckFn(body);
  check(res, {
    [`${tag}: HTTP 200 & valid financial payload`]: () => okSemantic,
  });

  if (okSemantic) {
    successfulReqs.add(1);
  }
  if (trendMetric && okStatus) {
    trendMetric.add(res.timings.duration);
  }
  unexpectedErrorRate.add(!okSemantic);
  return okSemantic;
}

// Warm up local Redis cache from already-persisted PostgreSQL data BEFORE load starts
// so ZERO external provider calls are triggered during high-concurrency stages.
export function setup() {
  if (SCENARIO === "ratelimit" || SCENARIO === "cold_warm" || SCENARIO.startsWith("observatory")) {
    return { warmed: false };
  }

  const warmGets = [
    "/health/ready",
    "/api/v1/currencies",
    "/api/v1/rates/latest?base=USD&symbols=BRL,EUR,GBP,JPY",
    "/api/v1/rates/history?base=USD&quote=BRL&from=2026-11-01&to=2026-12-02&page=1&pageSize=30",
    "/api/v1/economics/indicators",
    "/api/v1/economics/history?code=BR_IPCA_MONTHLY&from=2024-01-01&to=2025-12-31&page=1&pageSize=60",
    "/api/v1/commodities",
    "/api/v1/commodities/history?code=EIA_BRENT_SPOT&from=2026-06-01&to=2026-12-02&page=1&pageSize=60",
    "/api/v1/calendar/events?from=2026-11-01&to=2027-03-31&page=1&pageSize=50",
    "/api/v1/markets/crypto",
    "/api/v1/markets/crypto/BTC?from=2026-11-01&to=2026-12-02",
    "/api/v1/providers",
  ];

  for (const baseUrl of BASE_URLS) {
    for (const path of warmGets) {
      http.get(`${baseUrl}${path}`, { headers: JSON_HEADERS, tags: { name: "setup_warmup" } });
    }
  }
  return { warmed: true, instances: BASE_URLS.length };
}

export function rateLimitProbe() {
  const baseUrl = nextBaseUrl();
  const res = http.get(`${baseUrl}/api/v1/currencies`, {
    headers: JSON_HEADERS,
    tags: { name: "ratelimit_currencies" },
  });
  recordResponse(
    res,
    latencyCatalog,
    (b) => Array.isArray(b.items) && b.items.length >= 10,
    "ratelimit_currencies"
  );
}

export function mixedWorkload() {
  const baseUrl = nextBaseUrl();
  group("1_fx_and_conversion", () => {
    const rLatest = http.get(`${baseUrl}/api/v1/rates/latest?base=USD&symbols=BRL,EUR,GBP,JPY`, {
      headers: JSON_HEADERS,
      tags: { name: "GET /rates/latest" },
    });
    recordResponse(rLatest, latencyFx, (b) => Boolean(b.rates && b.rates.BRL), "rates_latest");

    const rConv = http.post(
      `${baseUrl}/api/v1/convert`,
      JSON.stringify({ from: "USD", to: "BRL", amount: "100.00" }),
      { headers: JSON_HEADERS, tags: { name: "POST /convert" } }
    );
    recordResponse(
      rConv,
      latencyFx,
      (b) => b.from === "USD" && b.to === "BRL" && Number(b.convertedAmount) > 0,
      "convert_single"
    );

    const rBatch = http.post(
      `${baseUrl}/api/v1/convert/batch`,
      JSON.stringify({
        items: [
          { from: "USD", to: "BRL", amount: "100.00" },
          { from: "EUR", to: "BRL", amount: "50.00" },
          { from: "USD", to: "JPY", amount: "10.00" },
        ],
      }),
      { headers: JSON_HEADERS, tags: { name: "POST /convert/batch" } }
    );
    recordResponse(
      rBatch,
      latencyFx,
      (b) => Array.isArray(b.items) && b.items.length === 3,
      "convert_batch"
    );
  });

  group("2_catalogs_and_markets", () => {
    const rCurr = http.get(`${baseUrl}/api/v1/currencies`, {
      headers: JSON_HEADERS,
      tags: { name: "GET /currencies" },
    });
    recordResponse(rCurr, latencyCatalog, (b) => Array.isArray(b.items) && b.items.length >= 10, "currencies");

    const rEcon = http.get(`${baseUrl}/api/v1/economics/indicators`, {
      headers: JSON_HEADERS,
      tags: { name: "GET /economics/indicators" },
    });
    recordResponse(rEcon, latencyCatalog, (b) => Array.isArray(b.items) && b.items.length >= 25, "economics_latest");

    const rCmd = http.get(`${baseUrl}/api/v1/commodities`, {
      headers: JSON_HEADERS,
      tags: { name: "GET /commodities" },
    });
    recordResponse(rCmd, latencyCatalog, (b) => Array.isArray(b.items) && b.items.length >= 14, "commodities_latest");

    const rCal = http.get(`${baseUrl}/api/v1/calendar/events?from=2026-11-01&to=2027-03-31&page=1&pageSize=50`, {
      headers: JSON_HEADERS,
      tags: { name: "GET /calendar/events" },
    });
    recordResponse(rCal, latencyCatalog, (b) => Array.isArray(b.items) && b.items.length > 0, "calendar_events");

    const rCrypto = http.get(`${baseUrl}/api/v1/markets/crypto`, {
      headers: JSON_HEADERS,
      tags: { name: "GET /markets/crypto" },
    });
    recordResponse(
      rCrypto,
      latencyCatalog,
      (b) => b.isAvailable === true && b.provider && b.provider.slug === "coinmetrics" && b.items.length === 11,
      "markets_crypto"
    );
  });

  group("3_historical_series", () => {
    const rFxHist = http.get(
      `${baseUrl}/api/v1/rates/history?base=USD&quote=BRL&from=2026-11-01&to=2026-12-02&page=1&pageSize=30`,
      { headers: JSON_HEADERS, tags: { name: "GET /rates/history" } }
    );
    recordResponse(rFxHist, latencyHistory, (b) => Array.isArray(b.points) && b.points.length > 0, "fx_history");

    const rEconHist = http.get(
      `${baseUrl}/api/v1/economics/history?code=BR_IPCA_MONTHLY&from=2024-01-01&to=2025-12-31&page=1&pageSize=60`,
      { headers: JSON_HEADERS, tags: { name: "GET /economics/history" } }
    );
    recordResponse(rEconHist, latencyHistory, (b) => Array.isArray(b.points) && b.points.length >= 20, "econ_history");

    const rCmdHist = http.get(
      `${baseUrl}/api/v1/commodities/history?code=EIA_BRENT_SPOT&from=2026-06-01&to=2026-12-02&page=1&pageSize=60`,
      { headers: JSON_HEADERS, tags: { name: "GET /commodities/history" } }
    );
    recordResponse(rCmdHist, latencyHistory, (b) => Array.isArray(b.points) && b.points.length > 0, "cmdty_history");

    const rCryptoHist = http.get(
      `${baseUrl}/api/v1/markets/crypto/BTC?from=2026-11-01&to=2026-12-02`,
      { headers: JSON_HEADERS, tags: { name: "GET /markets/crypto/BTC" } }
    );
    recordResponse(
      rCryptoHist,
      latencyHistory,
      (b) => b.isAvailable === true && Array.isArray(b.history) && b.history.length >= 25,
      "crypto_history"
    );
  });

  group("4_calculators_search_providers", () => {
    const rCi = http.post(
      `${baseUrl}/api/v1/calculators/compound-interest`,
      JSON.stringify({
        initialPrincipal: 10000,
        monthlyContribution: 500,
        currency: "BRL",
        ratePercent: 12,
        ratePeriodicity: "Annual",
        months: 24,
      }),
      { headers: JSON_HEADERS, tags: { name: "POST /calculators/compound-interest" } }
    );
    recordResponse(rCi, latencyCalculators, (b) => b.finalBalance === "25949.29", "calc_compound");

    const rFi = http.post(
      `${baseUrl}/api/v1/calculators/fixed-income`,
      JSON.stringify({
        label: "CDB Benchmark",
        productType: "Prefixed",
        instrument: "Cdb",
        currency: "BRL",
        initialPrincipal: 10000,
        monthlyContribution: 500,
        months: 24,
        ratePercent: 12,
        taxRegime: "BrazilRegressiveIr",
        annualFeePercent: 0,
        startDate: "2025-01-01",
      }),
      { headers: JSON_HEADERS, tags: { name: "POST /calculators/fixed-income" } }
    );
    recordResponse(rFi, latencyCalculators, (b) => b.netFinalBalance === "25314.58", "calc_fixed_income");

    const rSearch = http.get(`${baseUrl}/api/v1/assets/search?q=BTC&limit=10`, {
      headers: JSON_HEADERS,
      tags: { name: "GET /assets/search" },
    });
    recordResponse(rSearch, latencySearch, (b) => Array.isArray(b.items) && b.items.length > 0, "assets_search");

    const rProv = http.get(`${baseUrl}/api/v1/providers`, {
      headers: JSON_HEADERS,
      tags: { name: "GET /providers" },
    });
    recordResponse(rProv, latencyProviders, (b) => Array.isArray(b.items) && b.items.length >= 20, "providers");
  });

  sleep(0.25);
}

// Read-only observatory workload. Run capacity tests in an isolated test stack;
// the normal local stack keeps its original shared-IP rate limit.
export function observatoryWorkload() {
  const base = nextBaseUrl();
  const layers = ["gdp", "gdpPerCapita", "growth", "inflation", "policyRate", "unemployment", "fdiIn", "reserves"];
  const layer = layers[(__ITER + __VU) % layers.length];
  const snapshot = http.get(`${base}/api/v1/observatory/snapshot?indicator=${layer}`, { tags: { name: "observatory_snapshot" } });
  recordResponse(snapshot, latencyObservatory, b => b.indicator?.id === layer && b.coverage > 0 && Object.values(b.values).every(v => typeof v.value === "string" && v.sourceSeries && v.referenceDate && v.syncedAtUtc), "observatory_snapshot");
  const iso = __ITER % 2 ? "USA" : "BRA", tab = ["overview", "markets", "flows"][__ITER % 3];
  const country = http.get(`${base}/api/v1/observatory/countries/${iso}?tab=${tab}`, { tags: { name: "observatory_country" } });
  recordResponse(country, latencyObservatory, b => b.country?.iso3 === iso && b.tab === tab && Array.isArray(b.definitions) && b.bilateralStatus.includes("No licensed"), "observatory_country");
  sleep(0.1);
}

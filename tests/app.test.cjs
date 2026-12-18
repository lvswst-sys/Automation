const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadAppFunctions() {
  const selectors = [
    "#api-key", "#save-key", "#instrument", "#timeframe", "#balance",
    "#gold-symbol", "#btc-symbol",
    "#scan", "#auto-refresh", "#result", "#last-checked",
    "#connection-status", "#risk-amount",
  ];
  const elements = new Map(selectors.map((selector) => [selector, {
    value: selector === "#instrument" ? "XAUUSD" : selector === "#timeframe" ? "15" : "",
    textContent: "",
    className: "",
    selectedOptions: [{ text: "M15" }],
    addEventListener() {},
  }]));
  const context = {
    document: { querySelector: (selector) => elements.get(selector) },
    localStorage: { getItem: () => null, setItem() {} },
    navigator: {},
    location: { protocol: "http:" },
    window: { setInterval, clearInterval },
    URL,
    console,
  };
  vm.createContext(context);
  const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  vm.runInContext(source, context);
  return context;
}

test("recognizes bullish and bearish engulfing candles", () => {
  const app = loadAppFunctions();
  const bullish = app.engulfingDirection(
    { open: 10, close: 9.8 },
    { open: 9.7, close: 10.25 },
  );
  const bearish = app.engulfingDirection(
    { open: 9.8, close: 10 },
    { open: 10.1, close: 9.6 },
  );
  assert.equal(bullish, "buy");
  assert.equal(bearish, "sell");
});

test("does not accept a small candle as an engulfing signal", () => {
  const app = loadAppFunctions();
  assert.equal(
    app.engulfingDirection(
      { open: 10, close: 9.8 },
      { open: 9.9, close: 10 },
    ),
    null,
  );
});

test("does not report a signal when candles lack confluence", () => {
  const app = loadAppFunctions();
  const flatBars = Array.from({ length: 40 }, (_, index) => ({
    time: index,
    open: 100,
    high: 101,
    low: 99,
    close: 100,
  }));
  assert.equal(app.findSignal(flatBars, "XAUUSD"), null);
});

test("blocks a signal window around a high-impact USD calendar event", async () => {
  const app = loadAppFunctions();
  const eventTime = new Date(Date.now() + 60_000).toISOString();
  app.fetch = async () => ({
    ok: true,
    json: async () => ({
      economicCalendar: [{
        country: "US",
        impact: "high",
        time: eventTime,
        event: "Test event",
      }],
    }),
  });
  assert.equal(await app.hasHighImpactNews("test-key"), "Test event");
});

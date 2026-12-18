"use strict";

const API_BASE = "https://finnhub.io/api/v1";
const SETTINGS_KEY = "mt5-signal-companion-settings-v1";
const LOOKBACK = 30;
const MAX_STOP_DISTANCE = { XAUUSD: 1, BTCUSD: 100 };
const SYMBOLS = {
  XAUUSD: { route: "forex", setting: "goldSymbol" },
  BTCUSD: { route: "crypto", setting: "btcSymbol" },
};

const elements = {
  apiKey: document.querySelector("#api-key"),
  saveKey: document.querySelector("#save-key"),
  instrument: document.querySelector("#instrument"),
  timeframe: document.querySelector("#timeframe"),
  balance: document.querySelector("#balance"),
  goldSymbol: document.querySelector("#gold-symbol"),
  btcSymbol: document.querySelector("#btc-symbol"),
  scan: document.querySelector("#scan"),
  autoRefresh: document.querySelector("#auto-refresh"),
  result: document.querySelector("#result"),
  lastChecked: document.querySelector("#last-checked"),
  status: document.querySelector("#connection-status"),
  riskAmount: document.querySelector("#risk-amount"),
};

let refreshTimer = null;
let scanInProgress = false;

function readSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveSettings() {
  const settings = {
    apiKey: elements.apiKey.value.trim(),
    instrument: elements.instrument.value,
    timeframe: elements.timeframe.value,
    balance: elements.balance.value,
    goldSymbol: elements.goldSymbol.value.trim(),
    btcSymbol: elements.btcSymbol.value.trim(),
  };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  updateRiskAmount();
  elements.status.textContent = settings.apiKey ? "Key saved on device" : "Key required";
  showResult("Settings saved in this browser on this device.", "muted");
}

function updateRiskAmount() {
  const balance = Number(elements.balance.value);
  const amount = Number.isFinite(balance) && balance > 0 ? balance * 0.012 : 0;
  elements.riskAmount.textContent = `$${amount.toFixed(2)}`;
}

function showResult(message, kind = "muted", html = false) {
  elements.result.className = `result ${kind}`;
  if (html) elements.result.innerHTML = message;
  else elements.result.textContent = message;
}

async function apiGet(path, params, apiKey) {
  const url = new URL(`${API_BASE}${path}`);
  Object.entries({ ...params, token: apiKey }).forEach(([key, value]) => {
    url.searchParams.set(key, String(value));
  });
  let response;
  try {
    response = await fetch(url, { cache: "no-store" });
  } catch {
    throw new Error("Cannot reach Finnhub. Check your internet connection.");
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Finnhub rejected the key or this endpoint is not enabled for your plan.");
    }
    throw new Error(`Finnhub request failed (${response.status}).`);
  }
  return response.json();
}

async function fetchCandles(instrument, timeframe, apiKey) {
  const source = SYMBOLS[instrument];
  const symbol = elements[source.setting].value.trim();
  if (!symbol) throw new Error(`Enter the Finnhub symbol for ${instrument}.`);
  const now = Math.floor(Date.now() / 1000);
  const resolution = Number(timeframe);
  const from = now - resolution * 60 * 160;
  const payload = await apiGet(`/${source.route}/candle`, {
    symbol,
    resolution,
    from,
    to: now,
  }, apiKey);

  if (payload.s !== "ok" || !Array.isArray(payload.c) || payload.c.length < 12) {
    throw new Error(
      `No candle data for ${symbol}. Confirm the Finnhub symbol/plan supports this market.`
    );
  }
  const bars = payload.c.map((close, index) => ({
    time: payload.t[index],
    open: Number(payload.o[index]),
    high: Number(payload.h[index]),
    low: Number(payload.l[index]),
    close: Number(close),
  }));
  return bars.slice(0, -1);
}

function parseEventTime(value) {
  if (typeof value !== "string") return null;
  const parsed = new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function hasHighImpactNews(apiKey) {
  const now = new Date();
  const start = new Date(now.getTime() - 15 * 60_000);
  const end = new Date(now.getTime() + 15 * 60_000);
  const from = start.toISOString().slice(0, 10);
  const to = end.toISOString().slice(0, 10);
  const payload = await apiGet("/calendar/economic", { from, to }, apiKey);
  if (!payload || !Array.isArray(payload.economicCalendar)) {
    throw new Error("Finnhub returned an invalid economic calendar; signal blocked.");
  }
  const event = payload.economicCalendar.find((item) => {
    const country = String(item.country || item.currency || "").toUpperCase();
    const time = parseEventTime(item.time);
    return String(item.impact || "").toLowerCase() === "high"
      && (country === "US" || country === "USD")
      && time
      && time >= start
      && time <= end;
  });
  return event ? String(event.event || "high-impact USD event") : null;
}

function engulfingDirection(previous, current) {
  const previousLow = Math.min(previous.open, previous.close);
  const previousHigh = Math.max(previous.open, previous.close);
  const currentLow = Math.min(current.open, current.close);
  const currentHigh = Math.max(current.open, current.close);
  if (
    previous.close < previous.open
    && current.close > current.open
    && currentLow <= previousLow
    && currentHigh >= previousHigh
  ) return "buy";
  if (
    previous.close > previous.open
    && current.close < current.open
    && currentLow <= previousLow
    && currentHigh >= previousHigh
  ) return "sell";
  return null;
}

function overlaps(a, b) {
  return Math.max(a.low, b.low) <= Math.min(a.high, b.high);
}

function fairValueGap(bars, direction, signalIndex) {
  const first = Math.max(2, signalIndex - LOOKBACK);
  for (let index = signalIndex; index >= first; index -= 1) {
    const left = bars[index - 2];
    const right = bars[index];
    let zone = null;
    if (direction === "buy" && left.high < right.low) {
      zone = { low: left.high, high: right.low };
    } else if (direction === "sell" && right.high < left.low) {
      zone = { low: right.high, high: left.low };
    }
    if (zone && overlaps(zone, bars[signalIndex])) return zone;
  }
  return null;
}

function orderBlock(bars, direction, signalIndex) {
  const first = Math.max(5, signalIndex - LOOKBACK);
  for (let breakIndex = signalIndex - 1; breakIndex >= first; breakIndex -= 1) {
    const previous = bars.slice(breakIndex - 5, breakIndex);
    const brokeStructure = direction === "buy"
      ? bars[breakIndex].close > Math.max(...previous.map((bar) => bar.high))
      : bars[breakIndex].close < Math.min(...previous.map((bar) => bar.low));
    if (!brokeStructure) continue;

    for (let index = breakIndex - 1; index >= Math.max(first, breakIndex - 5); index -= 1) {
      const bar = bars[index];
      const opposite = direction === "buy" ? bar.close < bar.open : bar.close > bar.open;
      if (!opposite) continue;
      const zone = { low: bar.low, high: bar.high };
      return overlaps(zone, bars[signalIndex]) ? zone : null;
    }
  }
  return null;
}

function fibonacciZone(bars, direction, signalIndex) {
  const swing = bars.slice(Math.max(0, signalIndex - LOOKBACK), signalIndex);
  if (swing.length < 5) return null;
  const swingLow = Math.min(...swing.map((bar) => bar.low));
  const swingHigh = Math.max(...swing.map((bar) => bar.high));
  const distance = swingHigh - swingLow;
  if (distance <= 0) return null;
  return direction === "buy"
    ? { low: swingHigh - distance * 0.618, high: swingHigh - distance * 0.5 }
    : { low: swingLow + distance * 0.5, high: swingLow + distance * 0.618 };
}

function findSignal(bars, instrument) {
  if (bars.length < 10) return null;
  const signalIndex = bars.length - 1;
  const candle = bars[signalIndex];
  const direction = engulfingDirection(bars[signalIndex - 1], candle);
  if (!direction) return null;
  const fvg = fairValueGap(bars, direction, signalIndex);
  const block = orderBlock(bars, direction, signalIndex);
  const fib = fibonacciZone(bars, direction, signalIndex);
  if (!fvg || !block || !fib) return null;

  const commonLow = Math.max(fvg.low, block.low, fib.low);
  const commonHigh = Math.min(fvg.high, block.high, fib.high);
  if (commonLow > commonHigh || candle.high < commonLow || candle.low > commonHigh) {
    return null;
  }

  const stop = direction === "buy"
    ? Math.min(candle.low, block.low, fvg.low)
    : Math.max(candle.high, block.high, fvg.high);
  const entry = candle.close;
  const distance = Math.abs(entry - stop);
  if (distance <= 0 || distance > MAX_STOP_DISTANCE[instrument]) {
    return { blocked: `Setup stop distance exceeds the ${instrument} limit.` };
  }
  return {
    direction,
    entry,
    stop,
    target: direction === "buy" ? entry + 2 * distance : entry - 2 * distance,
    distance,
    time: new Date(candle.time * 1000),
  };
}

function formatPrice(value) {
  return Number(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 8,
  });
}

function renderSignal(signal, instrument, balance) {
  if (!signal) {
    showResult("No closed-candle setup currently meets all four conditions: order block, FVG, Fibonacci overlap, and engulfing candle.", "muted");
    return;
  }
  if (signal.blocked) {
    showResult(signal.blocked, "blocked");
    return;
  }
  const risk = balance * 0.012;
  const direction = signal.direction.toUpperCase();
  const safeInstrument = instrument.replace(/[<>&"]/g, "");
  const html = `<strong>${direction} idea · ${safeInstrument}</strong>
    <div class="signal-values">
      <span>Reference entry</span><b>${formatPrice(signal.entry)}</b>
      <span>Possible stop</span><b>${formatPrice(signal.stop)}</b>
      <span>2R target</span><b>${formatPrice(signal.target)}</b>
      <span>Maximum risk budget</span><b>$${risk.toFixed(2)}</b>
    </div>
    <p class="hint">Based on the last closed ${elements.timeframe.selectedOptions[0].text} candle at ${signal.time.toLocaleString()}. Confirm quotes, spread, contract size, and stop distance in MT5 before deciding.</p>`;
  showResult(html, signal.direction, true);
}

async function scan() {
  if (scanInProgress) return;
  const apiKey = elements.apiKey.value.trim();
  const balance = Number(elements.balance.value);
  if (!apiKey) {
    elements.status.textContent = "Key required";
    showResult("Add your Finnhub API key first. The key stays in this browser and is sent only to Finnhub.", "error");
    return;
  }
  if (!Number.isFinite(balance) || balance <= 0) {
    showResult("Enter a positive USD balance to calculate the 1.2% risk reminder.", "error");
    return;
  }

  scanInProgress = true;
  elements.scan.disabled = true;
  elements.scan.textContent = "Checking…";
  elements.status.textContent = "Checking Finnhub";
  showResult("Fetching closed candles and the high-impact news calendar…", "muted");
  try {
    const instrument = elements.instrument.value;
    const [bars, newsEvent] = await Promise.all([
      fetchCandles(instrument, elements.timeframe.value, apiKey),
      hasHighImpactNews(apiKey),
    ]);
    if (newsEvent) {
      showResult(`High-impact USD news near now (${newsEvent}). No signal shown; wait until the news window passes.`, "blocked");
    } else {
      renderSignal(findSignal(bars, instrument), instrument, balance);
    }
    elements.status.textContent = "Finnhub connected";
    elements.lastChecked.textContent = `Checked ${new Date().toLocaleTimeString()}`;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      ...readSettings(),
      apiKey,
      instrument,
      timeframe: elements.timeframe.value,
      balance: elements.balance.value,
      goldSymbol: elements.goldSymbol.value.trim(),
      btcSymbol: elements.btcSymbol.value.trim(),
    }));
  } catch (error) {
    showResult(error instanceof Error ? error.message : "Signal check failed.", "error");
    elements.status.textContent = "Check failed";
  } finally {
    scanInProgress = false;
    elements.scan.disabled = false;
    elements.scan.textContent = "Check for a signal";
  }
}

function setupRefresh() {
  if (refreshTimer) window.clearInterval(refreshTimer);
  refreshTimer = null;
  if (elements.autoRefresh.checked) {
    refreshTimer = window.setInterval(scan, 60_000);
  }
}

function initialize() {
  const settings = readSettings();
  if (settings.apiKey) elements.apiKey.value = settings.apiKey;
  if (settings.instrument && SYMBOLS[settings.instrument]) elements.instrument.value = settings.instrument;
  if (settings.timeframe) elements.timeframe.value = settings.timeframe;
  if (settings.balance) elements.balance.value = settings.balance;
  if (settings.goldSymbol) elements.goldSymbol.value = settings.goldSymbol;
  if (settings.btcSymbol) elements.btcSymbol.value = settings.btcSymbol;
  elements.status.textContent = settings.apiKey ? "Key saved on device" : "Key required";
  updateRiskAmount();

  elements.saveKey.addEventListener("click", saveSettings);
  elements.scan.addEventListener("click", scan);
  elements.instrument.addEventListener("change", saveSettings);
  elements.timeframe.addEventListener("change", saveSettings);
  elements.balance.addEventListener("input", updateRiskAmount);
  elements.goldSymbol.addEventListener("change", saveSettings);
  elements.btcSymbol.addEventListener("change", saveSettings);
  elements.autoRefresh.addEventListener("change", setupRefresh);

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {
      elements.status.textContent = "Offline install unavailable";
    });
  }
}

initialize();

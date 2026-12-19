# MT5 Signal Companion (Android)

This is an installable mobile web app (PWA) for Android. It reads Finnhub OHLC
candles and economic-calendar events, then displays possible XAUUSD/BTCUSD setups
for manual review. **It does not connect to MT5, send orders, or automate trading.**
Use the MetaTrader 5 Android app separately if you choose to place a trade.

The rule set looks for an engulfing candle overlapping an order block, a three-candle
fair value gap, and the 50–61.8% Fibonacci retracement zone of the recent 30-bar
range. It blocks a displayed setup when high-impact US news is within 15 minutes.
These are simplified technical-analysis definitions, not tested or guaranteed
profitable.

## Run on Android

The app must be served from an HTTPS website to install as a PWA. Put this repository
on a static HTTPS host, open its URL in Chrome on Android, then use **Install app** or
**Add to Home screen** from Chrome's menu. A local `file://` copy is not installable.

After opening the app, enter a Finnhub API key on the device, choose the instrument
and timeframe, then tap **Check for a signal**. The key is stored in this browser's
local storage and sent directly to Finnhub. Anyone with access to the unlocked
browser profile may be able to access it; do not use a shared device.

## Data and limitations

-   - Finnhub symbols default to `OANDA:XAU_USD` for gold and `BINANCE:BTCUSDT` for
    Bitcoin. Edit the symbol fields if your Finnhub plan uses different identifiers.
- The displayed entry is the last fully closed candle's close, not a live MT5 quote.
  Spreads, price differences, slippage, and broker contract sizes are not included.
- Risk is shown as 1.2% of the balance entered in the app (for $30, $0.36). It does
  not calculate lot size or enforce risk on the broker.
- The $2 daily loss and two-trades-per-day/one-instrument rules are reminders only.
  This signal-only app cannot see or limit MT5 positions or realized P/L.
- Maximum setup stop distances are $1 for XAUUSD and $100 for BTCUSD; target display
  is 2R. Signals outside those limits are not shown.
- If Finnhub news is unavailable, the app shows an error instead of displaying a
  signal.

## Local checks

Serve the files over HTTPS for service-worker installation; browser developer tools
can also be used for local static inspection. No trading or broker credentials are
needed by this project.

## Auto Signal - Termux
Auto signal system for XAUUSD and BTCUSD. It does NOT place trades. Entry is manual in MT5.

Features: News calendar, IST session, EMA, Fibonacci Golden Zone, Order Block, FVG, RSI, BOS, Score %, TP Chance %, Entry blue, SL red, TP yellow, voice and vibrate alert on STRONG 70%+.

Termux use:
pkg install git python termux-api -y
git clone https://github.com/lvswst-sys/Automation.git
cd Automation
python signal.py

Auto refresh:
while true; do clear; date; python signal.py; sleep 60; done

App: https://lvswst-sys.github.io/Automation/
Rule: Score 70%+ STRONG, max 2 trades, $2 daily loss stop. Profit guarantee illa.

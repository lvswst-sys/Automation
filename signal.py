import json, time, urllib.request

def candles(symbol, interval):
    url=f"https://data-api.binance.vision/api/v3/klines?symbol={symbol}&interval={interval}&limit=160"
    for i in range(3):
        try:
            data=json.load(urllib.request.urlopen(url, timeout=20)); break
        except Exception:
            if i==2: raise
            time.sleep(2)
    return [{"o":float(k[1]),"h":float(k[2]),"l":float(k[3]),"c":float(k[4])} for k in data[:-1]]

def ema(vals,n):
    k=2/(n+1); e=vals[0]
    for v in vals[1:]: e=v*k+e*(1-k)
    return e

def box(title, lines):
    w=max(len(title), max(len(x) for x in lines))+2
    print("+"+"-"*w+"+")
    print("| "+title.ljust(w-1)+"|")
    print("+"+"-"*w+"+")
    for x in lines: print("| "+x.ljust(w-1)+"|")
    print("+"+"-"*w+"+\n")

def check(name,symbol,max_sl,buffer,factor=1):
    c15=candles(symbol,"15m"); c5=candles(symbol,"5m")
    price=c5[-1]["c"]
    trend="BULLISH" if ema([x["c"] for x in c15],20)>ema([x["c"] for x in c15],50) else "BEARISH"
    if trend=="BULLISH":
        swing=min(x["l"] for x in c5[-12:]); sl=swing-buffer; risk=price-sl
        if 0<risk<=max_sl:
            e=price; kind="BUY NOW"
        else:
            e=sl+max_sl; risk=max_sl; kind="PLAN BUY LIMIT"
        box(f"{name}  {kind}",[
            f"Price : {price:.2f}   Trend 15m: {trend}",
            f"Entry : {e:.2f}",
            f"SL    : {sl:.2f}",
            f"TP1 1R: {e+risk:.2f}",
            f"TP2 2R: {e+2*risk:.2f}",
            f"Lot   : 0.01   Risk: ${risk*factor:.2f}",
        ])
    else:
        swing=max(x["h"] for x in c5[-12:]); sl=swing+buffer; risk=sl-price
        if 0<risk<=max_sl:
            e=price; kind="SELL NOW"
        else:
            e=sl-max_sl; risk=max_sl; kind="PLAN SELL LIMIT"
        box(f"{name}  {kind}",[
            f"Price : {price:.2f}   Trend 15m: {trend}",
            f"Entry : {e:.2f}",
            f"SL    : {sl:.2f}",
            f"TP1 1R: {e-risk:.2f}",
            f"TP2 2R: {e-2*risk:.2f}",
            f"Lot   : 0.01   Risk: ${risk*factor:.2f}",
        ])

check("XAUUSD (PAXG)","PAXGUSDT",1.0,0.30)
check("BTCUSD","BTCUSDT",100.0,20.0,0.01)

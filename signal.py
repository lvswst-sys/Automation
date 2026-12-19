import json, os, time, urllib.request
from datetime import timedelta
from datetime import datetime, timezone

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
    print("+"+"-"*w+"+"); print("| "+title.ljust(w-1)+"|"); print("+"+"-"*w+"+")
    for x in lines:
        t=x.ljust(w-1)
        if x.startswith("Entry"): t="\033[94m"+t+"\033[0m"
        elif x.startswith("SL"): t="\033[91m"+t+"\033[0m"
        elif x.startswith("TP"): t="\033[93m"+t+"\033[0m"
        print("| "+t+"|")
    print("+"+"-"*w+"+\n")

def find_fvg(c, bullish):
    for i in range(len(c)-1,1,-1):
        if bullish and c[i]["l"]>c[i-2]["h"]:
            return f"{c[i-2]['h']:.2f} - {c[i]['l']:.2f}"
        if not bullish and c[i]["h"]<c[i-2]["l"]:
            return f"{c[i]['h']:.2f} - {c[i-2]['l']:.2f}"
    return "illa"

def find_ob(c, bullish):
    for i in range(len(c)-2,0,-1):
        if bullish and c[i]["c"]<c[i]["o"] and c[i+1]["c"]>c[i]["h"]:
            return f"{c[i]['l']:.2f} - {c[i]['h']:.2f}"
        if not bullish and c[i]["c"]>c[i]["o"] and c[i+1]["c"]<c[i]["l"]:
            return f"{c[i]['l']:.2f} - {c[i]['h']:.2f}"
    return "illa"

def rsi(c,n=14):
    gains=[]; losses=[]
    for i in range(1,len(c)):
        d=c[i]["c"]-c[i-1]["c"]
        gains.append(max(d,0)); losses.append(max(-d,0))
    g=sum(gains[-n:])/n; l=sum(losses[-n:])/n
    return 100 if l==0 else 100-(100/(1+g/l))

def check(name,symbol,max_sl,buffer,factor=1):
    c15=candles(symbol,"15m"); c5=candles(symbol,"5m"); c1d=candles(symbol,"1d")
    price=c5[-1]["c"]
    e20=ema([x["c"] for x in c15],20); e50=ema([x["c"] for x in c15],50)
    bullish=e20>e50; trend="BULLISH" if bullish else "BEARISH"
    hi=max(x["h"] for x in c15[-50:]); lo=min(x["l"] for x in c15[-50:])
    if bullish:
        gz1=hi-(hi-lo)*0.618; gz2=hi-(hi-lo)*0.5
        swing=min(x["l"] for x in c5[-12:]); sl=swing-buffer; risk=price-sl
        e,kind=(price,"BUY NOW") if 0<risk<=max_sl else (sl+max_sl,"PLAN BUY LIMIT")
        if kind!="BUY NOW": risk=max_sl
        tp1,tp2=e+risk,e+3*risk
    else:
        gz1=lo+(hi-lo)*0.5; gz2=lo+(hi-lo)*0.618
        swing=max(x["h"] for x in c5[-12:]); sl=swing+buffer; risk=sl-price
        e,kind=(price,"SELL NOW") if 0<risk<=max_sl else (sl-max_sl,"PLAN SELL LIMIT")
        if kind!="SELL NOW": risk=max_sl
        tp1,tp2=e-risk,e-3*risk
    r=rsi(c5)
    prev_hi=max(x["h"] for x in c5[-21:-1]); prev_lo=min(x["l"] for x in c5[-21:-1])
    bos="BOS UP" if price>prev_hi else "BOS DOWN" if price<prev_lo else "illa"
    score=0
    score+=25
    if gz1<=price<=gz2: score+=25
    if find_ob(c5,bullish)!="illa": score+=20
    if find_fvg(c5,bullish)!="illa": score+=15
    if (bullish and bos=="BOS UP") or (not bullish and bos=="BOS DOWN"): score+=15
    if (bullish and r<70) or (not bullish and r>30): score+=0
    else: score-=10
    score=max(0,min(100,score))
    if "NOW" in kind and score>=70:
        os.system("termux-vibrate -d 700 2>/dev/null")
        os.system(f"termux-tts-speak '{name} {kind} score {score} percent' 2>/dev/null &")
        print("*** ALERT: STRONG ENTRY ***")
    box(f"{name}  {kind}",[
        f"Price : {price:.2f}   Trend 15m: {trend}",
        f"EMA20 : {e20:.2f}   EMA50: {e50:.2f}",
        f"1D    : {'BULLISH' if c1d[-1]['c']>c1d[-2]['c'] else 'BEARISH'}  PDH:{c1d[-2]['h']:.2f} PDL:{c1d[-2]['l']:.2f}",
        f"Fib GZ: {gz1:.2f} - {gz2:.2f} (0.50-0.618)",
        f"OB 5m : {find_ob(c5,bullish)}",
        f"FVG 5m: {find_fvg(c5,bullish)}",
        f"RSI14 : {r:.1f}   BOS 5m: {bos}",
        f"Score : {score}%  " + ("STRONG" if score>=70 else "MEDIUM" if score>=50 else "WEAK - wait"),
        f"TP Chance: TP1 {min(85,score+15)}%  TP2 {min(60,score-5)}%",
        f"Entry : {e:.2f}",
        f"SL    : {sl:.2f}",
        f"TP1 1R: {tp1:.2f}",
        f"TP2 3R: {tp2:.2f}",
        f"Lot   : 0.01   Risk: ${risk*factor:.2f}",
    ])


def news():
    try:
        req=urllib.request.Request("https://nfs.faireconomy.media/ff_calendar_thisweek.json",headers={"User-Agent":"Mozilla/5.0"})
        data=json.load(urllib.request.urlopen(req,timeout=20))
    except Exception as e:
        box("NEWS CALENDAR",[f"News kittiyilla: {e}"]); return
    now=datetime.now(timezone.utc); lines=[]
    for x in data:
        if x.get("country")!="USD" or x.get("impact")!="High": continue
        t=datetime.fromisoformat(x["date"])
        mins=int((t-now).total_seconds()//60)
        if -60<=mins<=1440:
            lines.append(f"{t.astimezone().strftime('%a %I:%M %p')}  {x['title'][:28]}  ({mins} min)")
    if not lines: lines=["Innu / nale USD High news illa"]
    h=datetime.now(timezone.utc).hour
    sess="London + New York OVERLAP - BEST" if 13<=h<16 else "London" if 7<=h<13 else "New York" if 16<=h<21 else "Asia - slow, careful"
    ist=datetime.now(timezone.utc)+timedelta(hours=5,minutes=30)
    if not any("Session" in x for x in lines): lines.append(f"Session: {sess}  IST {ist.strftime('%I:%M %p')}")
    h=datetime.now(timezone.utc).hour
    sess="London + New York OVERLAP - BEST" if 13<=h<16 else "London" if 7<=h<13 else "New York" if 16<=h<21 else "Asia - slow, careful"
    box("NEWS - USD HIGH IMPACT",lines[:7])

news()
check("XAUUSD (PAXG)","PAXGUSDT",1.0,0.30)
check("BTCUSD","BTCUSDT",100.0,20.0,0.01)

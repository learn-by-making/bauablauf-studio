"""Self-contained HTML report: LV with quantities and prices, schedule, cash flow.

The data goes in as JSON; a small script draws the SVG charts so they get
hover tooltips. Charts: Gantt (one row per ``Vorgang.zeile``, one bar per
task), weekly cost stacked by trade, cumulative cost (one series). Every chart
has a table view below it.
"""

from __future__ import annotations

import html as _html
import json
from datetime import date, timedelta

from .lv import LvPosition
from .terminplan import Termin


def _eur(v: float) -> str:
    return f"{v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".") + " €"


def _num(v: float, digits: int = 3) -> str:
    return f"{v:,.{digits}f}".replace(",", "X").replace(".", ",").replace("X", ".")


def html(P, lv: list[LvPosition], plan: dict[str, Termin], wochen: list[dict], gewerke: list[str],
         abschnitte: dict[str, dict[str, float]]) -> str:
    e = _html.escape
    netto = sum(p.gesamtpreis for p in lv)
    start = min(t.start for t in plan.values())
    ende = max(t.ende for t in plan.values())
    n_wochen = (ende - (start - timedelta(days=start.weekday()))).days // 7 + 1
    kg = {"300": 0.0, "400": 0.0}
    for werte in abschnitte.values():
        for gruppe, wert in werte.items():
            kg[gruppe] = kg.get(gruppe, 0.0) + wert

    # More trades than a validated palette has colours: colour by trade group,
    # name the trade in rows and tooltips
    gruppen = getattr(P, "GEWERKGRUPPEN", None)
    farbe = (lambda g: gruppen.get(g, g)) if gruppen else (lambda g: g)
    farben: list[str] = []
    for g in gewerke:
        if farbe(g) not in farben:
            farben.append(farbe(g))
    wochen_farbe = []
    for r in wochen:
        je: dict[str, float] = {}
        for g, wert in r["je_gewerk"].items():
            je[farbe(g)] = round(je.get(farbe(g), 0.0) + wert, 2)
        wochen_farbe.append({**r, "je_gewerk": je})

    zeilen: list[str] = []
    for t in plan.values():
        zeile = t.vorgang.zeile or f"{t.vorgang.key}  {t.vorgang.name}"
        if zeile not in zeilen:
            zeilen.append(zeile)
    data = {
        "gewerke": farben,
        "zeilen": zeilen,
        "vorgaenge": [
            {"key": t.vorgang.key, "name": t.vorgang.name, "gewerk": t.vorgang.gewerk, "farbe": farbe(t.vorgang.gewerk),
             "zeile": zeilen.index(t.vorgang.zeile or f"{t.vorgang.key}  {t.vorgang.name}"),
             "start": t.start.isoformat(), "ende": t.ende.isoformat(), "dauer": t.vorgang.dauer}
            for t in plan.values()
        ],
        "wochen": [
            {"woche": r["woche"], "montag": r["montag"].isoformat(), "je_gewerk": r["je_gewerk"],
             "summe": r["summe"], "kumuliert": r["kumuliert"]}
            for r in wochen_farbe
        ],
    }

    lv_rows = []
    for los_key, los in P.LOSE.items():
        los_pos = [p for p in lv if p.position.los == los_key]
        if len(P.LOSE) > 1:
            lv_rows.append(
                f'<tr class="los"><td>{los_key}</td><td colspan="4">{e(los.name)}</td>'
                f'<td class="n">{_eur(sum(p.gesamtpreis for p in los_pos))}</td></tr>'
            )
        for key, name in los.titel.items():
            lv_rows.append(f'<tr class="titel"><td>{los_key}.{key}</td><td colspan="5">{e(name)}</td></tr>')
            for p in (p for p in los_pos if p.position.titel == key):
                pos = p.position
                lv_rows.append(
                    f"<tr><td>{pos.oz}</td><td>{e(pos.kurztext)}<div class='herkunft'>"
                    f"{len(p.beitraege)} Bauteil(e) · {e(p.beitraege[0].herkunft)} · KG {pos.kg}</div></td>"
                    f"<td class='n'>{_num(p.menge)}</td><td>{e(pos.einheit)}</td>"
                    f"<td class='n'>{_eur(pos.einheitspreis)}</td><td class='n'>{_eur(p.gesamtpreis)}</td></tr>"
                )

    wochen_rows = "".join(
        f"<tr><td>{r['woche']}</td>"
        + "".join(f"<td class='n'>{_eur(r['je_gewerk'].get(g, 0))}</td>" for g in farben)
        + f"<td class='n'>{_eur(r['summe'])}</td><td class='n'>{_eur(r['kumuliert'])}</td></tr>"
        for r in wochen_farbe
    )
    termin_rows = "".join(
        f"<tr><td>{t.vorgang.key}</td><td>{e(t.vorgang.name)}</td><td>{e(t.vorgang.gewerk)}</td>"
        f"<td>{t.start:%d.%m.%Y}</td><td>{t.ende:%d.%m.%Y}</td><td class='n'>{t.vorgang.dauer} AT</td></tr>"
        for t in plan.values()
    )
    ba_namen = getattr(P, "BAUABSCHNITTE", {})
    abschnitt_rows = "".join(
        f"<tr><td>{e(ba)}{(' ' + e(ba_namen[ba])) if ba in ba_namen else ''}</td>"
        f"<td class='n'>{_eur(w.get('300', 0))}</td><td class='n'>{_eur(w.get('400', 0))}</td>"
        f"<td class='n'>{_eur(sum(w.values()))}</td></tr>"
        for ba, w in abschnitte.items()
    )
    abschnitt_section = "" if list(abschnitte) == ["–"] else _ABSCHNITTE.replace("{{ROWS}}", abschnitt_rows).replace(
        "{{SUM300}}", _eur(kg.get("300", 0))).replace("{{SUM400}}", _eur(kg.get("400", 0))).replace("{{NETTO}}", _eur(netto))

    lose_text = f"{len(P.LOSE)} Lose · " if len(P.LOSE) > 1 else ""
    return (
        _TEMPLATE.replace("{{PROJEKT}}", e(P.PROJEKT_NAME))
        .replace("{{UNTERTITEL}}", e(lose_text + "Bauablauf (4D) und Mittelabfluss (5D) · Demo-Preise: " + P.BIETER))
        .replace("{{NETTO}}", _eur(netto))
        .replace("{{KG}}", f"KG 300: {_eur(kg.get('300', 0))} · KG 400: {_eur(kg.get('400', 0))}")
        .replace("{{BAUZEIT}}", f"{start:%d.%m.%Y} – {ende:%d.%m.%Y}")
        .replace("{{WOCHEN}}", str(n_wochen))
        .replace("{{NPOS}}", str(len(lv)))
        .replace("{{NVORG}}", str(len(plan)))
        .replace("{{ABSCHNITTE}}", abschnitt_section)
        .replace("{{LV_ROWS}}", "\n".join(lv_rows))
        .replace("{{TERMIN_ROWS}}", termin_rows)
        .replace("{{WOCHEN_HEAD}}", "".join(f"<th class='n'>{e(g)}</th>" for g in farben))
        .replace("{{WOCHEN_ROWS}}", wochen_rows)
        .replace("{{STAND}}", date.today().strftime("%d.%m.%Y"))
        .replace("{{DATA}}", json.dumps(data, ensure_ascii=False))
    )


_ABSCHNITTE = """
<section>
  <h2>Kosten je Bauabschnitt und Kostengruppe</h2>
  <p class="hint">Aus dem Bauabschnitt jedes Bauteils, das zu einer Position beiträgt. KG nach DIN 276 als Vorschlag.</p>
  <div class="tbl"><table>
    <thead><tr><th>Bauabschnitt</th><th class="n">KG 300 Baukonstruktion</th><th class="n">KG 400 TGA</th><th class="n">Summe</th></tr></thead>
    <tbody>{{ROWS}}</tbody>
    <tfoot><tr><td>Summe</td><td class="n">{{SUM300}}</td><td class="n">{{SUM400}}</td><td class="n">{{NETTO}}</td></tr></tfoot>
  </table></div>
</section>
"""

_TEMPLATE = r"""<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Bauablauf-Bericht</title>
<style>
:root{
  --bg:#f4f4f1; --surface:#fcfcfb; --text:#0b0b0b; --text2:#52514e; --muted:#7a7974;
  --border:#e2e1dc; --grid:#ecebe7;
  --s1:#2a78d6; --s2:#eb6834; --s3:#1baf7a; --s4:#eda100; --s5:#e87ba4; --s6:#008300; --s7:#4a3aa7;
}
@media (prefers-color-scheme: dark){
  :root:not([data-theme="light"]){
    --bg:#121211; --surface:#1a1a19; --text:#ffffff; --text2:#c3c2b7; --muted:#8f8e86;
    --border:#33332f; --grid:#2a2a27;
    --s1:#3987e5; --s2:#d95926; --s3:#199e70; --s4:#c98500; --s5:#d55181; --s6:#008300; --s7:#9085e9;
  }
}
:root[data-theme="dark"]{
  --bg:#121211; --surface:#1a1a19; --text:#ffffff; --text2:#c3c2b7; --muted:#8f8e86;
  --border:#33332f; --grid:#2a2a27;
  --s1:#3987e5; --s2:#d95926; --s3:#199e70; --s4:#c98500; --s5:#d55181; --s6:#008300; --s7:#9085e9;
}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.wrap{max-width:1100px;margin:0 auto;padding:28px 16px 64px}
h1{font-size:1.6rem;margin:0}
.sub{color:var(--text2);margin:2px 0 20px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:18px}
.kpi{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:12px 14px}
.kpi .l{color:var(--text2);font-size:.85rem}.kpi .v{font-size:1.3rem;font-weight:650;font-variant-numeric:tabular-nums}
.kpi .s{color:var(--muted);font-size:.78rem}
section{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:18px 20px;margin:16px 0}
h2{font-size:1.1rem;margin:0 0 4px}.hint{color:var(--text2);font-size:.88rem;margin:0 0 12px}
.tbl{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:.88rem}
th,td{padding:6px 8px;border-bottom:1px solid var(--grid);text-align:left;vertical-align:top}
th{color:var(--text2);font-weight:600}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
tr.los td{font-weight:700;background:var(--grid)}
tr.titel td{font-weight:650;background:var(--bg)}
.herkunft{color:var(--muted);font-size:.78rem}
tfoot td{font-weight:650}
details{margin-top:10px}summary{cursor:pointer;color:var(--text2);font-size:.9rem}
.legend{display:flex;flex-wrap:wrap;gap:14px;font-size:.85rem;color:var(--text2);margin:0 0 8px}
.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;vertical-align:-1px}
.chart{overflow-x:auto}
svg{display:block;width:100%;min-width:640px;height:auto;overflow:visible}
svg text{fill:var(--text2);font-size:11px;font-family:inherit}
.tip{position:fixed;pointer-events:none;background:var(--surface);color:var(--text);border:1px solid var(--border);
  border-radius:8px;padding:8px 10px;font-size:.82rem;box-shadow:0 4px 14px rgba(0,0,0,.15);display:none;z-index:9;min-width:170px}
.tip b{display:block;margin-bottom:4px}.tip .row{display:flex;justify-content:space-between;gap:14px}
footer{color:var(--muted);font-size:.8rem;margin-top:24px}
</style>
</head>
<body>
<div class="wrap">
<h1>{{PROJEKT}}</h1>
<p class="sub">{{UNTERTITEL}}</p>
<div class="kpis">
  <div class="kpi"><div class="l">Angebotssumme netto</div><div class="v">{{NETTO}}</div><div class="s">{{KG}}</div></div>
  <div class="kpi"><div class="l">Bauzeit</div><div class="v" style="font-size:1.05rem">{{BAUZEIT}}</div><div class="s">{{WOCHEN}} Kalenderwochen</div></div>
  <div class="kpi"><div class="l">Vorgänge</div><div class="v">{{NVORG}}</div></div>
  <div class="kpi"><div class="l">LV-Positionen</div><div class="v">{{NPOS}}</div></div>
</div>

<section>
  <h2>Terminplan</h2>
  <p class="hint">Farbe nach Gewerk bzw. Gewerkgruppe. Arbeitstage Mo–Fr. Mit der Maus über einen Balken fahren für Details.</p>
  <div class="legend" id="leg1"></div>
  <div class="chart" id="gantt"></div>
  <details><summary>Tabelle</summary><div class="tbl"><table>
    <thead><tr><th>Nr.</th><th>Vorgang</th><th>Gewerk</th><th>Beginn</th><th>Ende</th><th class="n">Dauer</th></tr></thead>
    <tbody>{{TERMIN_ROWS}}</tbody></table></div></details>
</section>

<section>
  <h2>Mittelabfluss je Woche</h2>
  <p class="hint">Wert der in der Woche erbrachten Leistung, nach Gewerk bzw. Gewerkgruppe gestapelt.</p>
  <div class="legend" id="leg2"></div>
  <div class="chart" id="woche"></div>
  <details><summary>Tabelle</summary><div class="tbl"><table>
    <thead><tr><th>Woche</th>{{WOCHEN_HEAD}}<th class="n">Summe</th><th class="n">Kumuliert</th></tr></thead>
    <tbody>{{WOCHEN_ROWS}}</tbody></table></div></details>
</section>

<section>
  <h2>Kumulierter Mittelabfluss</h2>
  <p class="hint">Summe der erbrachten Leistung bis Ende der Woche.</p>
  <div class="chart" id="kumuliert"></div>
</section>
{{ABSCHNITTE}}
<section>
  <h2>Leistungsverzeichnis mit Mengen aus dem Modell</h2>
  <p class="hint">Jede Menge stammt aus den Basismengen des IFC-Modells; darunter steht, woher.</p>
  <div class="tbl"><table>
    <thead><tr><th>OZ</th><th>Kurztext</th><th class="n">Menge</th><th>Einh.</th><th class="n">EP</th><th class="n">GP</th></tr></thead>
    <tbody>{{LV_ROWS}}</tbody>
    <tfoot><tr><td></td><td>Summe netto</td><td></td><td></td><td></td><td class="n">{{NETTO}}</td></tr></tfoot>
  </table></div>
</section>

<footer>Alle Daten fiktiv. Erzeugt mit bauablauf-4d am {{STAND}}. GAEB-Dateien nicht gegen das XSD geprüft.</footer>
</div>
<div class="tip" id="tip"></div>
<script>
const D = {{DATA}};
const NS = "http://www.w3.org/2000/svg";
const col = g => `var(--s${D.gewerke.indexOf(g) + 1})`;
const eur = v => v.toLocaleString("de-DE", {minimumFractionDigits: 0, maximumFractionDigits: 0}) + " €";
const day = s => new Date(s + "T00:00:00");
const fmt = d => d.toLocaleDateString("de-DE", {day: "2-digit", month: "2-digit"});
const tip = document.getElementById("tip");
function el(tag, attrs, parent){const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);parent&&parent.appendChild(e);return e;}
function showTip(ev, html){tip.innerHTML=html;tip.style.display="block";
  const x=Math.min(ev.clientX+14, innerWidth-tip.offsetWidth-8), y=Math.min(ev.clientY+14, innerHeight-tip.offsetHeight-8);
  tip.style.left=x+"px";tip.style.top=y+"px";}
function hideTip(){tip.style.display="none";}
function legend(id){const l=document.getElementById(id);D.gewerke.forEach(g=>{l.insertAdjacentHTML("beforeend",`<span><i style="background:${col(g)}"></i>${g}</span>`)});}
legend("leg1"); legend("leg2");

// Gantt: one row per D.zeilen entry, one bar per task
(function(){
  const W=1060, rowH=D.zeilen.length>20?18:24, left=200, top=22, H=top+D.zeilen.length*rowH+6;
  const t0=day(D.vorgaenge.reduce((a,v)=>v.start<a?v.start:a,"9999")), t1=day(D.vorgaenge.reduce((a,v)=>v.ende>a?v.ende:a,""));
  const span=(t1-t0)/864e5+1, x=d=>left+((d-t0)/864e5)/span*(W-left-10);
  const svg=el("svg",{viewBox:`0 0 ${W} ${H}`,role:"img","aria-label":"Terminplan"},document.getElementById("gantt"));
  const every=span>200?4:span>100?2:1; let n=0;
  for(let d=new Date(t0); d<=t1; d.setDate(d.getDate()+1)){ if(d.getDay()===1){ if(n++%every) continue;
    el("line",{x1:x(d),x2:x(d),y1:top-4,y2:H,stroke:"var(--grid)"},svg);
    const t=el("text",{x:x(d)+2,y:12},svg); t.textContent=fmt(d);} }
  D.zeilen.forEach((z,i)=>{const lab=el("text",{x:0,y:top+i*rowH+rowH*0.65,style:"fill:var(--text)"},svg); lab.textContent=z;});
  D.vorgaenge.forEach(v=>{
    const y=top+v.zeile*rowH, a=x(day(v.start)), b=x(new Date(day(v.ende).getTime()+864e5));
    el("rect",{x:a,y:y+rowH*0.2,width:Math.max(b-a-2,3),height:rowH*0.6,rx:3,fill:col(v.farbe)},svg);
    const hit=el("rect",{x:a-2,y:y,width:Math.max(b-a+2,8),height:rowH,fill:"transparent"},svg);
    hit.addEventListener("mousemove",ev=>showTip(ev,`<b>${v.key} ${v.name}</b><div class="row"><span>Gewerk</span><span>${v.gewerk}</span></div><div class="row"><span>Beginn</span><span>${day(v.start).toLocaleDateString("de-DE")}</span></div><div class="row"><span>Ende</span><span>${day(v.ende).toLocaleDateString("de-DE")}</span></div><div class="row"><span>Dauer</span><span>${v.dauer} AT</span></div>`));
    hit.addEventListener("mouseleave",hideTip);
  });
})();

// shared axis helpers for the two weekly charts
function frame(id, label, max){
  const W=1060,H=300,l=70,r=10,t=10,b=34;
  const svg=el("svg",{viewBox:`0 0 ${W} ${H}`,role:"img","aria-label":label},document.getElementById(id));
  const step=Math.pow(10,Math.floor(Math.log10(max/4))); const nice=[1,2,2.5,5,10].map(m=>m*step).find(s=>max/s<=5);
  const top=Math.ceil(max/nice)*nice, y=v=>t+(1-v/top)*(H-t-b);
  const k=top>=2e6?1e6:1e3, unit=k===1e6?" Mio €":" T€";
  for(let v=0; v<=top+1e-6; v+=nice){el("line",{x1:l,x2:W-r,y1:y(v),y2:y(v),stroke:v===0?"var(--border)":"var(--grid)"},svg);
    const tx=el("text",{x:l-6,y:y(v)+4,"text-anchor":"end"},svg); tx.textContent=(v/k).toLocaleString("de-DE")+unit;}
  const n=D.wochen.length, bw=(W-l-r)/n, xc=i=>l+bw*(i+.5), every=Math.ceil(n/26);
  D.wochen.forEach((w,i)=>{ if(i%every===0){const tx=el("text",{x:xc(i),y:H-14,"text-anchor":"middle"},svg); tx.textContent=w.woche.slice(3,5);} });
  const ax=el("text",{x:l,y:H,"text-anchor":"start"},svg); ax.textContent="Kalenderwoche";
  return {svg,y,xc,bw,l,r,W,H,t,b};
}
function weekTip(ev,w){
  const rows=D.gewerke.filter(g=>w.je_gewerk[g]).map(g=>`<div class="row"><span><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${col(g)};margin-right:5px"></i>${g}</span><span>${eur(w.je_gewerk[g])}</span></div>`).join("");
  showTip(ev,`<b>${w.woche}</b>${rows}<div class="row"><span>Woche</span><span>${eur(w.summe)}</span></div><div class="row"><span>Kumuliert</span><span>${eur(w.kumuliert)}</span></div>`);
}

// weekly stacked bars
(function(){
  const max=Math.max(...D.wochen.map(w=>w.summe));
  const f=frame("woche","Mittelabfluss je Woche",max);
  D.wochen.forEach((w,i)=>{
    let acc=0; const bw=Math.min(f.bw*0.7,34), x=f.xc(i)-bw/2;
    const parts=D.gewerke.filter(g=>w.je_gewerk[g]>0);
    parts.forEach((g,j)=>{const v=w.je_gewerk[g], y0=f.y(acc), y1=f.y(acc+v); acc+=v;
      const last=j===parts.length-1, h=Math.max(y0-y1-(last?0:2),1);
      if(last){ // rounded data end, square at the stack
        const r=Math.min(4,h,bw/2), yy=y1;
        el("path",{d:`M${x},${yy+h} V${yy+r} Q${x},${yy} ${x+r},${yy} H${x+bw-r} Q${x+bw},${yy} ${x+bw},${yy+r} V${yy+h} Z`,fill:col(g)},f.svg);
      } else el("rect",{x,y:y1+2,width:bw,height:h,fill:col(g)},f.svg);
    });
    const hit=el("rect",{x:f.xc(i)-f.bw/2,y:f.t,width:f.bw,height:f.H-f.t-f.b,fill:"transparent"},f.svg);
    hit.addEventListener("mousemove",ev=>weekTip(ev,w)); hit.addEventListener("mouseleave",hideTip);
  });
})();

// cumulative line
(function(){
  const max=D.wochen[D.wochen.length-1].kumuliert;
  const f=frame("kumuliert","Kumulierter Mittelabfluss",max);
  const pts=D.wochen.map((w,i)=>[f.xc(i),f.y(w.kumuliert)]);
  el("path",{d:`M${pts[0][0]},${f.y(0)} `+pts.map(p=>`L${p[0]},${p[1]}`).join(" ")+` L${pts[pts.length-1][0]},${f.y(0)} Z`,fill:"var(--s1)",opacity:.12},f.svg);
  el("path",{d:"M"+pts.map(p=>p.join(",")).join(" L"),fill:"none",stroke:"var(--s1)","stroke-width":2,"stroke-linejoin":"round"},f.svg);
  const last=pts[pts.length-1];
  el("circle",{cx:last[0],cy:last[1],r:4,fill:"var(--s1)",stroke:"var(--surface)","stroke-width":2},f.svg);
  const lab=el("text",{x:last[0]-8,y:last[1]-10,"text-anchor":"end",style:"fill:var(--text);font-weight:600"},f.svg); lab.textContent=eur(max);
  const cross=el("line",{y1:f.t,y2:f.H-f.b,stroke:"var(--muted)","stroke-dasharray":"3 3",visibility:"hidden"},f.svg);
  const dot=el("circle",{r:4,fill:"var(--s1)",stroke:"var(--surface)","stroke-width":2,visibility:"hidden"},f.svg);
  const hit=el("rect",{x:f.l,y:f.t,width:f.W-f.l-f.r,height:f.H-f.t-f.b,fill:"transparent"},f.svg);
  hit.addEventListener("mousemove",ev=>{const box=f.svg.getBoundingClientRect(), sx=(ev.clientX-box.left)/box.width*f.W;
    const i=Math.max(0,Math.min(D.wochen.length-1,Math.round((sx-f.l)/f.bw-.5)));
    cross.setAttribute("x1",pts[i][0]);cross.setAttribute("x2",pts[i][0]);cross.setAttribute("visibility","visible");
    dot.setAttribute("cx",pts[i][0]);dot.setAttribute("cy",pts[i][1]);dot.setAttribute("visibility","visible");weekTip(ev,D.wochen[i]);});
  hit.addEventListener("mouseleave",()=>{hideTip();cross.setAttribute("visibility","hidden");dot.setAttribute("visibility","hidden");});
})();
</script>
</body>
</html>
"""

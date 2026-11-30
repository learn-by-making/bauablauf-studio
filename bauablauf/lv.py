"""LV positions from the model: quantities, IFC cost schedules (5D), GAEB X83/X84.

Every quantity is read from the base quantities ifc5d calculated from the
geometry; nothing is typed in. Each position keeps its per-element breakdown
(``beitraege``) so the number can be traced back to the model — the same idea
as LV Studio's ``contributions``.

One GAEB file per lot (Los), as LVs are tendered per trade. The writer follows
the structure of LV Studio's own X83/X84 samples. Like LV Studio's exporter it
is NOT validated against the GAEB XSD or a real AVA.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from datetime import date

import ifcopenshell
import ifcopenshell.api.cost
import ifcopenshell.api.pset
import ifcopenshell.util.element

from .modell import PSET_BAUTEIL, PSET_ZUORDNUNG, elemente
from .projekt import Position


@dataclass
class Beitrag:
    element: ifcopenshell.entity_instance
    menge: float
    herkunft: str  # e.g. "Qto_WallBaseQuantities.NetSideArea × 2"

    def eigenschaft(self, name: str) -> str:
        return ifcopenshell.util.element.get_pset(self.element, PSET_BAUTEIL, name) or ""


@dataclass
class LvPosition:
    position: Position
    beitraege: list[Beitrag] = field(default_factory=list)

    @property
    def menge(self) -> float:
        return round(sum(b.menge for b in self.beitraege), 3)

    @property
    def gesamtpreis(self) -> float:
        return round(self.menge * self.position.einheitspreis, 2)


def _basismenge(element, name: str) -> tuple[float, str]:
    if name == "Anzahl":
        return 1.0, "Anzahl"
    for qto_name, values in ifcopenshell.util.element.get_psets(element, qtos_only=True).items():
        if name in values:
            return float(values[name]), f"{qto_name}.{name}"
    raise ValueError(f"{element.Name}: keine Basismenge {name!r} im Modell")


def positionen(f: ifcopenshell.file, P) -> list[LvPosition]:
    result = []
    for pos in P.POSITIONEN:
        lv_pos = LvPosition(pos)
        for anteil in pos.anteile:
            for element in elemente(f, anteil.bauteil):
                menge, herkunft = _basismenge(element, anteil.menge)
                if anteil.faktor != 1.0:
                    herkunft += f" × {anteil.faktor:g}"
                lv_pos.beitraege.append(Beitrag(element, menge * anteil.faktor, herkunft))
        if not lv_pos.beitraege:
            raise ValueError(f"{pos.oz}: kein Bauteil im Modell gefunden")
        result.append(lv_pos)
    return result


def zuordnung_schreiben(f: ifcopenshell.file, lv: list[LvPosition]) -> None:
    """Record on every element which OZ it feeds (LVS_Zuordnung.OZ, ';'-separated)."""
    oz_je_element: dict[int, list[str]] = {}
    for lv_pos in lv:
        for b in lv_pos.beitraege:
            oz_je_element.setdefault(b.element.id(), []).append(lv_pos.position.oz)
    for element_id, oz_liste in oz_je_element.items():
        element = f.by_id(element_id)
        pset = ifcopenshell.api.pset.add_pset(f, product=element, name=PSET_ZUORDNUNG)
        ifcopenshell.api.pset.edit_pset(f, pset=pset, properties={"OZ": ";".join(sorted(set(oz_liste)))})


def _eine_menge_je_element(item, produkte, name: str) -> None:
    """Keep one linked quantity per element on the cost item.

    ``assign_cost_item_quantity`` links every quantity called `name` in every Qto set of an
    element. An element with the same length in its base quantities and in ``LVS_Mengen``
    would then count twice in a reader that sums CostQuantities (the app's analysis did).
    The standard ``Qto_*`` set wins; ``LVS_Mengen`` is kept only where it is the only one."""
    vorher = list(item.CostQuantities or ())
    verlinkt = set(vorher)
    weg = set()
    for p in produkte:
        kandidaten = []  # (is a standard Qto set, quantity)
        for rel in getattr(p, "IsDefinedBy", None) or []:
            qto = getattr(rel, "RelatingPropertyDefinition", None)
            if qto is None or not qto.is_a("IfcElementQuantity"):
                continue
            for q in qto.Quantities or []:
                if q.Name == name and q in verlinkt:
                    kandidaten.append(((qto.Name or "").startswith("Qto_"), q))
        if len(kandidaten) > 1:
            bleibt = max(kandidaten, key=lambda k: k[0])[1]
            weg.update(q for _, q in kandidaten if q != bleibt)
    if weg:
        item.CostQuantities = [q for q in vorher if q not in weg]


def kostenplaene_schreiben(f: ifcopenshell.file, lv: list[LvPosition], P) -> None:
    """One IfcCostSchedule per lot. Quantities are linked to the elements' base
    quantities, so Bonsai recalculates them when the model changes. A factor
    other than 1 cannot be expressed as a link; those positions get a fixed
    quantity instead and say so in their description."""
    for los_key, los in P.LOSE.items():
        schedule = ifcopenshell.api.cost.add_cost_schedule(
            f, name=f"LV {los_key} {los.name}", predefined_type="PRICEDBILLOFQUANTITIES"
        )
        titel_items = {}
        for key, name in los.titel.items():
            item = ifcopenshell.api.cost.add_cost_item(f, cost_schedule=schedule)
            ifcopenshell.api.cost.edit_cost_item(
                f, cost_item=item, attributes={"Identification": f"{los_key}.{key}", "Name": name}
            )
            titel_items[key] = item

        for lv_pos in (p for p in lv if p.position.los == los_key):
            pos = lv_pos.position
            item = ifcopenshell.api.cost.add_cost_item(f, cost_item=titel_items[pos.titel])
            verlinkt = len(pos.anteile) == 1 and pos.anteile[0].faktor == 1.0
            ifcopenshell.api.cost.edit_cost_item(
                f, cost_item=item,
                attributes={
                    "Identification": pos.oz,
                    "Name": pos.kurztext,
                    "Description": pos.langtext if verlinkt
                    else pos.langtext + " [Menge fest übernommen, Faktor nicht verlinkbar]",
                },
            )
            anteil = pos.anteile[0]
            if verlinkt and anteil.menge != "Anzahl":
                ifc_class = {"m³": "IfcQuantityVolume", "m²": "IfcQuantityArea", "m": "IfcQuantityLength"}[pos.einheit]
                produkte = [b.element for b in lv_pos.beitraege]
                ifcopenshell.api.cost.assign_cost_item_quantity(
                    f, cost_item=item, products=produkte, prop_name=anteil.menge, ifc_class=ifc_class,
                )
                _eine_menge_je_element(item, produkte, anteil.menge)
            else:
                ifc_class = "IfcQuantityCount" if pos.einheit == "St" else "IfcQuantityArea"
                quantity = ifcopenshell.api.cost.add_cost_item_quantity(f, cost_item=item, ifc_class=ifc_class)
                value_attr = quantity.attribute_name(3)  # CountValue / AreaValue
                ifcopenshell.api.cost.edit_cost_item_quantity(
                    f, physical_quantity=quantity, attributes={value_attr: lv_pos.menge}
                )
            value = ifcopenshell.api.cost.add_cost_value(f, parent=item)
            ifcopenshell.api.cost.edit_cost_value(
                f, cost_value=value, attributes={"AppliedValue": pos.einheitspreis, "Category": "Einheitspreis"}
            )


# --- GAEB ------------------------------------------------------------------


def _text(parent: ET.Element, tag: str, text: str) -> ET.Element:
    el = ET.SubElement(parent, tag)
    el.text = text
    return el


def _absatz(parent: ET.Element, text: str) -> None:
    span = ET.SubElement(ET.SubElement(parent, "p"), "span")
    span.text = text


def gaeb(lv: list[LvPosition], dp: str, datum: date, P, los_key: str) -> bytes:
    """GAEB DA XML 3.2 for one lot: dp "83" (LV, no prices) or "84" (Angebot)."""
    if dp not in ("83", "84"):
        raise ValueError("Nur X83 und X84")
    los = P.LOSE[los_key]
    mit_preisen = dp == "84"
    root = ET.Element("GAEB", xmlns=f"http://www.gaeb.de/GAEB_DA_XML/DA{dp}/3.2")
    info = ET.SubElement(root, "GAEBInfo")
    _text(info, "Version", "3.2")
    _text(info, "Date", datum.isoformat())
    _text(info, "ProgSystem", f"bauablauf-4d Demo{' – Bieter: ' + P.BIETER if mit_preisen else ''}")
    prj = ET.SubElement(root, "PrjInfo")
    _text(prj, "NamePrj", P.PROJEKT_NAME)
    _text(prj, "LblPrj", f"{P.PROJEKT_NAME} – {los.name}")
    award = ET.SubElement(root, "Award")
    _text(award, "DP", dp)
    boq = ET.SubElement(award, "BoQ")
    _text(ET.SubElement(boq, "BoQInfo"), "Name", los.name)
    los_el = ET.SubElement(ET.SubElement(boq, "BoQBody"), "BoQCtgy", RNoPart=los_key)
    _text(los_el, "LblTx", los.name)
    los_body = ET.SubElement(los_el, "BoQBody")

    for key, name in los.titel.items():
        titel = ET.SubElement(los_body, "BoQCtgy", RNoPart=key)
        _absatz(ET.SubElement(titel, "LblTx"), name)
        itemlist = ET.SubElement(ET.SubElement(titel, "BoQBody"), "Itemlist")
        for lv_pos in (p for p in lv if p.position.los == los_key and p.position.titel == key):
            pos = lv_pos.position
            item = ET.SubElement(itemlist, "Item", RNoPart=pos.nr)
            _text(item, "Qty", f"{lv_pos.menge:.3f}")
            _text(item, "QU", pos.einheit)
            if mit_preisen:
                _text(item, "UP", f"{pos.einheitspreis:.2f}")
                _text(item, "IT", f"{lv_pos.gesamtpreis:.2f}")
            complete = ET.SubElement(ET.SubElement(item, "Description"), "CompleteText")
            _absatz(ET.SubElement(ET.SubElement(complete, "DetailTxt"), "Text"), pos.langtext)
            outl = ET.SubElement(ET.SubElement(ET.SubElement(complete, "OutlineText"), "OutlTxt"), "TextOutlTxt")
            _absatz(outl, pos.kurztext)

    ET.indent(root, space=" ")
    return b'<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(root, encoding="utf-8")


def mengenliste_csv(lv: list[LvPosition]) -> str:
    """Per-element breakdown, one row per contribution (semicolon CSV for Excel / LV Studio lists)."""
    rows = ["OZ;Kurztext;Einheit;KG;Element;GlobalId;Geschoss;Bauabschnitt;Herkunft;Menge"]
    for lv_pos in lv:
        pos = lv_pos.position
        for b in lv_pos.beitraege:
            menge = f"{b.menge:.3f}".replace(".", ",")
            rows.append(
                f"{pos.oz};{pos.kurztext};{pos.einheit};{pos.kg};{b.element.Name};{b.element.GlobalId};"
                f"{b.eigenschaft('Geschoss')};{b.eigenschaft('Bauabschnitt')};{b.herkunft};{menge}"
            )
    return "\n".join(rows) + "\n"

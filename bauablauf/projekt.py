"""The building blocks every demo project is described with.

A project module (see ``bauablauf/projekte/``) provides:

- ``PROJEKT_NAME``, ``BIETER``, ``BAUBEGINN``
- ``LOSE``: {lot number: Los} — one GAEB file per lot (Vergabeeinheit)
- ``POSITIONEN``: list[Position]
- ``VORGAENGE``: list[Vorgang]
- ``GRUPPEN``: {group key: name} — summary tasks, e.g. one per construction section
- ``FARBEN`` / ``farbe(schluessel)`` — surface colours
- ``build() -> ifcopenshell.file`` — the model
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Los:
    name: str  # LV name, e.g. "Rohbauarbeiten"
    titel: dict[str, str]  # title key → name, e.g. {"01": "Gründung"}


@dataclass(frozen=True)
class Anteil:
    """One contribution to a position: a quantity read from the model."""

    bauteil: str  # Bauteilschlüssel (LVS_Bauteil.Bauteilschluessel)
    menge: str  # base quantity name in the Qto set, or "Anzahl" to count elements
    faktor: float = 1.0  # e.g. 2.0 for plaster on both sides of a wall


@dataclass(frozen=True)
class Position:
    los: str  # OZ lot part, e.g. "1"
    titel: str  # OZ title part, e.g. "01"
    nr: str  # OZ position part, e.g. "0010"
    kurztext: str
    langtext: str
    einheit: str
    anteile: tuple[Anteil, ...]
    einheitspreis: float  # demo price, EUR net — only for the X84 and the cash flow
    # Schedule task that earns this position's value. None = follow the elements:
    # the value is earned by whichever task builds each contributing element.
    # Set it when the work is a different step, e.g. plaster on walls built earlier.
    vorgang: str | None
    kg: str  # DIN 276 cost group (proposal, for reporting)

    @property
    def oz(self) -> str:
        return f"{self.los}.{self.titel}.{self.nr}"


@dataclass(frozen=True)
class Vorgang:
    key: str
    name: str
    dauer: int  # working days
    vorgaenger: tuple[str, ...] = ()
    bauteile: tuple[str, ...] = ()  # Bauteilschlüssel built by this task
    geschoss: str | None = None  # only elements on this storey
    bauabschnitt: str | None = None  # only elements in this construction section
    gewerk: str = ""
    gruppe: str | None = None  # summary task (GRUPPEN key); None = directly under the project
    zeile: str | None = None  # Gantt row in the report; None = one row per task

"use client";
import { PALETTES, PALETTE_IDS, type PaletteId } from "@/lib/palettes";

export function PalettePicker({ value, onChange }: { value: PaletteId; onChange: (p: PaletteId) => void }) {
  return (
    <div className="swatches" role="radiogroup" aria-label="Colour palette">
      {PALETTE_IDS.map((id) => {
        const p = PALETTES[id];
        return (
          <button
            key={id}
            role="radio"
            aria-checked={value === id}
            className={"swatch" + (value === id ? " on" : "")}
            onClick={() => onChange(id)}
          >
            <span className="pair">
              {/* Swatch chips as in the prototype: the accent + its partner colour */}
              <i style={{ background: id === "green" ? p.accentBright : p.accent }} />
              <i style={{ background: p.second }} />
            </span>
            <span>
              <b>{p.label}</b>
              <span>{p.description}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

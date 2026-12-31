"use client";

import { type RangeKey, RANGES } from "@/lib/calc";
import SegmentedTabs from "@/components/SegmentedTabs";

export default function RangeTabs({
  range,
  onChange,
  exclude,
}: {
  range: RangeKey;
  onChange: (r: RangeKey) => void;
  /** Rangos que esta tarjeta no puede dibujar: Performance no tiene TWR
   *  intradia, y 1D/1W desaparecen si el sync no pudo componer las velas.
   *  Esconder la pestana es mejor que ofrecerla y no pintar nada. */
  exclude?: RangeKey[];
}) {
  const options = RANGES.filter((r) => !exclude?.includes(r)).map((r) => ({
    value: r,
    label: r === "ALL" ? "Max" : r,
  }));
  return <SegmentedTabs options={options} value={range} onChange={onChange} label="Time range" />;
}

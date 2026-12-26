"use client";

import { useState } from "react";
import { Mark } from "./Icon";
import { useApp } from "./Providers";

export interface Scenario {
  pick: string;
  prompt: string;
  /** Índice em ENDS. */
  end: number;
  result: string;
}

/** Mostra para onde vai um pedido. Os destinos são calculados no servidor pelo router verdadeiro. */
export default function RouteDemo({ scenarios, ends }: { scenarios: Scenario[]; ends: string[] }) {
  const { t } = useApp();
  const [active, setActive] = useState(0);
  const { prompt, end, result } = scenarios[active];
  const path = (i: number) => `M50 0C50 60 ${12.5 + i * 25} 30 ${12.5 + i * 25} 100`;

  return (
    <div className="demo">
      <div className="demo-picks" role="group" aria-label={t("Example requests", "Pedidos de exemplo")}>
        {scenarios.map((s, i) => (
          <button key={s.pick} type="button" aria-pressed={i === active} onClick={() => setActive(i)}>
            {s.pick}
          </button>
        ))}
      </div>
      <p className="demo-prompt">{prompt}</p>
      <div className="demo-wire" />
      <div className="demo-hub">
        <Mark size={92} />
      </div>
      <svg className="demo-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {ends.map((name, i) => (
          <path key={name} d={path(i)} vectorEffect="non-scaling-stroke" />
        ))}
        <path key={active} className="on" d={path(end)} vectorEffect="non-scaling-stroke" />
      </svg>
      <ul className="demo-ends">
        {ends.map((name, i) => (
          <li key={name} data-on={i === end}>
            {name}
          </li>
        ))}
      </ul>
      <p className="demo-result" aria-live="polite">
        {result}
      </p>
    </div>
  );
}

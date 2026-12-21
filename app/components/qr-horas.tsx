import { encode } from "uqr";
import { MAQUINAS } from "../regras/horas.ts";

/** QR de uma etapa: a mesma leitura marca o início e, depois, o fim. */
export function QrHoras({ enderecos, maquina }: { enderecos: Record<number, string>; maquina: number }) {
  // borda branca de 4 módulos: sem ela muitos leitores não reconhecem o código
  const { data, size } = encode(enderecos[maquina], { ecc: "M", border: 4 });
  const d = data.flatMap((linha, y) => linha.map((preto, x) => (preto ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return (
    <div className="w-[36mm] shrink-0 text-center">
      <svg viewBox={`0 0 ${size} ${size}`} className="size-[36mm] bg-white" shapeRendering="crispEdges" role="img" aria-label="QR code">
        <path d={d} fill="#000" />
      </svg>
      <p className="text-sm font-semibold leading-tight">{MAQUINAS[maquina]}</p>
      <p className="text-xs leading-tight">Leia ao começar e ao terminar</p>
    </div>
  );
}

import { encode } from "uqr";
import { MAQUINAS } from "../regras/horas.ts";

function Qr({ texto }: { texto: string }) {
  // borda branca de 4 módulos: sem ela muitos leitores não reconhecem o código
  const { data, size } = encode(texto, { ecc: "M", border: 4 });
  const d = data.flatMap((linha, y) => linha.map((preto, x) => (preto ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="size-[30mm] bg-white" shapeRendering="crispEdges" role="img" aria-label="QR code">
      <path d={d} fill="#000" />
    </svg>
  );
}

/** QR de cada etapa da folha: a mesma leitura marca o início e, depois, o fim. */
export function QrHoras({ siteUrl, encomendaId, maquinas }: { siteUrl: string; encomendaId: number; maquinas: number[] }) {
  return (
    <div className="flex flex-wrap items-center gap-10 break-inside-avoid rounded-lg border p-3">
      {maquinas.map((m) => (
        <div key={m} className="flex flex-col items-center">
          <Qr texto={`${siteUrl}/h/${encomendaId}/${m}`} />
          <p className="text-sm font-semibold">{MAQUINAS[m]}</p>
        </div>
      ))}
      <p className="max-w-56 text-sm">
        <strong>Horas de máquina:</strong> leia o código ao <strong>começar</strong> e leia de novo ao{" "}
        <strong>terminar</strong>.
      </p>
    </div>
  );
}

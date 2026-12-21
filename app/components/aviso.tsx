export function Aviso({ erro, ok }: { erro?: string; ok?: string }) {
  if (erro)
    return (
      <div role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive">
        {erro}
      </div>
    );
  if (ok)
    return (
      <div role="status" className="rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
        {ok}
      </div>
    );
  return null;
}

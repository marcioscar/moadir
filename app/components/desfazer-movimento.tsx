import React from "react";
import { Form, useNavigation } from "react-router";
import { Button } from "~/components/ui/button";

/** Pede um segundo clique antes de desfazer. */
export function DesfazerMovimento({ id }: { id: number }) {
  const [confirmando, setConfirmando] = React.useState(false);
  const ocupado = useNavigation().state !== "idle";
  if (!confirmando)
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmando(true)}>
        Desfazer
      </Button>
    );
  return (
    <Form method="post" className="flex justify-end gap-1">
      <input type="hidden" name="acao" value="desfazer" />
      <input type="hidden" name="movimentoId" value={id} />
      <Button type="submit" variant="destructive" size="sm" disabled={ocupado}>
        Confirmar
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmando(false)}>
        Não
      </Button>
    </Form>
  );
}

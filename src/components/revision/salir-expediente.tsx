"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";

const BOTON = "presionable inline-flex h-11 items-center justify-center rounded-md px-5 text-sm font-medium";

/** Pide confirmar antes de perder el trabajo de un expediente que no está en ningún Word. */
export function SalirExpediente({
  abierto,
  onAbierto,
  onSeguir,
  onSalir,
}: {
  abierto: boolean;
  onAbierto: (abierto: boolean) => void;
  /** Lo que hace «Seguir revisando» además de cerrar, si no se está ya en la revisión. */
  onSeguir?: () => void;
  onSalir: () => void;
}) {
  return (
    <AlertDialog.Root open={abierto} onOpenChange={onAbierto}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-riel/50" />
        <AlertDialog.Popup className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg bg-elevada p-6 text-texto shadow-elevada outline-none">
          <AlertDialog.Title className="text-base font-semibold">¿Abrir otro expediente?</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-sm text-texto-2">
            Tu revisión actual tiene cambios que no están en ningún Word descargado. Se pierden cuando abres otro expediente.
          </AlertDialog.Description>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <AlertDialog.Close
              onClick={onSeguir}
              className={`${BOTON} bg-acento text-sobre-acento shadow-boton hover:bg-acento-fuerte`}
            >
              Seguir revisando
            </AlertDialog.Close>
            <AlertDialog.Close onClick={onSalir} className={`${BOTON} bg-relleno text-texto hover:bg-relleno-2`}>
              Abrir otro expediente
            </AlertDialog.Close>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import Link from "next/link";

const BOTON = "presionable inline-flex h-11 items-center justify-center rounded-md px-5 text-sm font-medium";

/** Pide confirmar antes de dejar un expediente con trabajo que no está en ningún Word. */
export function SalirExpediente({ abierto, onAbierto }: { abierto: boolean; onAbierto: (abierto: boolean) => void }) {
  return (
    <AlertDialog.Root open={abierto} onOpenChange={onAbierto}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-riel/50" />
        <AlertDialog.Popup className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg bg-elevada p-6 text-texto shadow-elevada outline-none">
          <AlertDialog.Title className="text-base font-semibold">¿Abrir otro expediente?</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-sm text-texto-2">
            Hay cambios que no están en ningún Word descargado. Se pierden cuando abres otro expediente.
          </AlertDialog.Description>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <AlertDialog.Close className={`${BOTON} bg-acento text-sobre-acento shadow-boton hover:bg-acento-fuerte`}>
              Seguir revisando
            </AlertDialog.Close>
            <Link href="/" onNavigate={() => onAbierto(false)} className={`${BOTON} bg-relleno text-texto hover:bg-relleno-2`}>
              Abrir otro expediente
            </Link>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

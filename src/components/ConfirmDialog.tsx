import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export type ConfirmOptions = {
  /** A short question, e.g. "Delete this document?" */
  title: string;
  /** The consequence of confirming. */
  description?: string;
  /** Names the action, e.g. "Delete document"; never "OK". */
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
};

/**
 * Promise-based replacement for `window.confirm`. Render `dialog` once; `confirm` resolves `true` only when the
 * action button is pressed. Cancel, Escape, a newer `confirm` call and unmounting resolve `false`.
 */
export function useConfirm(): [(options: ConfirmOptions) => Promise<boolean>, ReactElement] {
  const [request, setRequest] = useState<ConfirmOptions | null>(null);
  const [open, setOpen] = useState(false);
  const resolver = useRef<((confirmed: boolean) => void) | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const settle = useCallback((confirmed: boolean) => {
    const resolve = resolver.current;
    resolver.current = null;
    resolve?.(confirmed);
  }, []);

  useEffect(() => () => settle(false), [settle]);

  const confirm = useCallback((options: ConfirmOptions) => {
    // A newer question replaces an open one; focus still returns to where the first was asked from.
    if (resolver.current) settle(false);
    else returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setRequest(options);
    setOpen(true);
    // Not Promise.withResolvers: it needs Safari 17.4+.
    return new Promise<boolean>((resolve) => { resolver.current = resolve; });
  }, [settle]);

  const answer = (confirmed: boolean) => {
    settle(confirmed);
    setOpen(false);
  };

  const dialog = (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) answer(false); }}>
      {request && (
        <AlertDialogContent finalFocus={() => {
          // Leave focus alone if the confirmed action already moved it elsewhere.
          const active = document.activeElement;
          if (active && active !== document.body && !active.closest('[role="alertdialog"]')) return false;
          return returnFocus.current?.isConnected ? returnFocus.current : false;
        }}>
          <AlertDialogHeader>
            <AlertDialogTitle className="break-words">{request.title}</AlertDialogTitle>
            {request.description && <AlertDialogDescription>{request.description}</AlertDialogDescription>}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="max-md:min-h-11">{request.cancelLabel ?? "Cancel"}</AlertDialogCancel>
            <AlertDialogAction variant={request.destructive ? "destructive" : "default"} className="max-md:min-h-11" onClick={() => answer(true)}>
              {request.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );

  return [confirm, dialog];
}

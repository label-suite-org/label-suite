import * as React from "react";
import { cn } from "@/lib/utils";

import { ChevronDownIcon } from "lucide-react";
type NativeSelectProps = Omit<React.ComponentProps<"select">, "size"> & {
  size?: "sm" | "default";
  /** No frame, background or focus ring: an inline select that blends into its row. */
  bare?: boolean;
};

function NativeSelect({
  className,
  size = "default",
  bare = false,
  ...props
}: NativeSelectProps) {
  return (
    <div
      className={cn(
        "group/native-select relative w-fit text-sm text-foreground has-[select:disabled]:opacity-50 has-[select:focus-visible]:rounded-md has-[select:focus-visible]:ring-3 has-[select:focus-visible]:ring-ring/50",
        bare
          ? "h-8 bg-transparent"
          : "h-8 rounded-lg border border-input bg-transparent transition-colors has-[select:focus-visible]:border-ring has-[select:aria-invalid]:border-destructive has-[select:aria-invalid]:ring-3 has-[select:aria-invalid]:ring-destructive/20 data-[size=sm]:h-7 dark:bg-input/30 dark:hover:bg-input/50 dark:has-[select:aria-invalid]:border-destructive/50 dark:has-[select:aria-invalid]:ring-destructive/40",
        className,
      )}
      data-slot="native-select-wrapper"
      data-size={size}
      data-bare={bare ? "" : undefined}
    >
      <select
        data-slot="native-select"
        data-size={size}
        className="h-full w-full min-w-0 appearance-none rounded-[inherit] bg-transparent py-0 pr-8 pl-2.5 text-inherit outline-none select-none disabled:pointer-events-none disabled:cursor-not-allowed"
        {...props}
      />
      <ChevronDownIcon
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground select-none"
        aria-hidden="true"
        data-slot="native-select-icon"
      />
    </div>
  );
}

function NativeSelectOption({
  className,
  ...props
}: React.ComponentProps<"option">) {
  return (
    <option
      data-slot="native-select-option"
      className={cn("bg-[Canvas] text-[CanvasText]", className)}
      {...props}
    />
  );
}

function NativeSelectOptGroup({
  className,
  ...props
}: React.ComponentProps<"optgroup">) {
  return (
    <optgroup
      data-slot="native-select-optgroup"
      className={cn("bg-[Canvas] text-[CanvasText]", className)}
      {...props}
    />
  );
}

export { NativeSelect, NativeSelectOptGroup, NativeSelectOption };

import { T } from "gt-react";
import { cn } from "~/lib/utils";

import { CommandBlock } from "./CommandBlock";

/**
 * Setup steps for another computer: install `poseidon`, then run `command`. Both installers are shown
 * because the browser showing this is often not the computer being set up.
 */
export function InstallPoseidonCommands({
  command,
  className,
}: {
  readonly command: string;
  readonly className?: string;
}) {
  return (
    <div className={cn("space-y-2", className)}>
      <p className="text-xs text-muted-foreground">
        <T>
          On the other computer, open Poseidon and enable its command-line tool in Settings. Then
          run this command in a terminal.
        </T>
      </p>
      <CommandBlock command={command} />
    </div>
  );
}

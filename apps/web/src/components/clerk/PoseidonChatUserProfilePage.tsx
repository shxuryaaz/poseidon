import {
  POSEIDONCHAT_PLAN_TUNNEL_LIMITS,
  type RelayPoseidonChatLink,
} from "@poseidon/contracts/relay";
import { MessageSquareIcon } from "lucide-react";
import { T, useGT, Var } from "gt-react";
import type { ReactNode } from "react";

import { useManagedTunnelUsage } from "../../cloud/managedRelayState";
import { SUBSCRIPTION_MANAGEMENT_URL, TunnelUsageMeter } from "../cloud/TunnelUsage";
import { Button } from "../ui/button";
import {
  ClerkUserProfilePage,
  ClerkUserProfileRefreshButton,
  ClerkUserProfileRow,
} from "./ClerkUserProfilePage";
import { usePoseidonChatLink } from "./usePoseidonChatLink";

function planLabel(link: RelayPoseidonChatLink): ReactNode {
  switch (link.plan) {
    case "premier":
      return (
        <T>
          Premier · up to <Var>{POSEIDONCHAT_PLAN_TUNNEL_LIMITS.premier}</Var> tunnels
        </T>
      );
    case "pro":
      return (
        <T>
          Pro · up to <Var>{POSEIDONCHAT_PLAN_TUNNEL_LIMITS.pro}</Var> tunnels.
        </T>
      );
    case "free":
      return SUBSCRIPTION_MANAGEMENT_URL ? (
        <a
          className="underline"
          href={SUBSCRIPTION_MANAGEMENT_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          <T>Manage subscription</T>
        </a>
      ) : (
        <T>Free plan</T>
      );
  }
}

/** Manages accounts for the subscription service configured by the relay administrator. */
export function PoseidonChatUserProfilePage() {
  const {
    linkState,
    pending,
    linkUrl,
    link: handleLink,
    unlink: handleUnlink,
  } = usePoseidonChatLink();
  const usage = useManagedTunnelUsage();
  const gt = useGT();

  const data = linkState.data;
  const link = data?.link ?? null;

  return (
    <ClerkUserProfilePage
      title={gt("Relay subscription")}
      description={gt(
        "Link a supported subscription for more remote connections: up to {pro} with Pro, {premier} with Premier.",
        {
          pro: POSEIDONCHAT_PLAN_TUNNEL_LIMITS.pro,
          premier: POSEIDONCHAT_PLAN_TUNNEL_LIMITS.premier,
        },
      )}
      action={
        <ClerkUserProfileRefreshButton
          disabled={pending !== null}
          isPending={linkState.isPending}
          onClick={usage.refresh}
        />
      }
    >
      {linkState.error ? (
        <div className="border-t py-3 text-xs" role="alert">
          <p className="font-medium text-destructive-foreground">
            <T>Could not load subscription link</T>
          </p>
          <p className="mt-0.5 text-muted-foreground">{linkState.error}</p>
        </div>
      ) : data === null ? null : !data.available ? (
        <p className="border-t py-4 text-xs text-muted-foreground">
          <T>This server has no subscription service configured.</T>
        </p>
      ) : (
        <ul className="border-t">
          <ClerkUserProfileRow icon={<MessageSquareIcon className="size-4" />}>
            <div className="flex items-start gap-4">
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-sm leading-4.5 font-medium text-foreground">
                  {link ? link.email : gt("Not linked")}
                </h3>
                <p className="mt-1 text-xs leading-4.5 text-muted-foreground">
                  {link ? (
                    planLabel(link)
                  ) : linkUrl ? (
                    <T>
                      Confirm on{" "}
                      <a
                        className="underline"
                        href={linkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        your subscription provider
                      </a>
                      , then select Refresh.
                    </T>
                  ) : (
                    gt("Confirm the link with your subscription provider.")
                  )}
                </p>
              </div>
              {link ? (
                <Button
                  size="sm"
                  variant="destructive-outline"
                  disabled={pending !== null}
                  onClick={() => void handleUnlink()}
                >
                  {pending === "unlink" ? gt("Unlinking…") : gt("Unlink")}
                </Button>
              ) : (
                <Button size="sm" disabled={pending !== null} onClick={() => void handleLink()}>
                  {pending === "link" ? gt("Opening…") : gt("Link subscription")}
                </Button>
              )}
            </div>
          </ClerkUserProfileRow>
          {usage.used !== null && usage.limit !== null ? (
            <li className="border-t py-4">
              <TunnelUsageMeter used={usage.used} limit={usage.limit} />
            </li>
          ) : null}
        </ul>
      )}
    </ClerkUserProfilePage>
  );
}

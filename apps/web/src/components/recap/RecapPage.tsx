import type { ScopedProjectRef } from "@poseidon/contracts";
import { scopedProjectKey } from "@poseidon/client-runtime/environment";
import { T, useGT, useLocale } from "gt-react";
import { type CSSProperties, type KeyboardEvent, useEffect, useState } from "react";

import { isElectron } from "../../env";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import { useProjects, useVisibleThreadShells } from "../../state/entities";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { recapMapNodes, recapStats, type RecapStats } from "./recapStats";

// How long one recap screen holds; the progress segment fills over the same time.
const SCENE_MS = 4500;

interface RecapScene {
  readonly key: string;
  readonly eyebrow: string;
  readonly big: string;
  readonly sub?: string;
}

/**
 * Plays what Poseidon found in the user's history one fact at a time, then shows every project
 * around the user. Opened after the first import and again from the command palette.
 */
export function RecapPage({
  onDone,
  onOpenProject,
  onOpenRoot,
}: {
  readonly onDone: () => void;
  readonly onOpenProject: (projectRef: ScopedProjectRef) => void;
  /** Starts a chat that belongs to no project; absent when this computer cannot host one. */
  readonly onOpenRoot?: (() => void) | undefined;
}) {
  const gt = useGT();
  const locale = useLocale();
  const stats = recapStats(useProjects(), useVisibleThreadShells());
  const scenes = recapScenes(stats, gt, locale);
  const [step, setStep] = useState(0);
  const onMap = step >= scenes.length;

  // oxlint-disable-next-line poseidon/no-unreasoned-state-sync -- a timer moves the recap to its next screen
  useEffect(() => {
    if (onMap) return;
    const timer = window.setTimeout(() => setStep(step + 1), SCENE_MS);
    return () => window.clearTimeout(timer);
  }, [onMap, step]);

  const onSceneKey = (event: KeyboardEvent) => {
    if (event.key === "ArrowLeft") setStep((current) => Math.max(0, current - 1));
    if (event.key === "ArrowRight") setStep((current) => current + 1);
    if (event.key === "Escape") setStep(scenes.length);
  };
  const scene = scenes[step];

  return (
    <SidebarInset
      {...workspaceAreaProps(
        "home",
        1,
        gt("Recap", { $context: "a summary of the user's history" }),
      )}
      role="main"
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        {isElectron ? <WorkspacePageHeader electron /> : null}
        {scene === undefined ? (
          <RecapMap
            stats={stats}
            onDone={onDone}
            onOpenProject={onOpenProject}
            onOpenRoot={onOpenRoot}
            onReplay={scenes.length > 0 ? () => setStep(0) : undefined}
          />
        ) : (
          <>
            <div aria-hidden className="mx-auto mt-5 flex w-full max-w-md gap-1.5 px-6">
              {scenes.map((entry, index) => (
                <span
                  key={entry.key}
                  className="h-0.5 flex-1 overflow-hidden rounded-full bg-border"
                >
                  {index < step ? <span className="block h-full bg-primary" /> : null}
                  {index === step ? (
                    <span
                      style={{ transitionDuration: `${SCENE_MS}ms` }}
                      className="block h-full w-full bg-primary transition-[width] ease-linear starting:w-0 motion-reduce:transition-none"
                    />
                  ) : null}
                </span>
              ))}
            </div>
            <button
              type="button"
              autoFocus
              aria-label={gt("Next", { $context: "button that goes to the next recap screen" })}
              className="flex min-h-0 flex-1 cursor-default items-center justify-center px-8 text-center outline-none"
              onClick={() => setStep((current) => current + 1)}
              onKeyDown={onSceneKey}
            >
              <span
                key={scene.key}
                aria-live="polite"
                className="block transition-[opacity,translate] duration-700 ease-out starting:translate-y-3 starting:opacity-0 motion-reduce:transition-none"
              >
                <span className="block text-base text-muted-foreground">{scene.eyebrow}</span>
                <span className="mt-4 block text-7xl leading-none font-semibold tracking-tighter text-foreground tabular-nums sm:text-9xl">
                  {scene.big}
                </span>
                {scene.sub === undefined ? null : (
                  <span className="mt-5 block text-lg text-muted-foreground">{scene.sub}</span>
                )}
              </span>
            </button>
            <div className="flex items-center justify-between px-6 pb-5">
              <span className="text-xs text-muted-foreground">
                <T>Click or press Space to go on</T>
              </span>
              <Button variant="ghost-muted" size="compact" onClick={() => setStep(scenes.length)}>
                <T>Skip</T>
              </Button>
            </div>
          </>
        )}
      </div>
    </SidebarInset>
  );
}

function recapScenes(
  stats: RecapStats,
  gt: ReturnType<typeof useGT>,
  locale: string,
): ReadonlyArray<RecapScene> {
  if (stats.chats === 0) return [];
  const dayFormat = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" });
  const chatsLabel = (count: number) =>
    gt("{count, plural, one {{count} chat} other {{count} chats}}", { count });
  const number = new Intl.NumberFormat(locale);
  const scenes: RecapScene[] = [];
  const since = stats.since === null ? null : new Date(stats.since);
  scenes.push({
    key: "chats",
    eyebrow:
      since === null || Number.isNaN(since.getTime())
        ? gt("Chats with your coding agents")
        : gt("Chats with your coding agents since {date}", { date: dayFormat.format(since) }),
    big: number.format(stats.chats),
  });
  const [biggest] = stats.projects;
  if (biggest !== undefined) {
    scenes.push({
      key: "projects",
      eyebrow: gt("Projects they belong to"),
      big: number.format(stats.projects.length),
    });
    if (stats.projects.length > 1) {
      scenes.push({
        key: "biggest",
        eyebrow: gt("Your biggest project"),
        big: biggest.title,
        sub: chatsLabel(biggest.chats),
      });
    }
  }
  if (stats.busiestDay !== null && stats.busiestDay.chats > 1) {
    const [year = 0, month = 1, day = 1] = stats.busiestDay.day.split("-").map(Number);
    scenes.push({
      key: "busiest",
      eyebrow: gt("Your busiest day"),
      big: dayFormat.format(new Date(year, month - 1, day)),
      sub: chatsLabel(stats.busiestDay.chats),
    });
  }
  if (stats.looseChats > 0) {
    scenes.push({
      key: "loose",
      eyebrow: gt(
        "{count, plural, one {{count} chat belongs to no project} other {{count} chats belong to no project}}",
        { count: stats.looseChats },
      ),
      big: gt("They stay with you"),
      sub: gt("At the centre of your map"),
    });
  }
  return scenes;
}

const NODE_DRIFT =
  "transition-[opacity,translate] duration-1800 ease-out starting:translate-x-(--recap-dx) starting:translate-y-(--recap-dy) starting:opacity-0 motion-reduce:transition-none";

function RecapMap({
  stats,
  onDone,
  onOpenProject,
  onOpenRoot,
  onReplay,
}: {
  readonly stats: RecapStats;
  readonly onDone: () => void;
  readonly onOpenProject: (projectRef: ScopedProjectRef) => void;
  readonly onOpenRoot: (() => void) | undefined;
  readonly onReplay: (() => void) | undefined;
}) {
  const gt = useGT();
  const { nodes, hidden } = recapMapNodes(stats.projects);
  const chatsLabel = (count: number) =>
    gt("{count, plural, one {{count} chat} other {{count} chats}}", { count });

  return (
    <div className="flex min-h-0 flex-1 flex-col px-6 pb-5">
      <div className="flex items-start justify-between gap-4 pt-4">
        <div>
          <h1 className="text-base font-semibold text-foreground">
            <T>Your map</T>
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {nodes.length === 0 ? (
              <T>Projects appear here once they have chats.</T>
            ) : (
              <T>Pick a project to start working in it.</T>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onReplay === undefined ? null : (
            <Button variant="ghost-muted" size="compact" onClick={onReplay}>
              <T>Play again</T>
            </Button>
          )}
          <Button size="compact" autoFocus onClick={onDone}>
            <T>Start working</T>
          </Button>
        </div>
      </div>
      <div className="relative mx-auto min-h-0 w-full max-w-5xl flex-1">
        <svg
          aria-hidden
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full text-border transition-opacity delay-1600 duration-1000 starting:opacity-0 motion-reduce:transition-none"
        >
          {nodes.map((node) => (
            <line
              key={scopedProjectKey(node.ref)}
              x1="50"
              y1="50"
              x2={node.x}
              y2={node.y}
              stroke="currentColor"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {nodes.map((node, index) => {
          const size = Math.min(56, 12 + Math.sqrt(node.chats) * 6);
          const drift = {
            "--recap-dx": `${(node.x - 50) * 0.9}vmin`,
            "--recap-dy": `${(node.y - 50) * 0.9}vmin`,
            transitionDelay: `${200 + index * 80}ms`,
          } as CSSProperties;
          return (
            <div
              key={scopedProjectKey(node.ref)}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${node.x}%`, top: `${node.y}%` }}
            >
              <button
                type="button"
                style={drift}
                className={`group flex max-w-36 flex-col items-center gap-1.5 rounded-lg p-1 outline-none ${NODE_DRIFT}`}
                onClick={() => onOpenProject(node.ref)}
              >
                <span
                  style={{ width: size, height: size }}
                  className="block rounded-full border border-muted-foreground/70 bg-accent transition-colors group-hover:border-primary group-hover:bg-primary group-focus-visible:border-primary group-focus-visible:bg-primary"
                />
                <span className="block max-w-full truncate text-xs text-muted-foreground group-hover:text-foreground group-focus-visible:text-foreground">
                  {node.title}
                </span>
                <span className="sr-only">{chatsLabel(node.chats)}</span>
              </button>
            </div>
          );
        })}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
          <button
            type="button"
            disabled={onOpenRoot === undefined}
            className="group flex flex-col items-center gap-2 rounded-lg p-1 outline-none transition-opacity duration-1000 starting:opacity-0 motion-reduce:transition-none"
            onClick={onOpenRoot}
          >
            <span className="block size-14 rounded-full bg-primary transition-transform group-hover:scale-110 group-focus-visible:scale-110 motion-reduce:transition-none" />
            <span className="sr-only">{gt("Start a chat that belongs to no project")}</span>
            <span className="block text-sm font-semibold text-foreground">
              <T context="the person using the app, shown at the centre of their map">You</T>
            </span>
            {stats.looseChats > 0 ? (
              <span className="block text-xs text-muted-foreground">
                {chatsLabel(stats.looseChats)}
              </span>
            ) : null}
          </button>
        </div>
      </div>
      {hidden > 0 ? (
        <p className="text-center text-xs text-muted-foreground">
          {gt(
            "{count, plural, one {{count} smaller project is in the sidebar.} other {{count} smaller projects are in the sidebar.}}",
            { count: hidden },
          )}
        </p>
      ) : null}
    </div>
  );
}

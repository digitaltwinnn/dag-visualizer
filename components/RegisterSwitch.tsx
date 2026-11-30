"use client";

import { useSyncExternalStore } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, type LucideIcon } from "lucide-react";
import { REGISTER_ICONS, SNAPSHOT_ICON as GLOBAL_ICON } from "@/components/icons";
import { REGISTER_NAMES, layerPhrase, registerLine } from "@/components/views";
import { REGISTER_LAYER } from "@/src/engine/domain/viewPolicy";
import { useFollowPaused, useRegisterScope } from "@/components/useRegisterScope";
import { netKeyOf } from "@/src/engine/domain/pickActions";
import { ledgerAnchor } from "@/src/data/network";
import { useFeedRead } from "@/components/useFeedRead";
import { useNowTick } from "@/components/useNowTick";
import { useSnapshotFeed } from "@/components/useSnapshotFeed";
import { POLL } from "@/src/engine/config";
import { blockSpanWord, countWord, metaSnapsInWindow, snapshotSpanWord } from "@/src/data/ledgerSpan";
import { windowBlocks } from "@/src/data/blockWindow";
import { dataBlocksInWindow, settledTicks } from "@/src/data/dataStats";
import { getBlockWindow, getPastWindow, onBlockWindow, onPastWindow } from "@/src/data/pastWindow";
import type { LedgerRegister } from "@/src/store/mode";
import { switchLedgerRegister } from "@/src/store/applyClickActions";
import { useStore } from "@/src/store/store";
import { VIEW_POLICIES } from "@/src/engine/domain/viewPolicy";
import { cn } from "@/lib/utils";
import { StateMark } from "@/components/state/StateAtoms";
import { useSceneYield } from "@/components/RailShade";
import { useBreakpoint } from "@/components/useBreakpoint";

// THE REGISTER SWITCH, ON THE SCENE (D3, user 2026-11-07 — option A of
// `.superpowers/brainstorm/521282-1794046091/content/register-switch-v2.html`: "a glass switch at the
// top of the scene"). Which register the Snapshots view reads — its metagraph snapshots, the
// transaction blocks on them, or the data blocks they carry (D6, three-way) — as ONE segmented control
// centred just under the command bar, each half carrying its own SPAN so the reader sees every range
// before choosing — since 2026-11-08 (user: "too much text … '8 mins' and some range icon? | is just
// text", design option A of four) as TWO GLYPHED READINGS and no divider: a clock before the bare span
// ("8 min", "16 h"; a pinned stretch "5 h, 2d ago", a read state in its words) and the register's own
// glyph before the bare count ("244", a floor "37+") — the name line says what is counted, the glyphs
// carry the units, and the accessible name keeps every word ("Transaction blocks, last 16 h, 55
// blocks"). The words are `src/data/ledgerSpan.ts`'s, the one home the explorer's foot reads too (its
// foot keeps "last"). It rode the explorer card's control band until D3; that band keeps only the
// measure tiles.
//
// A press goes through `switchLedgerRegister` (src/store/applyClickActions.ts), the one door: it
// releases what the register being left drew and the other cannot draw, then sets the field — the
// raw store setter releases nothing (`selectionBoundary.test.ts` holds every surface to it). The URL
// follows the field (`RouteSync`: /snapshots, /blocks, /data-blocks).
//
// Shown only where the view's row offers more than one register (`viewPolicy.registers`, convention
// 7), in the view's own order. It stands where the motion hint used to, so the hint drops by the
// switch block's height (`registerSwitchH`) beneath it (`MotionHint`). During a view transition the
// staging band gathers on the same line, so the switch waits out the choreography (`motionPhase`) and
// fades in with the room.
// The span halves read the two windows the bridges hold: the live buffer or a past window
// (`PastWindowBridge`), and the block window (`BlockWindowBridge`, which reads it from either register
// for this reason).

/** THE FLOW (user, 2026-11-29, option 3 of `register-switch`: "3 flow"). The layered face (2026-11-19)
 *  drew the protocol as a stack 100px tall over the scene; the flow keeps the same hierarchy as one
 *  line of what flows where — Data blocks → Metagraph snapshots → Global ← Transaction blocks — the
 *  Global snapshot drawn and never pressable (an unframed label: every register's subject lands in it). One line
 *  needs ~600px, which the desktop's scene band holds only from `FLOW_WIDE_PX`; narrower, and on the
 *  phone, it folds into two short rows, the Metagraph snapshots' own ↓ into Global between them. */
const FLOW_WIDE_PX = 1500;
const FLOW_ROW_H = 40;
const FLOW_FOLD_H = 78;
/** Is the flow on one line? One read for the switch and the motion hint under it. */
export function useFlowWide(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const q = window.matchMedia(`(min-width: ${FLOW_WIDE_PX}px)`);
      q.addEventListener("change", cb);
      return () => q.removeEventListener("change", cb);
    },
    () => window.matchMedia(`(min-width: ${FLOW_WIDE_PX}px)`).matches,
    () => true,
  );
}
/** The switch block's whole height; the register's sentence is the caption at the scene's bottom
 *  (`#register-caption`). The one number the motion hint's drop reads, and what `#register-switch`
 *  measures, so the callout's free band starts under it. */
export function registerSwitchH(wide: boolean): number {
  return wide ? FLOW_ROW_H : FLOW_FOLD_H;
}
/** Where each register stands in the folded flow's grid (three columns: name, arrow, name). */
const FOLD_AREA: Readonly<Record<LedgerRegister, string>> = { data: "d", snapshots: "s", blocks: "b" };
/** The flow's reading order, whatever order the view lists its registers in. */
const FLOW_ORDER: readonly LedgerRegister[] = ["data", "snapshots", "blocks"];

/** THE GROUND every register's subject lands in: drawn, never pressed — a LABEL, not a chip (user,
 *  2026-11-30: "its not very clear that the 'global snapshot' element is inactive"). It was a dashed
 *  chip, and a dashed box is this app's ghost slot, the card you click to open; beside unframed register
 *  chips it read as the one control. Now the registers carry the frame and this carries none: its name
 *  in the muted ink at the regular weight, the arrows pointing into it. */
function GlobalMark({ wide }: { wide: boolean }) {
  return (
    <span
      style={wide ? undefined : { gridArea: "g" }}
      className="flex h-full max-h-8 items-center gap-1.5 px-1 text-body max-[700px]:text-label text-muted-foreground leading-none whitespace-nowrap select-none cursor-default"
    >
      <GLOBAL_ICON aria-hidden className="size-3.5 flex-none max-[399px]:hidden" />
      Global snapshot
    </span>
  );
}

export default function RegisterSwitch() {
  const mode = useStore((s) => s.mode);
  const registers = VIEW_POLICIES[mode].registers;
  const on = registers.length > 1;
  useFeedRead(["global", "api-blocks", "exact", "metasnaps"], "RegisterSwitch", on); // the data-block count reads the exact reads, a network's snapshot count the anchor index
  const register = useStore((s) => s.ledgerRegister);
  const phone = useBreakpoint() === "phone";
  const wide = useFlowWide() && !phone;
  // The line under the face speaks for the filter (user, 2026-11-19). A register the filtered network
  // makes no subject for (`registerRuns`: DED runs no cL1, UP no dL1) is INACTIVE (user, 2026-11-29:
  // "transaction blocks says 'n/a' but it's still clickable, make it inactive" — reversing the same
  // day's 2026-11-19 ruling that kept it pressable): dimmed and not pressable, its accessible name
  // saying which layer the network lacks. A filter never moves the register, so one ALREADY open when
  // the filter lands stays lit, and the caption, band and explorer say why.
  const { scope: lineScope, runs } = useRegisterScope("RegisterSwitch");
  // The lit register's follow is N/A where the network runs no such layer (`useFollowPaused`): its
  // half's state mark says "n/a", never live.
  const paused = useFollowPaused("RegisterSwitch");
  // Not pressable where the filtered network makes no subject — unless it is the register open.
  const inactive = (r: LedgerRegister) => r !== register && !runs(r);
  const filter = useStore((s) => s.filter);
  // THE LIT HALF SAYS LIVE OR PINNED (user, 2026-11-07, design round option 2 "with the 'live' text
  // also"): one live mode per view, read per register — the newest global (and the filtered
  // network's newest snapshot) in Metagraph snapshots and Data blocks, the newest block (and its
  // global) in Transaction blocks — so the register's own half wears the state mark the card heads
  // wear (`StateMark`: the live dot and its word, or the pin alone), as the third column of its readings row (2026-11-09; it ended the name line before).
  const following = useStore((s) => s.following);
  const phase = useStore((s) => s.motionPhase);
  const pastStatus = useStore((s) => s.pastWindow?.status ?? null);
  const blockStatus = useStore((s) => s.blockWindowStatus);
  const snapshotExact = useStore((s) => s.snapshotExact);
  const exactMiss = useStore((s) => s.exactMiss);
  const { snaps } = useSnapshotFeed(POLL.maxSnapshots, on);
  const past = useSyncExternalStore(onPastWindow, getPastWindow, () => null);
  const blocks = useSyncExternalStore(onBlockWindow, getBlockWindow, () => null);
  // The live block window's span runs to NOW (its silence since the newest block tick is part of it).
  const now = useNowTick(30_000);
  // IT STEPS BACK WITH THE BAND WHILE THE HAND IS ON THE CAMERA (user, 2026-11-09: "when we drag
  // the view, also dim the new view-mode control"): the one read (`useSceneYield`) at the band's own
  // level and away tempo. Every tier, as the band: it floats over the scene the drag is turning.
  // (Above the `!on` return: a hook after it would change the hook order when the view switches.)
  const yielding = useSceneYield();
  // SCENE MODE TAKES IT WITH THE BAR (user, 2026-11-09: "yes"): a register is a setting of the view,
  // and the view switch it belongs beside leaves with the bar, so the scene stands alone with the one
  // toggle back. It slides out through the top on the bar's own tempos (0.3s away, 0.18s back).
  const sceneOnly = useStore((s) => s.railsHidden);
  if (!on) return null;

  // The Data blocks register reads the Metagraph snapshots register's own source (the live buffer or
  // a past window), so its span is the same words.
  const snapshotSpan = snapshotSpanWord({ pastStatus, past: past?.globalSnapshots ?? null, live: [...snaps].reverse(), nowMs: now });
  const span: Record<LedgerRegister, string> = {
    snapshots: snapshotSpan,
    blocks: blockSpanWord({ status: blockStatus, globals: blocks?.globalSnapshots ?? [], nowMs: now, around: blocks ? blocks.around : undefined }),
    data: snapshotSpan,
  };
  // THE LIT TILE'S ACCESSIBLE NAME keeps the readings the face no longer draws — each register's own
  // subject counted under the filter, the explorer foot's own figures (`metaSnapsInWindow`).
  const sourceTicks = past ? past.globalSnapshots : [...snaps].reverse();
  const reading = pastStatus === "loading" || pastStatus === "failed";
  const inScope = (metaId: string): boolean => filter === "all" || netKeyOf(metaId) === filter;
  const metaSnaps = metaSnapsInWindow(sourceTicks, filter, (ts) => ledgerAnchor(ts)?.metaCounts, inScope);
  // The settled window, as the band and the explorer foot count it: a read in flight is arriving.
  const data = dataBlocksInWindow(settledTicks(sourceTicks, snapshotExact, exactMiss), snapshotExact, inScope);
  const blockCount = blockStatus?.status === "ready" && blocks?.globalSnapshots.length ? windowBlocks(blocks).length : null;
  const count: Record<LedgerRegister, string | null> = {
    snapshots: reading ? null : countWord(metaSnaps.count, "snapshot", metaSnaps.floor),
    blocks: countWord(blockCount, "block"),
    data: reading ? null : countWord(data.count, "data block", data.read < data.total),
  };
  const spoken = (r: LedgerRegister): string =>
    !runs(r) ? `no ${layerPhrase(REGISTER_LAYER[r] ?? "dl1")}` : count[r] ? `${span[r]}, ${count[r]}` : span[r];
  // The scene's glass (`SCENE_GLASS`'s ground and blur), as a control — both presentations wear it.
  const FRAME = "rounded-lg border border-border bg-[var(--panel-solid)] backdrop-blur-[8px]";

  // THE CAPTION'S VISIBILITY follows the switch's own (the transition, a drag, scene mode).
  const away = cn(
    "transition-[opacity,translate] duration-200 data-[on='0']:opacity-0 data-[on='0']:pointer-events-none motion-reduce:transition-none",
    yielding && "opacity-40 duration-300",
  );

  return (
    <>
    <div
      // A marker contract: the callout's free band starts under it (`ChromeBounds.sceneTop`).
      id="register-switch"
      data-on={phase ? "0" : "1"}
      style={{ top: "calc(var(--rail-top) + var(--topbar-extra, 0px))", height: registerSwitchH(wide) }}
      className={cn(
        "absolute left-1/2 z-[5] -translate-x-1/2 w-max",
        away,
        sceneOnly && "-translate-y-[calc(100%+var(--rail-top)+var(--topbar-extra,0px))] opacity-0 pointer-events-none duration-300 ease-[ease]",
      )}
    >
      {/* THE FLOW: one line, or folded into two rows (`useFlowWide`). Each register is a pressable
          chip in the protocol's reading order; the arrows and the Global snapshot are drawn, never
          pressed. The lit chip wears the register's follow state (`StateMark`), as the tiles did. */}
      <div
        role="group"
        aria-label="Register"
        style={{ height: registerSwitchH(wide), ...(wide ? {} : { gridTemplateAreas: '"d a1 s" ". . v" "b a2 g"', gridTemplateRows: "1fr 16px 1fr" }) }}
        // Folded, the two name columns may shrink (a 360px phone): each chip then truncates its name.
        className={cn(wide ? "flex items-center gap-1.5" : "grid grid-cols-[minmax(0,auto)_auto_minmax(0,auto)] items-center gap-x-1.5 max-w-[calc(100vw-24px)]", "px-1.5 py-1", FRAME)}
      >
        {FLOW_ORDER.filter((r) => registers.includes(r)).map((r) => {
          const Icon = REGISTER_ICONS[r];
          const chip = (
            <button
              key={r}
              type="button"
              aria-pressed={register === r}
              disabled={inactive(r)}
              onClick={() => switchLedgerRegister(r)}
              style={wide ? undefined : { gridArea: FOLD_AREA[r] }}
              className={cn(
                // FRAMED = PRESSABLE (user, 2026-11-30): every register chip wears a hairline at rest, so
                // the three read as one control species and the unframed Global snapshot as a label.
                "group flex min-w-0 h-full max-h-8 items-center gap-1.5 rounded-md px-2.5 max-[700px]:px-1.5 cursor-pointer border border-border",
                "text-body max-[700px]:text-label font-semibold leading-none whitespace-nowrap",
                "bg-transparent text-muted-foreground enabled:hover:text-foreground enabled:hover:bg-wash-soft",
                "disabled:cursor-default disabled:opacity-40",
                "aria-pressed:bg-[var(--sel-bg)] aria-pressed:text-primary-ink aria-pressed:hover:bg-[var(--sel-bg)] aria-pressed:border-[color-mix(in_oklch,var(--primary)_45%,transparent)]",
                "focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--primary)] focus-visible:outline-offset-[-2px]",
              )}
            >
              {/* Under 400px wide the glyphs go so every name stays whole (user, 2026-11-19: on the phone
                  names "may wrap, never shortened"; measured 2026-11-29 at 360px). */}
              <Icon aria-hidden className="size-3.5 flex-none group-aria-pressed:text-primary max-[399px]:hidden" />
              <span className="min-w-0 truncate">{REGISTER_NAMES[r]}</span>
              {/* THE STATE MARK'S ROOM IS HELD ON EVERY CHIP (review, 2026-11-29): the chips are sized by
                  their content, so a mark on the lit chip alone shifted the others at every press. The
                  mark is the bare dot (its word for a screen reader), and the unlit chips keep its room
                  empty. */}
              <StateMark following={following} na={paused} bare className={cn("font-normal leading-none flex-none", register !== r && "invisible")} />
              {register === r && <span className="sr-only">, {spoken(r)}</span>}
              {inactive(r) && REGISTER_LAYER[r] && <span className="sr-only">, no {layerPhrase(REGISTER_LAYER[r]!)} under this filter</span>}
            </button>
          );
          // The arrow after a chip: data → snapshots → Global ← blocks (one line), or data → snapshots
          // and blocks → Global with the ↓ from snapshots to Global (folded).
          // A drawn arrow (lucide), not a text glyph: the glyphs set at the label size read as specks
          // (user, 2026-11-29: "make the -> and <- arrows look better, they are tiny now").
          const arrow = (Glyph: LucideIcon, area: string, key: string) => (
            <Glyph key={key} aria-hidden strokeWidth={2} style={wide ? undefined : { gridArea: area }} className="justify-self-center size-4 flex-none text-muted-foreground" />
          );
          if (wide) {
            if (r === "data") return [chip, arrow(ArrowRight, "", "a-d")];
            if (r === "snapshots") return [chip, arrow(ArrowRight, "", "a-s"), <GlobalMark key="g" wide />, arrow(ArrowLeft, "", "a-b")];
            return chip;
          }
          if (r === "data") return [chip, arrow(ArrowRight, "a1", "a-d")];
          if (r === "snapshots") return [chip, arrow(ArrowDown, "v", "a-s")];
          return [chip, arrow(ArrowRight, "a2", "a-b"), <GlobalMark key="g" wide={false} />];
        })}
      </div>

    </div>

    {/* THE CAPTION (layout option 3): the register's sentence (`registerLine`) moved off the top to the
        scene's bottom, just above the vitals band (the dock on the phone), a caption under the picture.
        A marker contract like the switch's: the callout's free band ends above it
        (`ChromeBounds.captionTop`). */}
    <p
      id="register-caption"
      data-on={phase ? "0" : "1"}
      className={cn(
        "absolute left-1/2 z-[5] -translate-x-1/2 m-0 pointer-events-none select-none",
        "bottom-[calc(var(--bottom-reserve,0px)+8px)] max-[700px]:bottom-[calc(var(--phone-dock-h,0px)+10px)]",
        "rounded-full px-3.5 py-1.5 max-[700px]:rounded-xl bg-[color-mix(in_oklch,var(--background)_82%,transparent)] backdrop-blur-[6px]",
        "text-center text-label text-muted-foreground leading-snug whitespace-nowrap",
        "max-[700px]:w-[min(340px,calc(100vw-32px))] max-[700px]:whitespace-normal max-[700px]:text-balance",
        away,
        sceneOnly && "opacity-0",
      )}
    >
      {registerLine(register, lineScope, runs(register))}
    </p>
    </>
  );
}

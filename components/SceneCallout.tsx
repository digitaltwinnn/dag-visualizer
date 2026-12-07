"use client";

// The SUBJECT CALLOUT (user, 2026-08-15) — a scene-anchored label naming the committed subject in
// the 3D view itself: an Instrument-Glass mini-panel tied to the subject's rendered position by a
// dashed leader ending in a small identity-hued ring, the same leader language as the ledger's
// ordinal labels. It is a LABEL, not a control (`pointer-events-none` — the subject's controls are
// the rail cards; no ×, by decision: dismissal is the selection's own), and it carries the
// CardHead register at tooltip scale: eyebrow slot noun, title, hued aside, the head hairline,
// one muted lead line with the cards' own RoleChips.
//
// SPLIT OF LABOUR (the spike's conclusion, and the user's own instinct — "furniture can be regular
// threejs object text, subjects more 2d/3d html type of content"): FURNITURE labels are in-scene
// canvas-texture meshes (`makeEdgeLabel` — they bloom on the scene lane and ride shader fades);
// the SUBJECT callout is real HUD DOM, composited crisp over the bloom pass, so it can reuse the
// HUD's tokens and grammar directly. CSS2DRenderer was evaluated and declined: the node chips are
// InstancedMesh instances (nothing to parent a CSS2DObject to), so the per-frame anchor resolution
// must exist in the Engine either way — the renderer would only replace the final projection while
// adding its own overlay container, render pass and a React-portal handshake.
//
// OWNERSHIP: React owns this DOM and its content (from committed store state); the ENGINE owns its
// per-frame placement — `CalloutSync.sync()` projects the subject's rendered anchor and writes
// `transform` + `data-on` straight to `#callout` (the Tooltip discipline: position never triggers
// a React render). `#callout` is therefore a marker contract (CLAUDE.md table) — the wrapper is a
// 0-size ANCHOR at the projected point, and everything inside is laid out relative to it, so the
// engine writes exactly one transform and one flag.
//
// PER-VIEW SUBJECTS (`viewPolicy.callout` gates; the Engine's anchor resolvers mirror this
// table, and `components/calloutBoundary.test.ts` pins the mirroring contracts):
// - THE BOX LEADS everywhere (user, 2026-08-15): the boxed card's rung is preferred when its
//   model and anchor resolve, falling through to the view's default order below — the box is
//   the subject, exactly as the camera answers it (`store.boxedCard`, published by Inspector).
// - hyper: the committed NODE's own bead, else the network's hub or the DAG core. `unlisted`
//   has no anchor — honest absence, no callout.
// - geo: node (its own chip in the stack) > provider cohort > country > the committed NETWORK,
//   anchored on its arc of the base ring under the globe (2026-10-24 — a filtered fleet is
//   spread across the globe, so no surface point stands for it; the ring does).
// - ledger: the pinned metagraph snapshot's own tile (rewind included), else the committed
//   global tick's byte-bar lead.
// - supply: the BOXED card's subject and no other (user, 2026-12-04) — a container on its liquid
//   tank, a group of holders over its liquid tanks, Input and output on the deck; the Supply card
//   has none. The label writes `plant|<id>` to `data-subject` and CalloutSync anchors exactly that.
import { viewNetwork } from "@/src/engine/domain/viewNetwork";
import { useState, type CSSProperties, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useStore } from "@/src/store/store";
import { VIEW_POLICIES, readsBlockWindow, registerOf } from "@/src/engine/domain/viewPolicy";
import { blockReadOf } from "@/src/data/blockReads";
import { getBlockWindow, onBlockWindow } from "@/src/data/pastWindow";
import { REGISTER_MEASURES, dataUpdatesOf } from "@/src/data/ledgerMeasure";
import { carriesData } from "@/src/engine/domain/dataMark";
import { calloutSubject, plantCalloutSubject, type CalloutSubject } from "@/src/engine/domain/calloutSubjects";
import { REGISTER_ICONS } from "@/components/icons";
import { UNLISTED_ID } from "@/src/data/unlistedId";
import { blockLead } from "@/components/inspector/blockLead";
import { identityHudCss } from "@/src/palette/identity";
import { displayNetwork } from "@/src/data/unlisted";
import { coLocatedNetworks, filterAccent, isAnchorSettling, ledgerAnchor, metagraphById } from "@/src/data/network";
import { fmtKB, fmtShareKB, midHash, shortBlockHash } from "@/src/util/format";
import { iconForPick } from "@/components/icons";
import { SceneMark, type SceneMarkSpec } from "@/components/SceneMark";
import Odometer from "@/components/Odometer";
import { netKeyOf } from "@/src/engine/domain/pickActions";
import { NODE_ID_GLYPHS } from "@/components/explorer/nodeRow";
import { nodeName, useNodeNames } from "@/components/useNodeNames";
import { SCENE_GLASS } from "@/components/selection";
import { QualifierChip, RoleChips, TickerChip } from "@/components/inspector/parts";
// The lead line's codes come from the composition vocabulary's ONE home, rendered by the cards'
// own RoleChips (user, 2026-08-15: "look at my cards — square pills").
import { layerCodesOf } from "@/src/data/composition";
import { useNowTick } from "@/components/useNowTick";
import { useMinHold } from "@/components/useMinHold";
import { useBreakpoint } from "@/components/useBreakpoint";
import { relativeAge } from "@/src/util/relativeAge";
import { CALLOUT_OFF_X, CALLOUT_OFF_Y, CALLOUT_LEG_INSET, CALLOUT_NAME_GAP, CALLOUT_HANG_K, CALLOUT_W, CALLOUT_H } from "@/src/engine/domain/calloutPlacement";
import type { GeoInfo } from "@/src/data/types";
import LiveDot from "@/components/LiveDot";
import { PinnedMark, Resolving } from "@/components/state/StateAtoms";
import { IDENT_INK } from "@/components/identInk";
import { ledgerNetwork } from "@/src/engine/domain/tickNet";
import { useFeedRead } from "@/components/useFeedRead";
import { useFollowPaused } from "@/components/useRegisterScope";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { iconForPlant } from "@/components/icons";
import { UNOWNED_HUE } from "@/src/data/hoverSubject";
import { plantFigure } from "@/src/data/plantFigures";
import { plantKind, plantName } from "@/src/data/plantNames";
import { tankReadings } from "@/src/data/supplyStocks";
import { burnedOf, inflationPercent, netInflation, secondsPerEpoch, windowAmount } from "@/src/data/supplyWindow";
import { compactDag } from "@/src/util/format";
import { holderOf } from "@/src/engine/domain/plantLayout";

// The panel's standoff from the anchor lives in `src/engine/domain/calloutPlacement.ts`, with the
// reach thresholds derived from it and the placement rules that read them. It used to be a local
// pair here plus two derived constants in `CalloutSync`, under a comment asking the next
// reader to "change all four together" — one concern, so now one home. The leader below spans
// exactly this diagonal, so the three pieces (ring, line, panel corner) stay attached by
// construction.
//
// The standoff is longer than the panel is TALL (user, 2026-08-18 — "the call-out card sits on the
// actual selection instead of at the end of the connecting line"). At the original 62/92 the tie was
// ~111px against an ~82px panel, so the card landed inside its own subject's neighbourhood — in
// hyper, squarely on the validator shells the selected bead sits on — and the leader read as a stub
// under it rather than as the thing the card hangs from.


// What the panel says — one model, filled per view/rung so the JSX below stays single-sourced.
// `aside.hue` absent = muted (the country card's ISO-code rule: a place carries no identity);
// `aside.live` prepends the beating live dot (the global card's aside state, mirrored).
interface CalloutModel {
  /** The title is an id (a node's), set in the mono register ids wear everywhere else. */
  titleMono?: boolean;
  /** The PANEL's subject: a change re-rolls its words (a live subject keys by its lane, so a
   *  heartbeat does not). */
  key: string;
  /** The ANCHOR's subject, exactly — the live block's hash, the live snapshot's ordinal — written to
   *  `data-subject`; a change glides the standing label to it (`CalloutSync`, 2026-11-09). Absent:
   *  the key. */
  at?: string;
  /** THE SNAPSHOTS VIEW'S SUBJECT KIND (`calloutSubject`'s answer), written to `data-kind`: the anchor
   *  the Engine reads, so the label and the point it hangs on are ONE decision (user, 2026-11-09: the
   *  global snapshot's label "attached … to the metagraph snapshot … should never happen"). */
  kind?: Exclude<CalloutSubject, null>;
  eyebrow: string;
  title: string;
  /** `chip` is a second, separate fact beside the state — an age — never a clause after a dot. */
  aside?: { text: string; hue?: string; live?: boolean; pinned?: boolean; chip?: string };
  ring: string;
  /** THE MARK THE SUBJECT'S CARD WEARS before its title (user, 2026-10-03 — suggestion 4 of
   *  `docs/superpowers/design/2026-10-03-callout-cards`): the cube, the stacked cubes, the globe,
   *  the pin, the server — or a network's logo. A label and its card were tied only by reading
   *  both; with the same mark they pair at a glance. Same glyph home (`iconForPick`), same hue
   *  rule as the card head: a kind mark takes the filter's accent, a subject's own mark its hue. */
  mark?: SceneMarkSpec;
  /** NETWORK TAGS at the title row's right edge, one ticker chip per network the subject runs
   *  on — a node's own network, then every other network on the same machine as an equal tag
   *  (user, 2026-11-03: "don't say +DAG (for UP) but just show both as tags"). */
  tags?: { text: string; hue: string }[];
  /** Words on the left (`ident` in its identity hue, then `text`), tags on the right (user,
   *  2026-11-03: "right align the tags"). */
  lead?: {
    ident?: { text: string; hue: string };
    text?: string;
    codes?: string[];
    /** A second measure of the same subject, on the right — a size beside a count. */
    chip?: string;
    /** TWO PEERS, said alike (user, 2026-12-07: the Inflation callout "must treat 'issued' the same as
     *  'removed' … better to use a | type of separator"): words, a muted bar, words — never a chip for
     *  the second, which would rank it as a qualifier of the first. */
    then?: string;
    /** THE READ IS IN FLIGHT (user, 2026-11-09: "instead of 'reading' in text can't we use the visual
     *  cue?"): the line draws the app's acquiring atom, `NodeStars`, where its words will land. */
    pending?: boolean;
    /** The held cue's fade-out (`useMinHold`), as the card's. */
    pendingFading?: boolean;
  };
}
type Model = CalloutModel;

// THE LEADER'S STRENGTH IS PER GROUND (user, 2026-10-03: "the callout line is not very easy to
// see in light mode"). The bare accent at 0.55 is a glow on the dark ground and a pale thread on
// paper, where nothing blooms and the page is its own bright field — the History tether's
// finding the same week (`TrendTether`), and the same answer: on paper the line takes the
// accent's INK (`--primary-ink`) at 0.85; dark keeps what it had. `light-dark()` resolves
// colours only, so the alpha rides the colour rather than `strokeOpacity`.
const LEADER_STROKE = {
  stroke: "light-dark(color-mix(in oklch, var(--primary-ink) 85%, transparent), color-mix(in oklch, var(--primary) 55%, transparent))",
} as const;

const geoOf = (p: { kind: string }): GeoInfo | undefined =>
  "geo" in p ? (p as { geo?: GeoInfo }).geo : undefined;


/** The callout PANEL alone — the eyebrow / title+aside / lead grammar on SCENE_GLASS, placed by
 *  the Engine-anchored `.co-panel`. */
function CalloutPanel({ m, className, onDismiss }: { m: CalloutModel; className?: string; onDismiss?: () => void }) {
  return (
    // KEYED BY THE SUBJECT'S KIND, not the subject (user, 2026-11-09: "use the odometer on the callout
    // headers, for example global snapshot #"): a new subject of the same kind — a live tick, a pager
    // step — keeps the panel and rolls its title on the odometer; a new KIND (a global to a block)
    // still rolls the whole panel in.
    // THE ONE SIZE (`CALLOUT_W` / `CALLOUT_H`, 2026-11-09): a fixed box, so no reading — an age
    // ticking down, a size chip arriving — can resize the label; a line too long for it truncates.
    <div
      key={m.eyebrow}
      className={cn(
        "roll-in whitespace-nowrap flex flex-col overflow-hidden w-(--co-w) h-(--co-h)",
        SCENE_GLASS,
        className,
      )}
    >
      {/* The identity EDGE SPINE (user, 2026-08-15 — "the rails/hairline effect on the left
          side, attached", then "let it fade into the corners"): the sheets' single-identity-
          cue language at callout scale, as the shared `.edge-spine` recipe (globals.css) — a
          corner-wrapping hue border under a fixed-length fade, so on a panel this short the
          tips spend themselves in the corner curves rather than stopping abruptly. The
          leader flows into its lower run-off. Static and subtle: a resting identity cue. */}
      <span aria-hidden className="edge-spine opacity-70" style={{ ["--spine" as string]: m.ring }} />
      {/* The card eyebrow's own ink (CardHead: EYEBROW + text-primary-ink), not a muted caption —
          this is the same slot noun the rail card wears (user, 2026-08-15). It follows the card
          to the accent's INK (2026-10-02): the bare accent measured 4.2:1 here on paper. */}
      {/* THE × RIDES THE EYEBROW ROW (user, 2026-10-09: "on the same row as its header, make space
          for content to go to the right side of the card"). It stood absolute at the top-right with
          a 36px reserve down the whole panel, so the title row and the lead ended short of the
          edge. Now the eyebrow and the × share one row — the button's box overhangs the 12px line
          by 6px each way into the glass's own 8px padding, so the row keeps its height — and the
          rows beneath run the panel's full width.
          THE ×'s RULE (user, 2026-10-04: "put the callout x button at the top right", then
          "always"): hides this label for its view until that view's subject changes. The one
          control on a pointer-inert label, so it opts back into the pointer; out of the tab order
          because the label is aria-hidden — it mirrors the card, which keyboard and screen-reader
          users have whole. A thumb-sized hit area around a quiet glyph. */}
      <div className="flex items-center justify-between gap-3 mb-1.5">
        <div className="text-label font-bold tracking-[0.1em] uppercase leading-none text-primary-ink">{m.eyebrow}</div>
        {onDismiss && (
          <button
            type="button"
            tabIndex={-1}
            onClick={onDismiss}
            // Live only while the label is ON: a faded-out label keeps its place on screen, and an
            // invisible × there would swallow a click on the scene (review, 2026-10-04).
            className="pointer-events-auto [[data-on='0']_&]:pointer-events-none relative -my-1.5 -mr-1.5 flex size-6 flex-none items-center justify-center rounded-md text-muted-foreground hover:bg-wash-hover hover:text-foreground after:absolute after:-inset-2 after:content-['']"
          >
            <X aria-hidden className="size-3.5 touch:size-[18px]" />
          </button>
        )}
      </div>
      {/* No identity dot here (user, 2026-08-15): the hued aside already carries the identity
          on this row, and the anchor ring is the subject mark at the scene end of the tie. */}
      <div className="flex items-center gap-[7px]">
        {m.mark && <SceneMark mark={m.mark} />}
        <Odometer text={m.title} className={cn("min-w-0 text-body font-semibold text-foreground tabular-nums", m.titleMono && "font-mono")} />
        {/* A hued aside is a TICKER beside a title, so it is the card head's own chip
            (`TickerChip`, 2026-10-02); the un-hued one is a state line and stays text. Both sit
            at the row's right edge (user, 2026-11-03: "right align the tags (pinned, network,
            age, etc) those are in the header"). */}
        {m.aside && m.aside.hue ? (
          // The ticker, then the follow state LAST — the global label's order, so both snapshot
          // labels end on the same element: the live dot and its word, or the pin (user, 2026-11-03).
          <span className="ml-auto pl-3 inline-flex items-center gap-1.5">
            <TickerChip text={m.aside.text} hue={m.aside.hue} />
            {m.aside.live && (
              <span className="inline-flex items-center gap-1.5 text-label text-muted-foreground">
                <LiveDot />
                live
              </span>
            )}
            {m.aside.pinned && <PinnedMark />}
          </span>
        ) : m.aside ? (
          // Age, then state — the order the card's own head reads (2026-10-03).
          <span className="ml-auto pl-3 inline-flex items-center gap-1.5 text-label text-muted-foreground">
            {/* A FIXED FLOOR UNDER THE AGE (user, 2026-11-09: "avoid that the width jumps when 10s goes to
                1s when new data arrived"): two digits, the unit and " ago" at tabular width, so the
                panel holds its size as the age ticks and resets. */}
            {m.aside.chip && <QualifierChip className="mr-0.5 tabular-nums min-w-[calc(7ch+12px)] justify-center">{m.aside.chip}</QualifierChip>}
            {m.aside.live && <LiveDot />}
            {m.aside.pinned && <PinnedMark />}
            {m.aside.text}
          </span>
        ) : null}
        {m.tags && m.tags.length > 0 && (
          <span className="ml-auto pl-3 inline-flex items-center gap-1.5">
            {m.tags.map((t) => (
              <TickerChip key={t.text} text={t.text} hue={t.hue} />
            ))}
          </span>
        )}
      </div>
      {/* The card grammar's HEAD HAIRLINE at callout scale (user, 2026-08-15 — "cards have an
          underline between header and the rest"): it divides the HEAD (eyebrow + title, whose
          own separation stays colour-only, as in the cards) from the body, and it only exists
          where there IS a body to divide — a lead-less callout stays ruleless, the same gate
          CardHead applies when collapsed. Inside the padded box, so it shares the content
          edge like every resting division. */}
      {m.lead && (
        // TABULAR, with a floor under the size (2026-11-09, the age chip's rule): the live lead's count
        // and size change every tick, and proportional digits nudged the panel's width with them.
        <div className="mt-1.5 pt-1.5 border-t border-border flex items-center gap-1.5 text-label text-muted-foreground tabular-nums">
          {m.lead.ident && (
            <span className={cn("font-bold", IDENT_INK)} style={{ color: m.lead.ident.hue }}>
              {m.lead.ident.text}
            </span>
          )}
          {/* The read in flight: the shared atom, one text line tall (2026-11-09). */}
          {m.lead.pending && <Resolving className={cn(m.lead.pendingFading && "animate-hold-fade-out motion-reduce:animate-none")} />}
          {m.lead.text && <span className="min-w-0 truncate">{m.lead.text}</span>}
          {m.lead.then && (
            <>
              <span aria-hidden className="text-border">|</span>
              <span className="min-w-0 truncate">{m.lead.then}</span>
            </>
          )}
          {(!!m.lead.codes?.length || !!m.lead.chip) && <span className="flex-1 min-w-3" />}
          {m.lead.codes && m.lead.codes.length > 0 && <RoleChips codes={m.lead.codes} />}
          {m.lead.chip && <QualifierChip className="tabular-nums min-w-[calc(6ch+12px)] justify-center">{m.lead.chip}</QualifierChip>}
        </div>
      )}
    </div>
  );
}

export default function SceneCallout() {
  const mode = useStore((s) => s.mode);
  const filter = useStore(viewNetwork);
  const section = useStore((s) => s.section);
  const metaList = useStore((s) => s.metaList);
  // Re-render when an old pin's window lands: the global label's share reads it (`ledgerSource`).
  useStore((s) => s.pastWindow?.status);
  const inspect = useStore((s) => s.inspect);
  const cohort = useStore((s) => s.cohort);
  const country = useStore((s) => s.country);
  const selNodes = useStore((s) => s.selNodes);
  const metaSnap = useStore((s) => s.metaSnap);
  const snap = useStore((s) => s.snap);
  const tickNet = useStore((s) => s.tickNet);
  const exact = useStore((s) => (s.snap ? s.snapshotExact[s.snap.data.ordinal] : undefined));
  const exactMissed = useStore((s) => (s.snap ? s.exactMiss[s.snap.data.ordinal] != null : false));
  // THE CARD'S HOLD (user, 2026-11-09: "the card holds the cue about a second longer than the callout
  // — apply the same rule"): the tick's read in flight shows its `Resolving` cue for one calm cycle
  // even when the read lands sooner, then fades — `useMinHold`, the Global card's own (AnchoredTags).
  const resolveHold = useMinHold(snap != null && exact == null && !exactMissed);
  // A read that failed stops resolving and says so, as the card's lead does ("Read failed").
  const resolving = (exact == null && !exactMissed) || resolveHold.show;
  const following = useStore((s) => s.following);
  const liveFeed = useStore((s) => s.live);
  // A PAUSED FOLLOW (the register makes no subject under the filter) is neither live nor a missing
  // feed: the label says "n/a", as the card's follow control does (`useFollowPaused`).
  const paused = useFollowPaused("SceneCallout");
  const liveAside = (chip: string | undefined) =>
    paused ? { text: "n/a", chip } : liveFeed ? { text: "live", live: true, chip } : { text: "no signal" };
  // THE BLOCKS REGISTER'S SUBJECT (D3): the Block card's — the live newest block or the pinned one.
  const inBlocks = useStore((s) => readsBlockWindow(registerOf(s.mode, s.ledgerRegister)));
  // THE SNAPSHOT'S LABEL SPEAKS THE REGISTER'S SUBJECT (user, 2026-11-07: "snapshot anchor should
  // show information related to the sub-view"): in Data blocks the data blocks it carried and their
  // updates, from the exact read (`dataOnly`, the register's own measure row); else its anchors.
  const dataLead = useStore((s) => REGISTER_MEASURES[s.ledgerRegister].dataOnly);
  const block = useStore((s) => s.block);
  const blockRead = useStore((s) => (s.block ? blockReadOf(s.blockReads, s.block) : null));
  const blockWin = useSyncExternalStore(onBlockWindow, getBlockWindow, () => null);
  const register = useStore((s) => s.ledgerRegister);
  const dataBlock = useStore((s) => s.dataBlock);
  // The committed metagraph snapshot's exact BYTES (its own row), for its label's lead chip.
  const metaSnapBytes = useStore((s) => {
    const m = s.metaSnap;
    if (!m) return null;
    return s.snapshotExact[m.globalOrdinal]?.rows.find((r) => r.metaId === m.metaId && r.ordinal === m.ordinal)?.bytes ?? null;
  });
  const dataBlockRow = useStore((s) => {
    const d = s.dataBlock;
    if (!d) return null;
    return s.snapshotExact[d.snap.globalOrdinal]?.rows.find((r) => r.metaId === d.snap.metaId && r.ordinal === d.snap.ordinal)?.dataBlockRows ?? null;
  });
  // Holds only while a callout can SHOW — the view's policy allows one, the scene layer is up and
  // something is committed for it to name (mounted in every view, it reads nothing at rest).
  useFeedRead(
    ["metasnaps", "clusters", "api-metagraphs", "api-geo", "exact"],
    "SceneCallout",
    VIEW_POLICIES[mode].callout && section === "scene" && (filter !== "all" || !!inspect || !!cohort || !!country || !!snap || !!metaSnap || !!tickNet || !!block),
  );
  useFeedRead(["api-blocks"], "SceneCallout block", VIEW_POLICIES[mode].callout && section === "scene" && inBlocks && !!block);
  // THE BOX LEADS (user, 2026-08-15 — clicking a committed node's hub re-boxes the metagraph
  // card and "nothing happens in the scene"): the box is the subject (it gets the camera), so
  // the callout mirrors it. Inspector publishes the boxed slot; the Engine's anchor resolvers
  // apply the SAME preference, so label and anchor step up and down together.
  const boxedCard = useStore((s) => s.boxedCard);
  // THE SUPPLY PLANT'S SUBJECT is the boxed card's, and with no subject card open the committed one's
  // (user, 2026-12-07, over 2026-12-04's "if rung is not active it has no callout": a fold changes the
  // rail only, the rule every view keeps — `calloutSubjects.plantCalloutSubject`): a container, a group
  // of holders, or Issued and removed. Its feeds are held only while the plant's view shows the scene.
  const plantOn = VIEW_POLICIES[mode].show.supplyPlant && section === "scene";
  const plantPart = useStore((s) => s.plantPart);
  const plantBracket = useStore((s) => s.plantBracket);
  const supply = useSupplyStocks("SceneCallout", plantOn);
  const plantWin = useSupplyWindow("SceneCallout", plantOn && (boxedCard === "deck" || plantBracket === "deck"));
  const plantWindow = plantWin.w;
  // The global tick's aside is its AGE, ticking (user, 2026-08-15 — "same as card"):
  // The card's two states mirrored as a label — `live · Xs` with the beating dot while
  // following, `pinned · Xs` on a pin, in the card's own words (2026-10-02, B1: the callout is the
  // ONE mirror of the state now that the explorer's pill is gone, so it says the word the card
  // says rather than a bare clock glyph). The card keeps the BUTTON (follow toggle); this is
  // read-only.
  const now = useNowTick(1000);
  // ON A PHONE, THE SUBJECT'S NAME BESIDE ITS RING (user, 2026-11-29): `CalloutMark`'s phone branch,
  // placed by CalloutSync (`calloutPhoneName`) — no panel, so no × there. `breakpointOf` is the one
  // home for the tier (through `useBreakpoint`), so both owners answer the same call.
  const bp = useBreakpoint();
  const phone = bp === "phone";
  // THE × CLOSES A LABEL FOR ITS VIEW AND SUBJECT (user, 2026-10-04: "add an x … always? … if you
  // close it in that view it will be hidden until something in that view changes"). Keyed by view,
  // so the same metagraph's label in another view stands; the value is the closed label's subject
  // key, so a new selection (a new key) brings it back.
  const [dismissed, setDismissed] = useState<Partial<Record<string, string>>>({});
  const nodeNames = useNodeNames().names;
  if (!VIEW_POLICIES[mode].callout || section !== "scene") return null;

  // The committed NODE's model — shared by hyper and geo (user, 2026-08-15: in hyper too, "the
  // node does not have its callout — clickable, has a card"). Titled by its id like the node
  // card (2026-09-29), the network ticker as the hued identity aside, composition as the cards'
  // pills.
  const nodePick =
    inspect && (inspect.kind === "l0" || inspect.kind === "l1" || inspect.kind === "metanode") ? inspect : null;
  const nodeModel = (): Model | null => {
    if (!nodePick) return null;
    const g = geoOf(nodePick);
    const netId = nodePick.kind === "metanode" ? ((nodePick as { meta?: { id?: string } }).meta?.id ?? null) : "dag";
    const nnet = displayNetwork(netId);
    const codes = layerCodesOf([{ roles: nodePick.roles }]);
    const id = (nodePick as { node?: { id?: string } }).node?.id;
    const alias = nodeName(nodeNames, (nodePick as { node?: { id?: string; ids?: string[] } }).node);
    // CO-LOCATION — the same reading the node card's own Co-located fact takes, from the one
    // home (`coLocatedNetworks`) and behind the same `coloReady` gate: both cluster sides must
    // be live, or a machine that simply hasn't been polled yet would read as single-tenant.
    // Unmeasured means NO line, not a "none" — the callout is a label, and rule 10's absent-
    // data instrument states belong to the card that has room to state them.
    const ip = (nodePick as { node?: { ip?: string } }).node?.ip;
    const coloReady = metaList.some((x) => x.isRoot) && metaList.some((x) => !x.isRoot);
    const colo = coloReady ? coLocatedNetworks(ip, netId, metaList) : [];
    const also = colo.map((c) => ({ text: displayNetwork(c.id)?.ticker ?? c.name, hue: displayNetwork(c.id)?.hue ?? filterAccent(c.id) }));
    const place = [g?.city, g?.isp].filter(Boolean).join(", ");
    return {
      key: `node|${id ?? `${g?.lat},${g?.lon}`}`,
      eyebrow: "Node",
      // Titled like the node card and the explorer row (user, 2026-09-29 — it was city-first): by the
      // operator's registered ALIAS where there is one (user, 2026-11-30: "if alias exist use that
      // everywhere instead of the id" — it was a card attribute only since 2026-08-16), else the id.
      title: alias ?? (id ? midHash(id, NODE_ID_GLYPHS) : g?.city ?? "Node"),
      titleMono: !alias && !!id,
      // Its own network first, then the co-tenants — co-tenancy is MEASURED: the builder passes
      // nothing while both cluster sides aren't live, so the callout never guesses one.
      tags: [...(nnet ? [{ text: nnet.ticker, hue: nnet.hue }] : []), ...also],
      ring: nnet?.hue ?? "var(--primary)",
      mark: { icon: iconForPick("metanode"), hue: nnet?.hue ?? "var(--primary)" },
      // THE PLACE, in words, on the left of the layer tags (user, 2026-11-03, option B: the row
      // held tags alone). City then provider, each only where the lookup measured it.
      lead: place || codes.length ? { text: place || undefined, codes } : undefined,
    };
  };

  const netModel = (id: string = filter): Model | null => {
    const net = displayNetwork(id);
    // "all" has no subject; the unlisted set has no 3D anchor (no machines are knowable).
    if (!net || net.virtual) return null;
    const mg = metaList.find((x) => x.id === id) ?? null;
    const codes = mg ? layerCodesOf(mg.nodes) : [];
    return {
      key: `net|${id}`,
      eyebrow: id === "dag" ? "Network" : "Metagraph",
      title: net.name,
      // The aside suppresses itself when it only restates the name (the DAG core's ticker IS
      // its name) — a head must not say the same thing twice (the CardHead aside rule).
      aside: net.ticker !== net.name ? { text: net.ticker, hue: net.hue } : undefined,
      ring: net.hue,
      // The dossier's own logo (the live metagraph's icon, else the catalog's bundled one).
      mark: { logo: mg?.iconUrl || metagraphById(id)?.iconUrl, monogram: net.ticker || net.name, hue: net.hue },
      lead: mg ? { text: `${mg.nodes.length} nodes`, codes } : undefined,
    };
  };

  let m: Model | null = null;
  if (mode === "hyper") {
    m = boxedCard === "context" ? (netModel() ?? nodeModel()) : (nodeModel() ?? netModel());
    if (!m) return null;
  } else if (mode === "geo") {
    const g = nodePick ? geoOf(nodePick) : undefined;
    // The builders, ordered by the BOX first (the Engine's anchor resolvers mirror this), then
    // the default finest-first ladder.
    const geoNodeModel = (): Model | null => (nodePick && g?.lat != null && g?.lon != null ? nodeModel() : null);
    const cohortModel = (): Model | null => {
      if (!cohort) return null;
      // PROVIDER — the provider card's title IS the isp; the city rides muted (a place carries
      // no identity). The ring takes the active filter's accent, like every card-head mark.
      const n = selNodes.filter((r) => {
        const rg = geoOf(r.pick);
        return !!rg && rg.cc === cohort.cc && (rg.city || null) === cohort.city && (rg.isp || null) === cohort.isp;
      }).length;
      return {
        key: `cohort|${cohort.cc}|${cohort.city}|${cohort.isp}`,
        eyebrow: "Provider",
        title: cohort.isp ?? "Unknown provider",
        aside: cohort.city ? { text: cohort.city } : undefined,
        ring: filterAccent(filter),
        mark: { icon: iconForPick("cohort"), hue: filterAccent(filter) },
        lead: n > 0 ? { text: `${n} nodes` } : undefined,
      };
    };
    const countryModel = (): Model | null => {
      if (!country) return null;
      // COUNTRY — display name with the ISO code as the muted aside, suppressed when the name
      // is unknown and the title already fell back to the code (the country card's own rule).
      const members = selNodes.filter((r) => geoOf(r.pick)?.cc === country);
      const name = members.map((r) => geoOf(r.pick)?.country).find(Boolean) ?? null;
      return {
        key: `cc|${country}`,
        eyebrow: "Country",
        title: name ?? country,
        aside: name ? { text: country } : undefined,
        ring: filterAccent(filter),
        mark: { icon: iconForPick("country"), hue: filterAccent(filter) },
        lead: members.length > 0 ? { text: `${members.length} nodes` } : undefined,
      };
    };
    m =
      (boxedCard === "cohort" ? cohortModel() : null) ??
      (boxedCard === "country" ? countryModel() : null) ??
      geoNodeModel() ??
      cohortModel() ??
      countryModel() ??
      netModel();
  } else if (mode === "ledger") {
    // The pinned SNAPSHOT — metagraph snapshot over the global tick (the finer subject wins,
    // like the rail's slot order) — unless the GLOBAL card is the box. Titles are bare
    // ordinals (no `#`, the ordinal rule); the unlisted lane keeps its deliberate neutral
    // gray — identity is not a state.
    const msModel = (): Model | null => {
      if (!metaSnap) return null;
      const nnet = displayNetwork(metaSnap.metaId);
      return {
        // ⚠️ WHILE FOLLOWING, THE SUBJECT IS THE LIVE LANE, NOT THE ORDINAL (user, 2026-09-11:
        // "it re-draws the card while the subject is the same — only the contents changed").
        // The wrapper is keyed by subject so the entrance choreography replays as one unit —
        // but a follow advances the ordinal every anchored tick, and keying on it replayed
        // the whole roll-in + leader draw per heartbeat. Same guard the Inspector's
        // selectionKey applies to both live-advancing cards. A pin keys by ordinal: that IS
        // a new subject, and the replay is the acknowledgement.
        key: following ? `ms|${metaSnap.metaId}|live` : `ms|${metaSnap.metaId}|${metaSnap.ordinal}`,
        at: `ms|${metaSnap.metaId}|${metaSnap.ordinal}`,
        eyebrow: "Metagraph snapshot",
        title: metaSnap.ordinal.toLocaleString(),
        // The state mark the global's label carries (user, 2026-10-18: "pinned is not shown on the
        // metagraph snapshot, that's also pinned") — a committed pair is live or pinned together.
        aside: nnet ? { text: nnet.ticker, hue: nnet.hue, live: following, pinned: !following } : undefined,
        ring: nnet?.hue ?? "var(--primary)",
        mark: { icon: iconForPick("metaSnap"), hue: nnet?.hue ?? "var(--primary)" },
        // A LEAD LIKE EVERY OTHER LABEL (2026-11-09, the one size): the global it was anchored to — the
        // card's own first fact — and its size once the tick's exact read has landed (rule 10).
        lead: { text: `Anchored to ${metaSnap.globalOrdinal.toLocaleString()}`, chip: metaSnapBytes != null ? fmtKB(metaSnapBytes / 1024) : undefined },
      };
    };
    const gsModel = (): Model | null => {
      if (!snap) return null;
      const rel = relativeAge(now - Date.parse(snap.data.timestamp));
      // A COMMITTED METAGRAPH RE-READS THE LEAD (user, 2026-08-18 — the filter reached the
      // strip's bars but not the same card in the scene). The ring already points at that
      // network's own segment of the byte bar, so the count under it must be that segment's
      // too: the hued ticker answering "whose x?", then `x of y anchors` — the strip's tooltip
      // form verbatim, since a strip bar and this callout are the same subject read twice.
      // Gate and source are the strip's own (`metagraphById`, the anchor index's per-id
      // counts), so a lane the catalog can't name — "all", the DAG itself, unlisted — keeps
      // the tick-wide total rather than guessing a share of it.
      // THE NETWORK THE CHAMBER RESOLVES AGAINST (2026-10-02): the one picked inside this tick,
      // else the filter — the callout used to read the filter alone, so with Dor picked inside a
      // tick it still ringed the whole bar.
      const net = ledgerNetwork({ filter, tickNet, snapOrdinal: snap.data.ordinal });
      const cfg = metagraphById(net);
      const mine = cfg && net !== "all" && net !== "dag" ? cfg : null;
      const total = snap.data.metagraphSnapshotCount;
      // ⚠ A SHARE THAT HASN'T FOLDED IN YET IS NOT A ZERO (rule 10). A tick's `total` is final
      // the instant it arrives, but the per-metagraph stamps land over the next seconds and the
      // poll needs a cycle to fold them in — so a bare `?? 0` states a hard `0 of N` for a network
      // that DID anchor here, and then silently corrects itself. `isAnchorSettling` is that
      // lifecycle's one home (src/data/network.ts, CLAUDE.md → "The tick lifecycle"); while it
      // holds, this falls back to the tick-wide form — the SAME answer the comment above already
      // gives a lane the catalog can't name. The ring keeps the network's hue, so the identity is
      // not lost, and the share appears the moment it is real. (The strip's own `?? 0` one surface
      // over drives a BAR HEIGHT, where an absent count is an honest gap, not a stated numeral.)
      // The LEDGER SOURCE: an old pin's anchors live in its past window, not the live index.
      const share = mine ? ledgerAnchor(snap.data.timestamp)?.metaCounts?.get(net) : undefined;
      // THE LABEL NAMES BOTH THINGS THE BAR SHOWS (user, 2026-10-03 — suggestion 1). The ring
      // points at this network's band, and a band's LENGTH is bytes (`domain/ledgerBands`) — the
      // label only counted. The count now says "snapshots", the card's word, and the size rides
      // the right as a chip. MEASURED OR ABSENT (rule 10): the bytes come from the exact read
      // alone, so the chip appears when that read has landed and never as an estimate. A network
      // that changed address is summed across its ids (`netKeyOf`).
      let mineKB: number | null = null;
      if (mine && exact) {
        let bytes = 0;
        let any = false;
        for (const [addr, v] of Object.entries(exact.perMeta)) {
          if (netKeyOf(addr) !== net) continue;
          bytes += v.bytes;
          any = true;
        }
        if (any) mineKB = bytes / 1024;
      }
      const settling = mine != null && share == null && isAnchorSettling(snap.data.timestamp, typeof total === "number" ? total : null);
      return {
        // The live-lane key rule — see msModel above (the follow advances this ordinal ~every
        // tick; only a PIN is a new subject).
        key: following ? "gs|live" : `gs|${snap.data.ordinal}`,
        at: `gs|${snap.data.ordinal}`,
        eyebrow: "Global snapshot",
        title: snap.data.ordinal.toLocaleString(),
        // The card's THIRD state, mirrored too (test pass, 2026-10-03): with the feed down the
        // card's follow control says "no signal", and this label went on saying "live · 58s ago"
        // behind a beating dot — two surfaces a hand's width apart disagreeing about whether the
        // network was answering. A pin is unaffected: a held snapshot is not a claim about now.
        aside: following
          ? liveAside(rel || undefined)
          : { text: "", pinned: true, chip: rel || undefined },
        // Unneted the ring marks the whole bar (core cyan); under a filter the anchor
        // points at the committed network's own SEGMENT, so the ring takes its accent
        // (user, 2026-08-16 — "if filter, select the correct segment of the byte bar").
        ring: net !== "all" ? filterAccent(net) : "var(--core)",
        mark: { icon: iconForPick("snapshot"), hue: filterAccent(filter) },
        // ONE STRUCTURE IN BOTH REGISTERS (user, 2026-11-09: "the bottom content changes based on the
        // view-mode, but keep the same structure; x metagraphs anchored | y snapshots | data blocks |
        // transactions"): the sentence is WHO anchored, the chip is the register's own count — the
        // metagraph snapshots in Metagraph snapshots, the data blocks in Data blocks. (Transaction
        // blocks labels the block, not the global: D3.) Both come from the exact read, so until it
        // lands the lead shows the acquiring atom, and a failed read says so — never the other
        // register's fact or a guessed count (rule 10; user, 2026-11-07, on a reload of /data-blocks).
        lead:
          dataLead && resolving
            ? { pending: true, pendingFading: resolveHold.fading }
            : dataLead && !exact
            ? { text: "Read failed" }
            : dataLead && exact
            ? (() => {
                const rows = exact.rows.filter((r) => (mine ? netKeyOf(r.metaId) === netKeyOf(net) : true));
                const nb = rows.reduce((n, r) => n + (carriesData(r) ? r.dataBlocks! : 0), 0);
                // A row the decoder could not read makes the count unknown: no chip, never a short one.
                const known = dataUpdatesOf(rows) != null;
                const chip = known ? `${nb} data ${nb === 1 ? "block" : "blocks"}` : undefined;
                return mine
                  ? { ident: { text: mine.ticker || mine.name, hue: filterAccent(net) }, text: `${rows.length} metagraph ${rows.length === 1 ? "snapshot" : "snapshots"}`, chip }
                  : { text: anchoredText(exact.channels, total), chip };
              })()
            : typeof total !== "number"
            ? undefined
            : mine && !settling
              ? {
                  ident: { text: mine.ticker || mine.name, hue: filterAccent(net) },
                  // NAMED BY KIND (user, 2026-11-03: "5 snapshots -> can we say 5 metagraph snapshots?"):
                  // what a global snapshot holds are metagraph snapshots, the notes' and the vitals' word.
                  text: `${share ?? 0} of ${total} metagraph ${total === 1 ? "snapshot" : "snapshots"}`,
                  chip: mineKB != null && exact ? fmtShareKB(mineKB, exact.totalSizeKB) : undefined,
                }
              : {
                  // WHO AND HOW MANY (user, 2026-11-09: "can we say x metagraphs anchored y snapshots?"),
                  // the how-many as the chip since the same day (above). The metagraphs come from the
                  // exact read, so until it lands the lead shows the acquiring atom — never a guessed
                  // count (rule 10).
                  pending: total !== 0 && resolving,
                  pendingFading: resolveHold.fading,
                  text:
                    total === 0
                      ? "No metagraph anchored"
                      : exact && !resolving
                        ? anchoredText(exact.channels, total)
                        : !resolving
                          ? "Read failed"
                          : undefined,
                  chip: total !== 0 && exact && !resolving ? `${total} ${total === 1 ? "snapshot" : "snapshots"}` : undefined,
                },
      };
    };
    // THE NETWORK'S OWN LABEL, on its lane (user, 2026-10-03: "the dossier on snapshots page has
    // no callout on the scene"). A boxed Metagraph card used to clear the scene of labels — the
    // 2026-08-16 rule was that a network in the chamber is a whole lane and one anchor would lie
    // about it. With a label on each snapshot, that silence read as a card the scene had
    // forgotten: every other card you open is pointed at. The label stands at the head of the
    // network's lane, which is where that lane is read from. It is the hyper dossier's own
    // model (logo, name, ticker, nodes and layers); the DAG and the unlisted set have no lane
    // of their own to point at, as in hyper. `ledgerNetwork` is the chamber's own resolver —
    // the network picked inside this global snapshot, else the filter.
    const lnet = ledgerNetwork({ filter, tickNet, snapOrdinal: snap?.data.ordinal ?? null });
    const laneModel = (): Model | null => (lnet === "all" || lnet === "dag" ? null : netModel(lnet));
    // IN THE BLOCKS REGISTER THE LABEL IS THE BLOCK'S (D3, user 2026-11-07: "In blocks, no snapshot
    // callout but a block callout"). One label, on the Block card's subject — the live newest block
    // or the pinned one — in the card head's own grammar: the block mark in its chain's hue, the short
    // hash, the height chip and the live / pinned state, then the card's lead in its SHORT form (`blockLead`,
    // how much moved and nothing more — user, 2026-11-07). Never the
    // global's label: the live global is not drawn in this register. CalloutSync anchors it on the
    // block's own place in the chamber (`LedgerView.selectedBlockAnchor`).
    const blockModel = (): Model | null => {
      if (!block) return null;
      const hue = identityHudCss(block.chain);
      // The block's AGE (user, 2026-11-08: "instead of 'height' use the 'x seconds ago' tag"): its
      // accepting global snapshot's, the global label's own register.
      const tickTs = blockWin?.blockTick(block.anchorOrd)?.ts;
      const height = tickTs ? relativeAge(now - Date.parse(tickTs)) : undefined;
      return {
        // The live-lane key rule (msModel above): while following the subject is THE LIVE BLOCK, so a
        // newer block re-points the label rather than replaying its entrance; a pin is a new subject.
        key: following ? "blk|live" : `blk|${block.chain}:${block.hash}`,
        at: `blk|${block.chain}:${block.hash}`,
        eyebrow: "Transaction block",
        title: shortBlockHash(block.hash),
        titleMono: true,
        aside: following
          ? liveAside(height)
          : { text: "", pinned: true, chip: height },
        ring: hue,
        mark: { icon: iconForPick("block"), hue },
        lead: { text: blockLead(block, blockRead, true) },
      };
    };
    // THE DATA BLOCK's label (the Data blocks register, 2026-11-07): on its snapshot's tile, in its
    // card's head grammar — its place in the snapshot, the updates chip — and the short lead.
    const dataBlockModel = (): Model | null => {
      if (!dataBlock) return null;
      const hue = identityHudCss(dataBlock.snap.metaId);
      const b = dataBlockRow?.[dataBlock.index] ?? null;
      const updatesChip = b && !b.unread ? `${b.updates.toLocaleString()} ${b.updates === 1 ? "update" : "updates"}` : undefined;
      return {
        // The live-lane key rule (msModel): while following the subject is THE LIVE DATA BLOCK (the live
        // snapshot's first, 2026-11-08), so a new tick re-points the label; a pick is a new subject.
        key: following ? "db|live" : `db|${dataBlock.snap.metaId}:${dataBlock.snap.ordinal}:${dataBlock.index}`,
        at: `db|${dataBlock.snap.metaId}:${dataBlock.snap.ordinal}:${dataBlock.index}`,
        eyebrow: "Data block",
        // Its ID, the card's title (user, 2026-11-09: "use id"): the digest, short.
        title: b ? shortBlockHash(b.digest) : `${dataBlock.index + 1}`,
        titleMono: true,
        aside: following
          ? liveAside(updatesChip) // the global's and the block's third state (review, 2026-11-09)
          : { text: "", pinned: true, chip: updatesChip },
        ring: hue,
        mark: { icon: REGISTER_ICONS.data, hue },
        // An UNREAD block (the decoder could not read it) states no count: its `updates` is a 0 that
        // means nothing (rule 10; the data review's M3).
        lead: b ? { text: b.unread ? "Its updates could not be read" : `Carried ${b.updates.toLocaleString()} ${b.updates === 1 ? "update" : "updates"}, signed by ${b.signers.toLocaleString()}` } : undefined,
      };
    };
    // WHICH SUBJECT THE VIEW LABELS — `domain/calloutSubjects`, the ONE chain CalloutSync anchors by
    // too (2026-11-07: the two owners had each grown their own chain of ifs and drifted by register).
    // ONE LABEL, THE BOX'S (user, 2026-11-08: "Two callouts is too much in the snapshot view, 1
    // callout that relates to the subject, nothing else" — the pair's second label, the global's bar
    // under the snapshot's tile since 2026-10-03, is retired): the open card's subject, else the
    // register's live one.
    const subject = calloutSubject({
      register,
      boxedCard,
      hasSnap: !!snap,
      hasMetaSnap: !!metaSnap,
      hasBlock: !!block,
      hasDataBlock: !!dataBlock,
      lane: lnet !== "all" && lnet !== "dag" && lnet !== UNLISTED_ID,
    });
    m =
      subject === "global" ? gsModel()
      : subject === "block" ? blockModel()
      : subject === "dataBlock" ? dataBlockModel()
      : subject === "metaSnap" ? msModel()
      : subject === "lane" ? laneModel()
      : null;
    if (m && subject) m = { ...m, kind: subject };
  } else if (plantOn) {
    // The box leads, and a fold keeps the committed subject's label (`plantCalloutSubject`, every view's rule).
    const id = plantCalloutSubject(boxedCard, plantBracket === "deck" ? "deck" : holderOf(plantBracket, plantPart));
    if (id) {
      const head = { key: `plant|${id}`, eyebrow: plantKind(id), title: plantName(id), ring: UNOWNED_HUE, mark: { icon: iconForPlant(id), hue: UNOWNED_HUE } };
      if (id === "deck") {
        // Issued and removed: the card's own title, the net inflation (`netInflation`), and under it
        // what the window issued and removed; until the window settles it wears its name and reads.
        const v = netInflation(plantWin.rates?.burned, supply?.stocks.ledger, secondsPerEpoch(supply?.pace));
        const minted = windowAmount(plantWindow.minted, plantWindow), fees = windowAmount(burnedOf(plantWindow), plantWindow);
        const say = (a: typeof minted) => (a.state === "amount" ? `${compactDag(a.amount)} $DAG` : "0 $DAG");
        m = {
          ...head,
          ...(v != null ? { title: inflationPercent(v) } : {}),
          lead: minted.state === "absent" ? { pending: true } : { text: `Issued ${say(minted)}`, then: fees.state === "absent" ? undefined : `Removed ${say(fees)}` },
        };
      } else {
        const f = plantFigure(id, tankReadings(supply?.stocks ?? null, supply?.holders ?? null), true);
        // A subject off the stage (no reading source) has no anchor and no label.
        if (f !== undefined) m = { ...head, lead: f ? { text: f.text, chip: f.chip } : { pending: true } };
      }
    }
  }
  // One label on a phone — WITH its lead since 2026-11-09 (user: "on phone the callouts are missing
  // the bottom section, can you add it?"): the head-only phone label (2026-10-04) said what the
  // subject is but not what it holds, and the lead is the line that does.
  // Closed for this view and subject. Once the slot shows ANY other subject — or none — the closure
  // is spent, so re-selecting the closed subject brings its label back (review, 2026-10-04: "until
  // something in that view changes").
  const closed = dismissed[`${mode}|callout`];
  if (closed != null && closed !== (m?.key ?? null)) {
    setDismissed((d) => {
      const n = { ...d };
      delete n[`${mode}|callout`];
      return n;
    });
  }
  if (m && closed === m.key) m = null;
  if (!m) return null;
  const dismiss = (key: string) => setDismissed((d) => ({ ...d, [`${mode}|callout`]: key }));

  return <CalloutMark m={m} id="callout" multi phone={phone} onDismiss={dismiss} />;
}

/** The global label's sentence, the same in both registers that draw it: who anchored. */
function anchoredText(channels: number, total: number | undefined): string {
  if (total === 0) return "No metagraph anchored";
  return `${channels} ${channels === 1 ? "metagraph" : "metagraphs"} anchored`;
}

/** The callout geometry the stylesheet reads, written once from the TS constants. */
const CALLOUT_VARS = {
  "--co-off-x": `${CALLOUT_OFF_X}px`,
  "--co-off-y": `${CALLOUT_OFF_Y}px`,
  "--co-hang-k": String(CALLOUT_HANG_K),
  "--co-name-gap": `${CALLOUT_NAME_GAP}px`,
  "--co-w": `${CALLOUT_W}px`,
  "--co-h": `${CALLOUT_H}px`,
} as CSSProperties;

/** The callout: the 0-size anchor wrapper CalloutSync positions, its ring, leader and panel.
 *  `id` is the marker the engine queries; `multi` mounts the hyper node's extra legs. */
function CalloutMark({ m, id, multi, phone, onDismiss }: { m: Model; id: "callout"; multi?: boolean; phone?: boolean; onDismiss?: (key: string) => void }) {
  // The leader's two ends in the anchor's frame (the diagonal standoff; a phone draws no leader).
  const sx = 6;
  const ex = CALLOUT_OFF_X;
  const ey = -(CALLOUT_OFF_Y - CALLOUT_LEG_INSET);
  // One mask per mark: an SVG `url(#…)` resolves to the FIRST element with that id in the
  // document, so two marks sharing one id would both be revealed by the first one's draw.
  const maskId = `${id}-draw-mask`;
  return (
    <div
      id={id}
      // NOT KEYED BY SUBJECT (user, 2026-11-09: "can we avoid the re-draw and animate it to its new
      // location?"). From 2026-09-05 a subject change remounted the wrapper so the entrance (panel
      // roll → leader draw → ring landing) replayed as one unit; now the wrapper stays, its subject
      // rides `data-subject`, and the Engine decides (`CalloutSync`): a label standing on screen
      // GLIDES its anchor to the new subject while only the panel's words re-roll (the panel keeps
      // its own key); a label hidden at the change (a camera flight) has its entrance rewound, so it
      // still draws in as one unit where it reappears. The animations are PAUSED until the Engine
      // flips `data-on` (globals.css). React writes `data-on` only at mount.
      data-subject={m.at ?? m.key}
      // The Snapshots view's anchor KIND — CalloutSync anchors exactly what this label names.
      data-kind={m.kind}
      data-on="0"
      aria-hidden
      // The standoff and both of its factors, from their one home (`calloutPlacement.ts`) — the
      // stylesheet's callout rules read these and state no number of their own.
      style={CALLOUT_VARS}
      className="fixed left-0 top-0 z-[5] pointer-events-none opacity-0 data-[on=1]:opacity-100 transition-opacity duration-200 motion-reduce:transition-none"
    >
      {/* Anchor ring at the projected point (the wrapper's origin) — the subject mark at the
          scene end of the tie. `.co-tip` lands it when the drawing leader arrives. */}
      <span
        // A CASING IN THE GROUND'S COLOUR (2026-10-03): the ring wears its subject's hue and
        // lands on a block of that same hue — the Dor ring on Dor's lit bar read as nothing.
        // A thin ground-coloured line outside and inside it is what a map puts round a symbol.
        className="co-tip absolute -translate-x-1/2 -translate-y-1/2 w-[9px] h-[9px] rounded-full border-[1.5px] transition-[border-color] duration-(--tempo-roll) [box-shadow:0_0_0_1.5px_color-mix(in_oklch,var(--background)_78%,transparent),inset_0_0_0_1px_color-mix(in_oklch,var(--background)_78%,transparent)]"
        style={{ borderColor: m.ring }}
      />
      {/* Dashed leader from the anchor to the panel's near corner — the ordinal-label language,
          in the SAME ink: the chamber's in-scene anchor lines are structural cyan, and cyan is
          the design's one accent/affordance signal (user, 2026-08-15 — round 2; the neutral grey
          read as chrome, the border token before it was too weak). Moderate opacity, not full —
          it is a tie, not a signal. Identity stays on the anchor RING.
          It DRAWS panel→anchor once the panel's roll-in lands (user, 2026-09-05): the mask's
          `.co-draw` ink line runs the same span from the PANEL corner with `pathLength=1`, and
          globals.css animates its dash offset — revealing the dashes progressively without the
          dash pattern itself crawling. White stroke is mask luminance, not a palette hue. */}
      {/* ⚠️ THE STANDOFF'S SCALE RIDES THE INNER <g>, NOT THE <svg> BOX (user, 2026-10-04: "the
          2nd callout … has a different line than the normal callout line"). `non-scaling-stroke`
          undoes transforms INSIDE the SVG's own coordinate system; a CSS transform on the <svg>
          element scales the finished picture, strokes and dashes with it — so the hanging
          callout's line was drawn at 0.55 of the weight and dash of every other leader. */}
      {phone ? (
        // THE PHONE'S LABEL IS THE NAME (user, 2026-11-29, design 4 of `phone-callout`): the subject's
        // name beside its ring, the way the globe names a country — no panel to repeat the open card
        // and no leader across the scene. A casing in the ground's colour keeps it legible over lit
        // geometry on both grounds; `data-flip` (CalloutSync, `calloutPhoneName`) moves it to the
        // ring's left near the right edge.
        <span className={cn("co-name absolute whitespace-nowrap truncate max-w-[var(--co-name-max,60vw)] text-body font-semibold text-foreground [text-shadow:0_0_2px_var(--background),0_0_6px_var(--background),0_0_12px_var(--background)]", m.titleMono && "font-mono")}>
          {m.title}
        </span>
      ) : (
        <>
      <svg className="co-leader absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden>
        <g className="co-scale">
          <mask id={maskId} maskUnits="userSpaceOnUse" x={-20} y={-CALLOUT_OFF_Y - 40} width={CALLOUT_OFF_X + 60} height={CALLOUT_OFF_Y + 60}>
            <line
              className="co-draw"
              x1={ex}
              y1={ey}
              x2={sx}
              y2={-6}
              pathLength={1}
              stroke="white"
              strokeWidth="8"
            />
          </mask>
          {/* The leader's CASING, under the dashes and drawn by the same mask: over lit geometry
              (a bar, a ribbon) the dashed line alone disappeared on dark and fought the ribbon on
              paper. Ground colour, so it is a dark line here and a pale one there. */}
          <line
            mask={`url(#${maskId})`}
            x1={sx}
            y1={-6}
            x2={ex}
            y2={ey}
            stroke="var(--background)"
            strokeOpacity="0.6"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <line
            mask={`url(#${maskId})`}
            x1={sx}
            y1={-6}
            x2={ex}
            y2={ey}
            style={LEADER_STROKE}
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
        </g>
      </svg>
      {/* MULTI-LEADER (user, 2026-08-30): a machine's callout points at EACH of its layer beads
          — up to two extra dashed legs from the anchor to the non-primary shells, written per
          frame by CalloutSync's multi-leader (the Tooltip discipline: position never renders
          React). Same leader ink; each leg ends in a smaller identity ring. Hidden until the
          Engine reveals a leg, and only the hyper node anchor ever does. The svg fades in on
          the primary leader's draw window (globals.css) — legs fan from the same panel corner,
          so they arrive with the tie rather than pre-drawn (their per-frame geometry can't
          ride the mask draw itself). */}
      {multi && (
        <svg className="co-multi absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden>
          {[0, 1].map((i) => (
            <g key={i} className="co-mleg" visibility="hidden">
              <line x1={0} y1={0} x2={0} y2={0} style={LEADER_STROKE} strokeWidth="1.5" strokeDasharray="4 4" />
              <circle cx={0} cy={0} r={3.5} fill="none" strokeWidth={1.5} stroke={m.ring} />
            </g>
          ))}
        </svg>
      )}
      {/* The panel — keyed by subject so the roll-in replays on a change, like a card title. */}
      {/* Position lives in globals.css (`.co-panel` + the data-flip/data-drop mirrors the
          Engine toggles near viewport edges) — inline left/bottom would beat the flip rules. */}
      <CalloutPanel m={m} className="co-panel absolute" onDismiss={onDismiss ? () => onDismiss(m.key) : undefined} />
        </>
      )}
    </div>
  );
}

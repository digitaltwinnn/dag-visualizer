"use client";
// The raw layer's half of the two-step disclosure (spec §7.3): the CARD states the shape of a
// metagraph's application state, and this renders the payload — one level down, on a second
// deliberate gesture, because one anchoring channel publishes personal records and a payload should
// never appear just because a tile was clicked. Since the master-detail split (item 9, 2026-08-06)
// it is the raw layer's RIGHT pane: the anchor log on the left is the index, this is the selected
// snapshot's contents, rendered through the bespoke JsonTree instead of a flat text dump.
//
// ONE LANE AXIS (user, 2026-08-09 — "we have 'state' and 'data transactions' shown separately […]
// what about showing those (and more) in tabs because they go down and out of view when we open the
// json structure"). Two stacked payload panes were wrong twice over: they split the pane's height so
// an opened tree immediately overflowed, and stacking implied a reading ORDER between two lanes that
// are unrelated. So the payload is a single-select axis — the same segmented-control idiom as the
// command bar's presentation axis — and the pane's whole remaining height belongs to the chosen lane.
//
// Three rules make the axis honest rather than merely tidier:
//   · CHAIN FACTS ARE NOT A LANE. Ordinal, height, parent, fee, size, blocks are the subject's
//     identity, so they stay pinned above the axis exactly like a card head's facts. Only the
//     payload switches.
//   · A LANE WITH NOTHING IN IT GETS NO TAB (affordance follows the data). A tab opening onto `{}`
//     is a promise the data doesn't keep — and the surviving tab SET then reads as a statement of
//     what this metagraph actually anchors: DED shows `data · signers` and no state lane at all,
//     while a currency metagraph shows its state.
//   · The tab carries the lane's NAME alone (counts retired 2026-08-13 — user: "at first I
//     didn't realise they were counts"; a bare number in a tab has no label, and each lane's own
//     note and table state its weight one line later, where the numbers do).
// The first available lane opens by default: the pane arrives already reading a real payload
// instead of an empty frame waiting for a click.
//
// ONE LANE BODY GRAMMAR (user, 2026-08-09 — "inside the tabs the approach is different […] for
// data- and state-tab for sure we can come with a more uniform approach? Maybe put the raw data
// behind a button/dropdown section so that it doesn't make the view too busy"). Three lanes had
// arrived at three different shapes: state opened with a shape table, data with a naked JSON tree,
// signers with bare rows. Now every lane renders the SAME three parts in the same order:
//   1. a NOTE — one micro line of the lane's own facts, in one position when a lane HAS any.
//      The payload lanes no longer do (user, 2026-08-13): their notes had shrunk to a bare
//      decoded-KB reading, the number family retired everywhere else that day (card headlines,
//      tab counts) for confusing against the wire size — so both open straight on their shape
//      table; the signers lane opens on its roster (`SignerRoster`, layers as columns);
//   2. a TABLE (`SchemaRows`), so the shape of the payload is what the lane opens with —
//      the data lane's rows come from `payloadKinds`, the mechanical read that gives it the same
//      shape table the server already computes for state;
//   3. the RAW tree, behind ONE disclosure — OPEN by default since the redesign (2026-08-13):
//      this surface exists for nothing but the payload and arriving took a deliberate depth
//      change, so the tree shows itself and the disclosure is how you fold it AWAY. Only the
//      payload lanes have one — the signer ids ARE their payload, so a
//      navigator over them would be the same list twice.
// The disclosure state is PANE-level: opening raw is the same request in either payload lane, so it
// survives a lane switch instead of resetting under the user.
import { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, ChevronsDownUp, ChevronsUpDown, Minus } from "lucide-react";
import { DEEP_GIVE_UP_MS } from "@/components/RawSnapshotBridge";
import { useStore } from "@/src/store/store";
import LiveDot from "@/components/LiveDot";
import { PinnedMark } from "@/components/state/StateAtoms";
import { useTouch } from "@/components/useTouch";
import { metaSnapDeepKey } from "@/src/data/types";
import { getNetwork, metagraphById, shortHash, SIGNER_GROUPS, SIGNER_UNKNOWN, signerRoster, type SignerRosterRow } from "@/src/data/network";
import { snapsAtTick } from "@/src/data/anchorLog";
import { UNLISTED_HUE } from "@/src/data/unlisted";
import { DATA_LANE_LEAD, PAYLOAD_LANES, STATE_LANE_LEAD, STATE_PROOF_LABEL, TRANSACTIONS_LANE_LEAD, parsePayload, payloadKinds, payloadTabs, stateSchema, unifyFieldKinds, type PayloadTab } from "@/src/data/payloadKinds";
import { identityHudCss } from "@/src/palette/identity";
import { CARD_TABLE, CopyButton, Fact, FactGroup, FootRow, IdentityDot, Lead, TABLE_FIG, TABLE_HEAD, TABLE_ROW, TableHead, TickerChip, figWidth } from "@/components/inspector/parts";
import { compactDag, fmtDag, fmtKB, midHash, shortBlockHash } from "@/src/util/format";
import { useBreakpoint } from "@/components/useBreakpoint";
import { relativeAge } from "@/src/util/relativeAge";
import JsonTree, { type JsonTreeCmd } from "@/components/datasection/JsonTree";
import TablePager from "@/components/datasection/TablePager";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CABINET_COUNT_TAB, CABINET_LIST, CABINET_TRIGGER, CARD_TAB_PANEL } from "@/components/cabinetTabs";
import CountTabLabel from "@/components/CountTabLabel";
import { nodeName, useNodeNames } from "@/components/useNodeNames";
import { useSnapshotBlocks } from "@/components/useSnapshotBlocks";
import { unitOf } from "@/components/explorer/nodeRow";
import { cn } from "@/lib/utils";
import Stamp from "@/components/Stamp";
import { useFeedRead } from "@/components/useFeedRead";

/** Whether a decoded payload carries anything at all — `{}`, `[]` and `""` do NOT open a lane. */
function nonEmpty(v: unknown): boolean {
  if (v == null) return false;
  if (typeof v === "string") return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "object") return Object.keys(v as object).length > 0;
  return true;
}

/** The pane's own hash display: the card's shortHash (8…6) sized for a ~200px rail column,
 *  while this pane runs ~3× that — the labels need no more than their words, so the value
 *  takes the room (user, 2026-08-14). Head AND tail kept, like shortHash: a chain hash's tail
 *  is what gets compared. */
const paneHash = (v: string): string => midHash(v, 46);

// THE PANE'S TIME ROW is a `Stamp` WITH SECONDS, because this is the record rung: everywhere else
// the app rounds a time to the minute — a chart axis, a range label — because there the stamp
// locates a BUCKET. Here it identifies one sealed artefact, and a batching network seals dozens
// inside a single minute, so a minute-rounded stamp would print the same value for rows the reader
// can see are different. An unparsed stamp is the instrument's own absence, never "Invalid Date".

type LaneId = PayloadTab | "signers";
type Lane = { id: LaneId; name: string };

// The schema blocks scroll with the pane (one document since 2026-10-18), so neither carries a
// scroller of its own — the per-lane scroll owner (`schemaBox`, 2026-08-18) went on 2026-11-30.

/** ONE SCHEMA GRAMMAR, BOTH LANES (user, 2026-08-14 — third pass): a schema row is a
 *  DISCLOSURE — the row carries the name and the record count, and opening it reveals the
 *  record's field chips in their own section, wrapping freely (the collapsed row shows no
 *  chips at all, so the old cap/'… +N' machinery retired with the clutter it managed). The
 *  data lane's row is named `records` (the card's own word — its union kind string is not a
 *  name); a wrapper kind keeps its wrapper name; a state key keeps its key. Rows with nothing
 *  under them (a scalar state key) render plain, chevron-less — affordance follows the data.
 *  NESTING stays ignored by construction (kindOf reads top-level keys) — the code well below
 *  is the authority on depth. */
function SchemaRows({
  header,
  rows,
}: {
  header: string;
  rows: { label: string; mono?: boolean; count: number; kinds: { kind: string; fields: string[] | null; count: number }[] }[];
}) {
  // THE CARD TABLE (user, 2026-11-30: the raw pane's tables "need the same design changed we did
  // recently on the cards"): the framed, banded block (`CARD_TABLE`, `TABLE_ROW`) under its caps
  // column row (`TableHead`), figures in the card's semibold digits.
  return (
    <div className={CARD_TABLE} style={figWidth(rows.map((r) => r.count.toLocaleString()))}>
      <TableHead name={header} figure="Records" />
      {rows.map((r) => (
        <SchemaRow key={r.label} {...r} />
      ))}
    </div>
  );
}

function SchemaRow({
  label,
  mono = true,
  count,
  kinds,
}: {
  label: string;
  mono?: boolean;
  count: number;
  kinds: { kind: string; fields: string[] | null; count: number }[];
}) {
  // OPEN BY DEFAULT (user, 2026-10-03: "in the raw snapshot page, expand the schema sections by
  // default"): the raw page IS the payload surface — a reader who came this far wants the fields,
  // and a column of folded rows made them open each one. Still a disclosure, so a long schema can
  // be folded back.
  const [open, setOpen] = useState(true);
  // Only a row with fields BEHIND it discloses — a chevron onto nothing is a lie about the data.
  const openable = kinds.some((k) => k.fields != null || k.kind !== label);
  const row = (
    <>
      <span className={cn("min-w-0 truncate text-foreground", mono && "font-mono")}>
        {label}
      </span>
      <span className="flex-1" />
      <span className={cn("flex-none text-foreground", TABLE_FIG)}>{count.toLocaleString()}</span>
    </>
  );
  // A plain row keeps its name on the folding rows' edge: the chevron's 14px and its 6px gap.
  if (!openable) return <div className={cn(TABLE_ROW, "flex items-center gap-1.5 pl-[30px]")}>{row}</div>;
  return (
    // THE CARD FOLD (2026-11-29): the chevron leads the name, right closed and down open, and what it
    // opens hangs under the name.
    <Collapsible open={open} onOpenChange={setOpen} className={cn("flex flex-col gap-1", TABLE_ROW)}>
      <CollapsibleTrigger
        className={cn(
          "group flex items-center gap-1.5 w-full rounded-xs cursor-pointer select-none text-left",
          "focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--primary)]",
        )}
      >
        <ChevronRight
          aria-hidden
          className={cn(
            "size-3.5 flex-none transition-transform duration-150 motion-reduce:transition-none",
            open ? "rotate-90 text-foreground" : "text-muted-foreground group-hover:text-foreground",
          )}
        />
        {row}
      </CollapsibleTrigger>
      <CollapsibleContent className="disclose-panel">
        <div className="flex flex-col gap-1 pl-5 pb-0.5">
          {kinds.map((k) => (
            <FieldChips key={k.kind} fields={k.fields ?? [k.kind]} />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** One record schema as wrapping squared mono chips — the shared token rendering. Uncapped:
 *  chips only ever render inside a row the user opened, so vertical room is granted by the
 *  gesture itself. */
function FieldChips({ fields }: { fields: string[] }) {
  const chip =
    "inline-flex items-center rounded-xs border border-border bg-wash-faint px-[5px] py-[2px] font-mono text-label leading-none text-muted-foreground";
  return (
    <span className="min-w-0 flex flex-wrap gap-1">
      {fields.map((f) => (
        <span key={f} className={chip}>
          {f}
        </span>
      ))}
    </span>
  );
}

/** A lane's RAW payload, behind one collapsed disclosure at the lane's foot — the same chevron row
 *  idiom as `JsonTree`'s own nodes, so opening the section and opening a node feel like one gesture.
 *  Chrome-less by the card grammar: no fill, border or rule of its own. */
function RawSection({
  open,
  onToggle,
  data,
}: {
  open: boolean;
  onToggle: () => void;
  data: unknown;
}) {
  // The whole-tree fold control (user, 2026-09-11: "a collapse / expand all control for the
  // raw json section") — ONE toggling button, since the per-node states are mixed and two
  // standing buttons would both claim to apply: it offers expand-all first, collapse-all
  // after. Collapse restores the tree's default reading state (root open one level) rather
  // than a fully shut root. Reset when the payload changes — a standing command must not
  // auto-expand the NEXT snapshot's tree.
  const [cmd, setCmd] = useState<JsonTreeCmd | null>(null);
  useEffect(() => setCmd(null), [data]);
  const nextMode = cmd?.mode === "expand" ? "collapse" : "expand";
  return (
    // mt-1.5 on top of the lane's gap-2 (user, 2026-08-14 — the disclosure hugged the shape
    // table): the raw tier sits visibly below the shape it expands on. The header row carries
    // the shared copy control at its right end — the WHOLE payload as pretty-printed JSON, the
    // same text the well renders (group/copy, so it reveals with the row like every other).
    //
    // OPEN, the section CLAIMS the lane's remaining height (min-h-0 flex-1) so the well below can
    // be the box's one scroller; folded it takes its own row back, or the chevron would float on
    // top of an empty column.
    // ⚠️ THIS ONE TAKES NO `.disclose-panel`, and the reason is structural rather than taste. Every
    // other disclosure in the app opens to its CONTENT's height, which is exactly what Radix
    // measures into `--radix-collapsible-content-height`. This well opens to its SIBLINGS' leftover
    // height instead — it is `flex-1` inside a flex column and is the lane's one scroller, a chain
    // the header above records taking two passes to get right. A height animation would overwrite
    // that flex height with a measured pixel value and hand the scrolling back to the box, which is
    // the double-scrollbar bug all over again. Radix is here for the state and the trigger↔panel
    // pairing; the travel is deliberately not animated.
    <Collapsible
      open={open}
      onOpenChange={onToggle}
      // ⚠️ FOLDED IT IS `flex-none`, so the CONTROL is the one thing in the column that never
      // shrinks. Now that the schema sizes to its content rather than claiming the lane (see
      // its own block), the two compete for a squeezed pane — and a default `flex-shrink: 1` here
      // would let a tall schema compress the `raw JSON` row itself. The schema is the part with
      // somewhere to go: it has its own scroller.
      className="group/copy flex flex-col gap-1 mt-1.5 flex-none"
    >
      <div className="flex items-center justify-between gap-2">
        <CollapsibleTrigger
          className={cn(
            "flex w-fit items-center gap-1 py-0.5 pr-1.5 cursor-pointer rounded-xs",
            "text-label tracking-caps uppercase text-muted-foreground",
            "hover:text-foreground hover:bg-wash-faint",
            "focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--primary)]",
          )}
        >
          <ChevronRight
            aria-hidden
            className={cn(
              "size-3 flex-none transition-transform duration-150 motion-reduce:transition-none",
              open && "rotate-90",
            )}
          />
          raw JSON
        </CollapsibleTrigger>
        <div className="flex items-center gap-1.5">
          {/* Fold control — CopyButton's own quiet-at-rest recipe (revealed with the row's
              group/copy hover, slot always reserved), shown only while the section is open:
              folding a tree you cannot see is not a gesture. */}
          {open && (
            <button
              type="button"
              aria-label={nextMode === "expand" ? "Expand all levels" : "Collapse to one level"}
              className={cn(
                "flex-none inline-flex items-center justify-center size-4 -my-0.5 rounded-xs cursor-pointer",
                "text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--primary)]",
                "opacity-0 touch:opacity-75 group-hover/copy:opacity-100 group-focus-within/copy:opacity-100 focus-visible:opacity-100",
              )}
              onClick={() => setCmd({ mode: nextMode, epoch: (cmd?.epoch ?? 0) + 1 })}
            >
              {nextMode === "expand" ? (
                <ChevronsUpDown aria-hidden className="size-3" />
              ) : (
                <ChevronsDownUp aria-hidden className="size-3" />
              )}
            </button>
          )}
          <CopyButton value={JSON.stringify(data, null, 2)} subject="raw JSON" />
        </div>
      </div>
      {/* `forceMount` + a manual `open` gate: the well must be a real flex CHILD of the column
          above, and Radix's own hidden-when-closed wrapper would sit between them and break the
          `flex-1` chain. Mounting it ourselves keeps the DOM shape the sizing depends on. */}
      {open && (
        // THE CODE WELL (user, 2026-08-14 — "put the raw JSON in some sort of code box, like
        // Discord"): the tree sits on the page's own ground inside a bordered rounded well, so
        // it reads as a different MATERIAL — raw code recessed into the glass — rather than more
        // prose. Deliberately `--background` (the raw ground itself), not a plate lift: a code
        // fence is a window down, not a tier up. Long JSON scrolls INSIDE the well (.slim-scroll,
        // the one scrollbar recipe), never stretching the pane.
        //
        // ⚠️ THE WELL IS THE LANE'S ONE SCROLLER — it FILLS the remaining height, it is not
        // capped (user, 2026-08-18, second pass: "it now creates a double scrollbar instead of
        // 1"). Uncapped it grew to whatever the opened tree needed and handed the scrolling to
        // the lane box, which scrolled the schema table off the top; capped at a viewport
        // fraction it scrolled internally AND left the box overflowing, so BOTH bars showed at
        // once. A share of the viewport can't answer this, because what the well may occupy is
        // whatever its siblings above it don't. So the chain is measured instead: the box no
        // longer scrolls (overflow-hidden, a flex column), the schema block keeps its natural
        // height, and the well takes the rest — one bar, and it belongs to the tree.
        // ⚠️ SIDEWAYS ONLY, AND THE VERTICAL WHEEL PASSES THROUGH (user, 2026-11-30: the raw JSON "does
        // not respond to scrolling the whole card up/downwards"). `overflow-x-auto` makes the well a
        // scroller on both axes, and `.slim-scroll`'s `overscroll-behavior: contain` then held every
        // vertical wheel over it — a well that cannot scroll down kept the pane from scrolling too.
        // `overscroll-y-auto` hands the vertical axis back to the pane.
        <div className="min-h-[7rem] flex-none overflow-x-auto slim-scroll overscroll-y-auto rounded-md border border-border/50 bg-[var(--background)] px-2.5 py-2">
          <JsonTree data={data} cmd={cmd} />
        </div>
      )}
    </Collapsible>
  );
}

/** AN EMPTY TAB SAYS SO (2026-11-30): the tabs are the network's layers now, so a lane can stand over
 *  nothing — the card's measured `none`, never a blank panel. */
function LaneNone() {
  return <p className="m-0 text-label text-foreground-dim">none</p>;
}

/** THE TRANSACTIONS TAB'S RECORDS (user, 2026-11-30): one row per transfer the snapshot's currency
 *  blocks carry — from, to, amount, fee and its block — the Block card's transfer table in the card
 *  table's frame, wider here because the records tier has the room, paged like the signer roster (a
 *  batch snapshot can carry thousands). On a phone the identifying columns stay and the fee and the
 *  block stand down (the anchor log's phone rule) — `TX_PHONE_HIDDEN` on the head and the body alike. */
const TX_PHONE_HIDDEN = "max-[700px]:hidden";
// Fixed figure columns: each row is its own grid, so `auto` would size every row's amount to itself
// and the figures would not line up down the table.
const TRANSFER_GRID = "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6.5rem] min-[700px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6.5rem_4rem_minmax(0,0.8fr)] items-baseline gap-x-3";
const TRANSFER_PAGE = 25;
function TransferTable({ rows, unit }: { rows: { from?: string | null; to?: string | null; amount: number; fee: number; block: string }[]; unit: string }) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / TRANSFER_PAGE));
  const p = Math.min(page, pages);
  const slice = rows.slice((p - 1) * TRANSFER_PAGE, p * TRANSFER_PAGE);
  const addr = (a: string | null | undefined) => (a ? midHash(a, 14) : "—");
  return (
    <div className="flex flex-col gap-2">
      <div role="table" aria-label="Transfers in this snapshot" className={CARD_TABLE}>
        <div role="row" className={cn(TRANSFER_GRID, TABLE_HEAD)}>
          <span role="columnheader">From</span>
          <span role="columnheader">To</span>
          <span role="columnheader" className="text-right normal-case tracking-normal">{unit}</span>
          <span role="columnheader" className={cn("text-right", TX_PHONE_HIDDEN)}>Fee</span>
          <span role="columnheader" className={TX_PHONE_HIDDEN}>Block</span>
        </div>
        {slice.map((t, i) => (
          <div role="row" key={`${t.block}:${(p - 1) * TRANSFER_PAGE + i}`} className={cn(TRANSFER_GRID, TABLE_ROW)}>
            <span role="cell" className="min-w-0 truncate font-mono text-foreground">{addr(t.from)}</span>
            <span role="cell" className="min-w-0 truncate font-mono text-foreground">{addr(t.to)}</span>
            <span role="cell" className={cn(TABLE_FIG, "whitespace-nowrap text-foreground")}>{compactDag(t.amount)}</span>
            <span role="cell" className={cn(TABLE_FIG, "whitespace-nowrap text-foreground-dim", TX_PHONE_HIDDEN)}>{compactDag(t.fee)}</span>
            <span role="cell" className={cn("min-w-0 truncate font-mono text-foreground-dim", TX_PHONE_HIDDEN)}>{shortBlockHash(t.block)}</span>
          </div>
        ))}
      </div>
      {pages > 1 && (
        <TablePager page={p} pages={pages} from={(p - 1) * TRANSFER_PAGE + 1} to={Math.min(p * TRANSFER_PAGE, rows.length)} total={rows.length} onPage={setPage} />
      )}
    </div>
  );
}

/** One signer group — the snapshot's own proof list, or the signers of its data blocks (genuinely
 *  different information: who SEALED the snapshot vs who produced the blocks inside it).
 *
 *  Which CLUSTER each group belongs to comes from `SIGNER_GROUPS`, not from a literal here: the note
 *  states the producing layer beside the count, because the count alone reads as suspicious (DOR's
 *  proof is always 3 signatures out of 20 machines — the L0 cluster IS three machines).
 *
 *  Unresolved ids degrade through the ONE shared rule (`resolveSigner`/`SIGNER_UNKNOWN`), so the raw
 *  layer says exactly what the metagraph-snapshot card and the ledger explorer say about the same
 *  id. No click affordance: an unknown machine has no card to open, and the raw layer's signer list
 *  is a reading surface, not a browse target. */
const SIGNER_PAGE = 10; // rows per page (user, 2026-10-18: "make it 10 per page" — it was 3, one quorum, from 2026-08)
/** THE SIGNERS AS ONE ROSTER (user, 2026-10-08, design D1 — `docs/superpowers/design/2026-10-08-
 *  mobile-tuning/d-signers.html`). It was two `Node | Signer id` tables, one per producing layer, and
 *  on a normal snapshot both held the same three nodes beside a signer id that was the node id's
 *  first 8 characters. Now: a row per node, a column per LAYER in production order (dL1 then L0,
 *  their codes from SIGNER_GROUPS, the one home), a check where that node signed
 *  and a dash where it did not — one mark style, the column heads are the key. The row is the
 *  NODE ID alone (user, 2026-10-19: "what 'key'? … just show the node id"): a hybrid's dL1 signing
 *  key is not shown under it — `signerRoster`'s note says why. */
function SignerRoster({ rows, dataIds, proofIds }: { rows: SignerRosterRow[]; dataIds: string[]; proofIds: string[] }) {
  // A node is named by its ALIAS where its operator registered one (user, 2026-11-30), else its id.
  const nodeNames = useNodeNames().names;
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / SIGNER_PAGE));
  const p = Math.min(page, pages);
  const slice = rows.slice((p - 1) * SIGNER_PAGE, p * SIGNER_PAGE);
  const lanes = [
    { id: "data" as const, g: SIGNER_GROUPS.dataBlocks, shown: dataIds.length > 0 },
    { id: "proof" as const, g: SIGNER_GROUPS.proof, shown: proofIds.length > 0 },
  ].filter((l) => l.shown);
  // THE CARD TABLE (user, 2026-11-30: the raw pane's tables take the cards' design): a framed,
  // banded block under a caps column row — the node, then a narrow column per layer.
  const grid = { gridTemplateColumns: `minmax(0,1fr) repeat(${lanes.length}, 3rem)` };
  return (
    <div className="flex flex-col gap-2">
      <div role="table" aria-label="Who signed this snapshot" className={CARD_TABLE}>
        <div role="row" className={cn("grid items-end gap-x-1.5", TABLE_HEAD)} style={grid}>
          <span role="columnheader" className="min-w-0 truncate">Node</span>
          {lanes.map((l) => (
            <span role="columnheader" key={l.id} className="text-center normal-case tracking-normal">
              {l.g.who.split(" ")[0]}
            </span>
          ))}
        </div>
        {slice.map((r) => {
          const w = r.res.known ? null : SIGNER_UNKNOWN[r.res.reason];
          const id = r.res.known ? r.res.row.id : null;
          const alias = r.res.known ? nodeName(nodeNames, r.res.row) : null;
          return (
            <div role="row" key={r.key} className={cn(TABLE_ROW, "grid items-center gap-x-1.5 touch:min-h-11")} style={grid}>
              <span role="cell" className="min-w-0">
                {r.res.known ? (
                  <span className="group/copy flex items-center gap-1.5 min-w-0">
                    <span className={cn("min-w-0 truncate text-foreground", !alias && "font-mono")}>{alias ?? (id ? shortHash(id) : r.res.row.label)}</span>
                    {id && <CopyButton value={id} subject="node id" />}
                  </span>
                ) : (
                  <span className="italic text-muted-foreground">{w!.label}</span>
                )}
              </span>
              {lanes.map((l) => (
                <span role="cell" key={l.id} className="text-center">
                  {r[l.id] ? (
                    <Check aria-label={`signed the ${l.g.label}`} className="inline size-3.5 text-primary-ink" />
                  ) : (
                    <Minus aria-label={`did not sign the ${l.g.label}`} className="inline size-3.5 text-muted-foreground/50" />
                  )}
                </span>
              ))}
            </div>
          );
        })}
      </div>
      <TablePager
        page={p}
        pages={pages}
        from={(p - 1) * SIGNER_PAGE + 1}
        to={Math.min(p * SIGNER_PAGE, rows.length)}
        total={rows.length}
        onPage={setPage}
      />
    </div>
  );
}

export function ChannelStatePanel() {
  // The raw layer is mounted behind the scene; it reads for the reader only while it is open.
  const rawOpen = useStore((s) => s.section === "data");
  useFeedRead(["global", "clusters", "api-geo", "exact", "api-metagraphs"], "ChannelStatePanel", rawOpen);
  const coarse = useTouch(); // the invitation names the gesture — Tap on touch
  const sel = useStore((s) => s.metaSnap);
  // The foot's hash budgets on PHONE: the line is `LABEL  hash  [copy]` in ~290px, so the budget is
  // what the label leaves — the desktop 46 cut the tail off, and the tail identifies a hash.
  const phone = useBreakpoint() === "phone";
  const hashFor = (v: string, phoneChars: number): string => (phone ? midHash(v, phoneChars) : paneHash(v));
  const deep = useStore((s) => (sel ? s.metaSnapDeep[metaSnapDeepKey(sel.globalOrdinal, sel.metaId, sel.ordinal)] : undefined));
  const following = useStore((s) => s.following);
  const selNodes = useStore((s) => s.selNodes);
  // The pinned decode's give-up timer (2026-08-08): "reading…" must terminate honestly when
  // the deep read fails. A failure is never provably permanent: the L0 LB fronts nodes with
  // DIFFERENT archival depth (genesis-era ordinals answered 200 on 2026-08-14 after 404ing the
  // day before), so the give-up copy invites a retry rather than naming a horizon.
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    setGaveUp(false);
    if (!sel || following || deep) return;
    const t = setTimeout(() => setGaveUp(true), DEEP_GIVE_UP_MS);
    return () => clearTimeout(t);
  }, [sel, following, deep]);

  const state = useMemo(() => parsePayload(deep?.state), [deep]);
  // The data TRANSACTIONS (2026-08-07 — a data metagraph's real payload: DED anchors fingerprint
  // BATCH ROOTS here while its on-chain state stays empty).
  const dataTx = useMemo(() => parsePayload(deep?.dataTx), [deep]);
  // Both lanes' shape reads are the same mechanical pass now: the data records' kinds, and the
  // state's per-key record schemas one level down (stateSchema — the DOR lesson, 2026-08-14).
  // Unified (unifyFieldKinds): records differing by an optional field are ONE schema row.
  const kinds = useMemo(() => unifyFieldKinds(payloadKinds(dataTx)), [dataTx]);
  const stateRows = useMemo(() => stateSchema(state), [state]);

  // THE CARD'S TABS, THEN SIGNERS (user, 2026-11-30: the raw pane was "missing the data blocks tab;
  // should it actually be the same component?"). One tab per layer the network runs, from the card's
  // own rule (`payloadTabs`: State always, Transactions for a cL1, Data blocks for a dL1), so the two
  // tiers of one snapshot show the same tabs with the same counts — an empty one STANDS and says so,
  // where until then the raw pane dropped any lane with nothing in it. Signers is the records tier's
  // own last tab: the card states the signer counts as facts, the list lives here.
  const layers = useStore((s) => (sel ? s.metaList.find((m) => m.id === sel.metaId)?.layers : undefined));
  const lanes = useMemo<Lane[]>(() => {
    if (!deep) return [];
    const out: Lane[] = payloadTabs(layers).map((id) => ({ id, name: PAYLOAD_LANES[id].name }));
    if (deep.signers.length > 0 || deep.dataBlockSigners.length > 0) out.push({ id: "signers", name: "Signers" });
    return out;
  }, [deep, layers]);
  // The currency blocks behind the Transactions tab — the card's own read (`useSnapshotBlocks`), asked
  // only while that tab is open over a snapshot that carried blocks.

  // The chosen lane is a REQUEST, not the truth: it falls back to the first available lane whenever
  // it isn't in this snapshot's set, so selecting a snapshot without that lane lands on a real one
  // with no effect and no flash of an empty pane.
  const [want, setWant] = useState<LaneId | null>(null);
  const active = lanes.some((l) => l.id === want) ? want! : (lanes[0]?.id ?? null);
  // Read whenever the tab STANDS, as the card does, so its count is there before it is opened.
  const tx = useSnapshotBlocks(sel?.metaId ?? "", sel?.ordinal ?? 0, rawOpen && lanes.some((l) => l.id === "transactions") && (deep?.blocks ?? 0) > 0, "ChannelStatePanel");
  // A read cached before transfers were carried lists none, never a guess.
  const transferRows = useMemo(() => (tx.blocks ?? []).flatMap((b) => (b.transfers ?? []).map((t) => ({ ...t, block: b.hash }))), [tx.blocks]);
  // Pane-level, deliberately: "show me the raw payload" is one request, not a per-lane preference,
  // so switching state↔data keeps the answer. OPEN by default (redesign 2026-08-13): this surface
  // exists for nothing but the payload and arriving took a deliberate depth change — the same
  // reasoning that makes the raw layer read on arrival — so parking the payload behind one more
  // click contradicted the surface's own contract. The disclosure stays as the way to fold the
  // tree AWAY when the shape table is all you need.
  const [raw, setRaw] = useState(true);
  // The signer roster's rows — its table, and its tab's count.
  const signerRows = useMemo(
    () => (deep ? signerRoster(selNodes, deep.metaId, deep.dataBlockSigners, deep.signers) : []),
    [deep, selNodes],
  );
  // The tick's exact row for this snapshot — the Data blocks tab's count, as on the card.
  const exactRow = useStore((s) => {
    const rows = sel ? s.snapshotExact[sel.globalOrdinal]?.rows : undefined;
    if (!sel || !rows) return null;
    return rows.find((r) => r.metaId === sel.metaId && r.ordinal === sel.ordinal) ?? rows.find((r) => r.metaId === sel.metaId && r.ordinal === 0) ?? null;
  });

  if (!sel) {
    return (
      <p className="m-auto max-w-[26ch] text-center text-label text-muted-foreground">
        {/* Names ONE gesture, on THIS surface (the empty-state rule): the chamber's tiles sit
            behind this layer, marked inert, so inviting a tile click here was unfollowable. */}
        Select a metagraph snapshot to read its contents here. Click a row in the anchor log.
      </p>
    );
  }
  const cfg = metagraphById(sel.metaId);
  const ticker = cfg?.ticker || cfg?.name || shortHash(sel.metaId);
  // An UNLISTED channel takes the set's neutral gray (user, 2026-08-14 — the head's dot minted
  // a random hue; the same rule the snapshot card fixed on 2026-08-08: no single identity can
  // speak for the mixed set, so none does).
  const hue = cfg ? identityHudCss(sel.metaId) : UNLISTED_HUE;
  // The snapshot's OWN hash, tiered like the card's foot: descriptor first, polled record behind
  // it (a pager-stepped or exact-read-built selection carries hash "").
  const net = getNetwork();
  const hash = sel.hash || (net ? snapsAtTick(net.metaSnaps, sel.metaId, sel.ts).find((r) => r.ordinal === sel.ordinal)?.hash : "") || "";

  return (
    // ⚠️ ON PHONE THE PANE IS A DOCUMENT, NOT A FRAME (user, 2026-09-02: "raw json can't be seen
    // because no scroll appears while in signers there is a scroll but its within tiny section").
    // The desktop chain below hands the lane's LEFTOVER height to one scroller — measured and
    // hard-won (see the well's own history) — but on phone the stacked wrapper is a fixed-share
    // box (DataSection's 44%) whose head + facts + tabs leave no leftover: the well got ~0 and
    // the signers scrolled inside a sliver. The wrapper already scrolls vertically there, so the
    // phone arms flip every flex-1/overflow link to NATURAL height and let the wrapper scroll the
    // whole pane as one document — the JSON well included (its first cut kept a 45vh internal
    // scroll, which past a screenful put a bar INSIDE the scrolling pane: two scrollbars, user
    // 2026-09-03; uncapped, a huge tree is just a long document, and the well's only remaining
    // scroll is sideways, for wide lines the pane cannot offer). All arms are max-[700px].
    // ONE DOCUMENT ON EVERY TIER since 2026-10-18 (RecordsSurface scrolls it): the arms that were
    // the phone's — natural heights, no inner scroller — are now the only arms.
    <div className="flex flex-col gap-3 h-auto min-h-fit">
      {/* The pane's subject head — same grammar as a card head: eyebrow + identity + ordinal. */}
      <div className="flex flex-col gap-1 flex-none">
        <span className="text-label tracking-caps uppercase text-muted-foreground">Metagraph snapshot</span>
        <span className="flex items-center gap-2 text-title font-semibold text-foreground">
          <IdentityDot hue={hue} />
          <span className="tabular-nums">{sel.ordinal.toLocaleString()}</span>
          {/* The ordinal is the title; the network qualifies it — the one ticker chip. */}
          <TickerChip text={ticker} hue={hue} />
          {/* LIVE OR PINNED, as the card head says it (user, 2026-10-09: the pinned snapshot
              "should show that also in the details pane"): the same two marks, a state
              line rather than a control — the switch stays the Global snapshot card's. */}
          <span className="ml-auto inline-flex items-center gap-1.5 text-label font-normal text-muted-foreground">
            {following ? (
              <>
                <LiveDot />
                live
              </>
            ) : (
              <PinnedMark className="text-muted-foreground" />
            )}
          </span>
        </span>
      </div>

      {!deep ? (
        // The decode rule is CLICK-scoped (user, 2026-08-07 — "decode what I click", live mode
        // is irrelevant to it): an unclicked (auto-followed) snapshot invites the read; a
        // clicked one that hasn't landed yet is genuinely reading.
        //
        // The invitation names its ROUTE and drops the word "pin" (user, 2026-08-10: "I don't
        // like the word 'pin' its not very clear to me"). Here that mattered twice over: the
        // card's own pin control is in the HUD, which this layer has marked `inert`, so the old
        // copy asked for a gesture that was not available on screen. The row in the anchor log to
        // the left IS available, and clicking it commits the same selection.
        <p className="text-label text-muted-foreground">
          {/* One verb family with the card: compressed → decompress → decompressing
              (user, 2026-08-13). */}
          {following
            // The cost is the WAIT, stated as such (user, 2026-10-19: "is this still true? … is this
            // really another extra and costly call?"): the reader never downloads the global — the
            // server reads it from the L0 nodes, a few seconds on a deep ordinal — and since the
            // same day a tick the exact read just pulled is served from that pull.
            ? `${coarse ? "Tap" : "Click"} this snapshot's row in the anchor log to decompress its payload. The read takes a few seconds, so it runs only when you ask.`
            : gaveUp
              ? "decompression failed. Reselect the row to retry: old snapshots are served by only some of the chain\u2019s nodes, so another attempt can land."
              : "decompressing…"}
        </p>
      ) : (
        <>
          {/* THE HEAD IS THE CARD'S OWN GRAMMAR, ONE LEVEL DEEPER (user, 2026-10-03 — option A of
              `docs/superpowers/design/2026-10-03-snapshot-pane-head`): a lead, three facts, the
              counters on a plate. It was five labelled rows at one weight — Timestamp, Fee,
              "Anchored" (which printed the SIZE), "Height · sub", Blocks — so the three things a
              reader comes for sat level with two bookkeeping counters, and the one relation the
              pane exists under, the global snapshot it anchored into, was never stated.

              · the LEAD says that relation, with the age as its chip (a value that moves is a
                chip, never a clause after a mid-dot);
              · four FACTS, label left and value right: when, what it cost, how big, how many blocks;
              · the chain POSITION (height, sub-height) and the references (hash, previous, state)
                share the foot below, split by a hairline. */}
          <Lead aside={relativeAge(Date.now() - Date.parse(sel.ts)) || undefined} className="flex-none">
            Anchored into global snapshot <span className="font-mono tabular-nums text-foreground">{sel.globalOrdinal.toLocaleString()}</span>
          </Lead>
          <FactGroup className="flex-none">
            {/* ⚠️ THE ABSOLUTE STAMP, to the second, in UTC (user, 2026-09-14: "add a date/time
                attribute to the snapshot details section"). The log to the left addresses this row
                by AGE — right for a column repeated down 25 rows — and the raw layer is the
                record-level rung, the one place in the app a time can be QUOTED from. UTC and it
                says so: the explorer's own stamps are UTC, so a viewer's local midnight can never
                silently re-date a snapshot. */}
            <Fact label="Time">
              {/* The reader's own clock, drawn as date · time · zone tag; UTC on hover (2026-10-07). */}
              {Number.isFinite(Date.parse(sel.ts)) ? <Stamp ms={Date.parse(sel.ts)} seconds className="text-foreground-dim" /> : <span className="text-muted-foreground">—</span>}
            </Fact>
            <Fact label="Fee paid"><span className="tabular-nums">{fmtDag(deep.fee)} $DAG</span></Fact>
            {/* "compressed" names the wire figure's basis against the lanes' decoded sizes. */}
            <Fact label="Size"><span className="tabular-nums text-foreground-dim">{fmtKB(deep.bytes / 1024)} compressed</span></Fact>
            {/* BLOCKS IS A FACT about what the snapshot carries (user, 2026-10-08: "blocks as fact,
                it's not chain position"), so it reads with the others; Height and Sub-height are
                WHERE it sits in its chain and joined the references in the foot (design C1). The
                caps-mono plate that held all three between the facts and the tabs is gone. */}
            <Fact label="Blocks"><span className="tabular-nums text-foreground-dim">{deep.blocks.toLocaleString()}</span></Fact>
          </FactGroup>

          {/* THE IDLE LINE, the card's own remark in the same lead position (user, 2026-08-14):
              the read landed and no payload lane holds anything — the bytes are the envelope and
              the proofs the SIGNERS tab below lists. Verified, never guessed: the pane always
              decompresses on arrival, so this renders only over a real read. */}
          {deep.blocks === 0 && deep.dataTxCount === 0 && !exactRow?.dataBlocks && deep.dataBlockSigners.length === 0 && !nonEmpty(dataTx) && stateRows.length === 0 && !nonEmpty(state) && !deep.stateProof && deep.stateBytes === 0 && (
            <p className="flex-none text-label text-muted-foreground">
              An idle snapshot: it anchored only its envelope and proofs.
            </p>
          )}

          {active == null ? (
            // Facts but no payload, stated rather than left as an empty frame (rule 10).
            <p className="flex-none text-label text-muted-foreground">
              this snapshot carries no state, data or proofs we could decode
            </p>
          ) : (
            // ⚠️ TABS, NOT A TOGGLE GROUP (2026-09-01). They looked and behaved alike, but a
            // toggle group announces "three buttons, one pressed" while this is a tablist over
            // three panels — so AT never learned that the region below belongs to the pressed
            // chip, and arrow-key navigation between the lanes did not exist. Radix pairs each
            // trigger to its panel by id and gives the roles and the keyboard for free. The LOOK
            // is unchanged: every class below is the one the toggle group wore.
            <Tabs
              value={active}
              onValueChange={(v) => { if (v) setWant(v as LaneId); }}
              // The shadcn root ships `flex flex-col gap-2`; this axis owns the pane's remaining
              // height and its tabs sit flush on the box, so both are overridden here.
              className="flex-none gap-0"
            >
              {/* The lane axis: THE CARD'S TABS, one recipe (`components/cabinetTabs.ts`). The metagraph
                  snapshot card and this pane are the same subject one tier apart, so since 2026-11-30
                  (user: "the tabs in this raw section also need the same design changed we did recently
                  on the cards") their lanes are the same control — counted tabs over the underline row,
                  the open lane's content in the plate below. The counts came back with that: the 2026
                  cabinet dropped them because a bare number beside a word did not read as a count;
                  stacked over the name, as on the card, it does. */}
              <TabsList
                // `line` is the only variant that does not paint a `bg-muted` track behind the tabs.
                variant="line"
                className={CABINET_LIST}
                aria-label="Which part of the snapshot to read"
              >
                {/* THE CARDS' COUNTED TABS (user, 2026-11-30: "the tabs in this raw section also need the
                    same design changed we did recently on the cards"): equal columns, each figure over
                    its name (`CABINET_COUNT_TAB`, `CountTabLabel`) — the keys of the state, the data
                    blocks, the nodes that signed. An unknown count holds its line. */}
                {lanes.map((l) => (
                  <TabsTrigger key={l.id} value={l.id} className={cn(CABINET_TRIGGER, CABINET_COUNT_TAB)}>
                    <CountTabLabel
                      count={
                        l.id === "state" ? stateRows.length
                        : l.id === "data" ? (exactRow?.dataBlocks ?? (deep.dataTxCount === 0 && !nonEmpty(dataTx) ? 0 : null))
                        : l.id === "transactions" ? (deep.blocks === 0 ? 0 : tx.blocks ? transferRows.length : null)
                        : signerRows.length
                      }
                      name={l.name}
                    />
                  </TabsTrigger>
                ))}
              </TabsList>

              {/* ONE scroll region, and it takes the whole remaining pane — the point of the axis:
                  an opened tree grows INSIDE this box instead of pushing its sibling out of view.
                  Every lane below is note → table → raw disclosure, in that order. `.slim-scroll`
                  is the app's one scrollbar recipe: an opened JSON tree genuinely scrolls both
                  ways, and the platform default read as a browser part laid over the glass.
                  ⚠️ The box itself does NOT scroll — it is the flex COLUMN the one scroller sizes
                  against, and each lane names which of its parts that scroller is (the payload
                  lanes hand it to the open tree, the signer lane keeps it). Two nested `auto`
                  regions is the double scrollbar this replaced. */}
              {/* The tab row's baseline hairline is this box's TOP edge — the content wears the
                  matching side/bottom hairlines (user, 2026-08-16: "the tabs look disconnected
                  from the content"), so the active tab visibly opens INTO the bounded panel
                  (its panel-solid fill already bridges the baseline). Same border weight as the
                  tabs' own (border/50); bottom corners pick up the pane radius. */}
              {/* THE CARD'S TAB PANEL (`CARD_TAB_PANEL`, user 2026-11-30 — the cards' design): the open
                  tab's content stands in a plate hanging off the tab row, so the references below it
                  read as the snapshot's own. */}
              <div className={cn(CARD_TAB_PANEL, "flex-none flex flex-col overflow-visible")}>
                {/* ⚠️ EVERY LANE'S PANEL MUST CARRY THE FLEX CHAIN THE PLAIN DIV DID. `TabsContent`
                    inserts a layer between the bordered box and the lane body, so `min-h-0 flex
                    flex-col` has to continue through it — the raw-JSON well below sizes against
                    an unbroken column, and a single default `block` in the middle hands the
                    scrolling straight back to the box. */}
                <TabsContent value="state" className="min-h-0 flex flex-col gap-2">
                    {/* WHAT THE LANE IS, in plain words (user, 2026-11-19 — `payloadKinds`' lane sentences). */}
                    <p className="m-0 text-label text-muted-foreground">{STATE_LANE_LEAD}</p>
                    {stateRows.length > 0 && (
                      <div className="flex-none">
                        <SchemaRows
                          header="Schema"
                          rows={stateRows.map((r) => ({ label: r.key, count: r.count, kinds: r.kinds }))}
                        />
                      </div>
                    )}
                    {state != null && <RawSection open={raw} onToggle={() => setRaw((o) => !o)} data={state} />}
                    {stateRows.length === 0 && !nonEmpty(state) && !deep.stateProof && <LaneNone />}
                    {/* THE STATE'S PROOF, under the record it vouches for (it was the foot's "State
                        hash" until 2026-11-19): a fingerprint of the record kept off chain. */}
                    {deep.stateProof && (
                      <div className="flex items-center justify-between gap-2.5">
                        <span className="min-w-0 truncate text-label text-muted-foreground">{STATE_PROOF_LABEL}</span>
                        <span className="shrink-0 inline-flex items-center gap-1 font-mono text-label text-foreground-dim">
                          {hashFor(deep.stateProof, 14)}
                          <CopyButton value={deep.stateProof} subject="state proof" always className="my-0" />
                        </span>
                      </div>
                    )}
                </TabsContent>
                <TabsContent value="data" className="min-h-0 flex flex-col gap-2">
                    <p className="m-0 text-label text-muted-foreground">{DATA_LANE_LEAD}</p>
                    {/* The data lane's NOTE: the payload's own weight, the same fact the state
                        lane leads with (the tab's count is the record COUNT, a different number).
                        Without it this lane opened on a bare table header while its two siblings
                        opened on a note — the uniform body's first part, missing. */}
                    {kinds.length > 0 && (
                      <div className="flex-none">
                        <SchemaRows
                          header="Schema"
                          rows={kinds.map((k) => ({
                            // The union field-kind row is named `records` (the card's word); a
                            // wrapper kind is its own name and carries no chips to open.
                            label: k.fields ? "records" : k.kind,
                            mono: !k.fields,
                            count: k.count,
                            kinds: [k],
                          }))}
                        />
                      </div>
                    )}
                    {dataTx != null && <RawSection open={raw} onToggle={() => setRaw((o) => !o)} data={dataTx} />}
                    {kinds.length === 0 && !nonEmpty(dataTx) && <LaneNone />}
                </TabsContent>
                <TabsContent value="transactions" className="min-h-0 flex flex-col gap-2">
                    <p className="m-0 text-label text-muted-foreground">{TRANSACTIONS_LANE_LEAD}</p>
                    {deep.blocks === 0 ? (
                      <LaneNone />
                    ) : tx.blocks ? (
                      <>
                        {transferRows.length > 0 ? <TransferTable rows={transferRows} unit={unitOf(sel.metaId)} /> : <LaneNone />}
                        <RawSection open={raw} onToggle={() => setRaw((o) => !o)} data={tx.blocks} />
                      </>
                    ) : tx.missed ? (
                      <p className="m-0 text-label text-muted-foreground italic">The blocks could not be read just now.</p>
                    ) : (
                      <p className="m-0 text-label text-muted-foreground italic">reading…</p>
                    )}
                </TabsContent>
                <TabsContent value="signers" className="min-h-0 flex flex-col gap-3 overflow-visible">
                    {/* dL1 FIRST, L0 AFTER (user, 2026-08-14): the production order — the data
                        blocks are signed by their dL1 producers before the L0 cluster seals the
                        snapshot around them, so the lane reads in the order the signatures were
                        actually made. */}
                    <SignerRoster key={metaSnapDeepKey(deep.globalOrdinal ?? sel.globalOrdinal, deep.metaId, sel.ordinal)} rows={signerRows} dataIds={deep.dataBlockSigners} proofIds={deep.signers} />
                </TabsContent>
              </div>
            </Tabs>
          )}

          {/* THE REFERENCE STRIP (redesign 2026-08-13): the snapshot's chain references — what it
              links to, what it proves — at the pane's bottom edge, where references sit in every
              card. Out of the reading path (they were the grid's second row and a caps note's
              tail), one register (FootRow: micro caps label, mono value), each with the shared
              copy control. Pinned below the scroll region, so an opened tree never buries them. */}
          {(
            // The card FOOT's ground (user, 2026-08-13): same tier — look-up references with the
            // copy control — so the same `--panel-plate` lift under it, as a rounded plate at the
            // pane's own scale (the card bleeds to its panel edge; the pane's edge is the layer's,
            // several containers up, so the plate sits as a block rather than a bleed).
            // THE SAME SET AS THE CARD'S FOOT (user, 2026-08-13 — "hash is missing; re-use and
            // ensure they are the same attributes"): Hash · Parent · State proof, the artifact's
            // chain identity in the card's own order and tiering — the descriptor's hash first,
            // the polled record behind it (the pager-sibling lesson from the card's foot).
            // ⚠️ The plate's own padding BLEEDS (-mx), so the rows keep the pane's shared value
            // edge (user, 2026-08-15 — "the right alignment looks wrong": every value column in
            // the pane ends on one right edge, and the hash values sat 10px short of it because
            // the padding was carried INSIDE the content box; same arithmetic as the rail Foot's
            // full-bleed, at the pane's scale).
            // ⚠️ The value-edge bleed (-mx) stands down on phone (user, 2026-09-02: "the hash section
            // has a horizontal scrollbar"): the stacked wrapper's overflow-y-auto forces its
            // x-axis from visible to auto, so the 10px the plate reaches past the pane became a
            // horizontal scroll axis. Un-bled, the plate's inner padding matches the tab box's
            // own inset, so the values still share an edge — the tab box's, which is the pane's
            // visible frame on that tier.
            <div className="flex-none flex flex-col gap-1 rounded-md bg-[var(--panel-plate)] px-2.5 py-2">
              {/* CHAIN POSITION first, then the hashes, a subtle hairline between the two kinds
                  (user, 2026-10-08, C1). Positions are values, not references to carry out, so
                  they take no copy control. */}
              <FootRow label="Height" value={deep.height.toLocaleString()} />
              <FootRow label="Sub-height" value={deep.subHeight.toLocaleString()} />
              {(hash || deep.lastSnapshotHash) && <div aria-hidden className="h-px my-1 bg-border/50" />}
              {hash && <FootRow label="Hash" value={hashFor(hash, 24)} copy={hash} />}
              {deep.lastSnapshotHash && (
                <FootRow label="Previous hash" value={hashFor(deep.lastSnapshotHash, 15)} copy={deep.lastSnapshotHash} />
              )}
              {/* (The state's proof moved into the State lane, under the record — 2026-11-19.) */}
            </div>
          )}
        </>
      )}
    </div>
  );
}

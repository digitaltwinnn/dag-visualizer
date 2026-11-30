"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";
import type { NodeRow } from "@/src/data/types";
import { useStore } from "@/src/store/store";
import { viewNetwork } from "@/src/engine/domain/viewNetwork";
import { metagraphById, filterAccent, shortHash } from "@/src/data/network";
import { buildRoster, groupRosterByCountry, groupRosterByNetwork, sortRoster, type RosterCountryGroup, type RosterRow, type RosterSortKey } from "@/src/data/roster";
import { compareComposition, compositionRows } from "@/src/data/composition";
import { hoverKeyOf } from "@/src/data/hoverSubject";
import { nodeSelectActions } from "@/src/engine/domain/pickActions";
import { applyClickActions } from "@/src/store/applyClickActions";
import { IdentityDot, QualifierChip, RoleChips } from "@/components/inspector/parts";
import { COUNTRY_ICON, PROVIDER_ICON } from "@/components/icons";
import { tickerOf } from "@/components/explorer/nodeRow";
import { selectionHue } from "@/components/selection";
import { cn } from "@/lib/utils";
import { useBreakpoint } from "@/components/useBreakpoint";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFeedRead } from "@/components/useFeedRead";
import { nodeName, useNodeNames } from "@/components/useNodeNames";
import GroupPlate from "@/components/datasection/GroupToggle";

// The hyper/geo data table (spec 2026-08-01): the NODE ROSTER — a flat, sortable, denser
// projection of the same `selNodes` the explorers browse (complementary, not a replacement).
// Column order is the view's lens: geo leads with location, hyper with network/architecture.
// A row click commits the NODE (nodeSelectActions: ancestry→inspect; re-click deselects) and
// NEVER the filter, in any view (user, 2026-09-29) — the top bar is where a network is committed;
// it commits silently — flip the RAW switch back to see the card/camera. Row hover
// glows the node's 3D shells (hoverNodeId, outward-only — the cohort-row convention).
// ⚠️ PHONE STANDS COLUMNS DOWN, BY THE ANCHOR LOG'S OWN RULE (2026-09-02; the log's COLUMNS
// note has the full argument): measured, this table ran 1017px inside a 390px viewport — three
// of seven columns visible, the rest behind a sideways scroll, which on a roster you SCAN is
// worse than showing less of each row. What stays is what IDENTIFIES a node under the view's
// own lens — geo: where it is and which node (country, network, id — city measured 125px and is
// the country's qualifier, stated on the node card one tap away); hyper: what it is in the
// architecture (network, id, layer). Provider and the off-lens locations are facts
// ABOUT the node, stated in full on the same card. `phone` is per-view because the lens is:
// geo's layer is hyper's identity column and vice versa.
/** The group plate's look (design B1, shared with the Snapshots log's global plate): an
 *  accent-tinted band over an accent hairline; the hover lifts the tint like the log's. */
const PLATE =
  "h-[34px] px-1.5 rounded-t-md border-b border-[color-mix(in_oklch,var(--primary)_35%,transparent)] bg-[color-mix(in_oklch,var(--primary)_9%,var(--panel-plate))] hover:bg-[color-mix(in_oklch,var(--primary)_14%,var(--panel-plate))] text-muted-foreground transition-colors";
const PHONE_HIDDEN = "max-[700px]:hidden"; // one class on head + body cells, so a column can never half-hide
const COLS: Record<"hyper" | "geo", { key: RosterSortKey; label: string; phone?: false }[]> = {
  geo: [
    { key: "country", label: "Country" },
    { key: "city", label: "City", phone: false },
    { key: "isp", label: "Provider", phone: false },
    { key: "net", label: "Network" },
    { key: "id", label: "Node" },
    { key: "layer", label: "Layer", phone: false },
  ],
  hyper: [
    { key: "net", label: "Network" },
    { key: "id", label: "Node" },
    { key: "layer", label: "Layer" },
    { key: "isp", label: "Provider", phone: false },
    { key: "country", label: "Country", phone: false },
    { key: "city", label: "City", phone: false },
  ],
};

export default function NodeRosterTable({ mode }: { mode: "hyper" | "geo" }) {
  // The raw layer is mounted behind the scene; it reads for the reader only while it is open.
  const rawOpen = useStore((s) => s.section === "data");
  useFeedRead(["clusters", "api-metagraphs", "api-geo"], "NodeRosterTable", rawOpen);
  const selNodes = useStore((s) => s.selNodes);
  const metaList = useStore((s) => s.metaList);
  const filter = useStore(viewNetwork);
  const live = useStore((s) => s.live);
  const inspect = useStore((s) => s.inspect);
  const setHoverNodeId = useStore((s) => s.setHoverNodeId);
  const [sort, setSort] = useState<{ key: RosterSortKey; dir: 1 | -1 }>({ key: COLS[mode][0].key, dir: 1 });
  // HYPERGRAPH'S TIE-BREAK IS COMPOSITION (user, 2026-10-08): under the sorted column — the network
  // by default — nodes run widest make-up first, then the dedicated layers in the vocabulary order,
  // the phone plates' own order (`groupRosterByNetwork`). Stable sorts compose, so the inner order
  // survives the outer one. Geography keeps place first.
  const built = buildRoster(selNodes, metaList);
  // A node is named by its ALIAS where its operator registered one (user, 2026-11-30), so the Node
  // column shows and sorts the alias, else the id — matched over every id the row merged.
  const nodeNames = useNodeNames().names;
  const aliasOf = (r: RosterRow) => nodeName(nodeNames, { ids: r.recs.flatMap((x) => x.ids?.length ? x.ids : x.id ? [x.id] : []) });
  const rows = sortRoster(mode === "hyper" ? [...built].sort((a, b) => compareComposition({ roles: a.roles }, { roles: b.roles })) : built, sort.key, sort.dir, aliasOf);
  // GEOGRAPHY ON PHONE IS GROUPED BY COUNTRY, place first (design E1, 2026-10-08): the phone has
  // no column heads to sort by, so the grouping IS its order. Desktop keeps the sortable table.
  // HYPERGRAPH ON PHONE IS GROUPED BY NETWORK, layers first (design F1, same day): a machine on two
  // networks is a row under each, carrying THAT network's record — what its click commits, what
  // its hover glows, and the roles its row states.
  // …AND GEOGRAPHY IS GROUPED BY COUNTRY ON EVERY TIER (user, 2026-10-25: "I like the grouping on
  // phone for geo … can't we do exactly the same for normal and tablet view?"), whenever the
  // order is the country's — the Snapshots log's rule exactly: grouped, the Country column steps
  // aside (the plate says it once); a click on another header sorts the flat table, and the
  // Country header is the way back to the groups.
  const phone = useBreakpoint() === "phone";
  const geoPhone = mode === "geo" && (phone || sort.key === "country");
  const hyperPhone = phone && mode === "hyper";
  const cols = geoPhone && !phone ? COLS.geo.filter((c) => c.key !== "country") : COLS[mode];
  // A group the reader folded (both list kinds), keyed by its plate; open by default.
  // FOLDED BY DEFAULT ON THE PHONE (user, 2026-10-25: "collapse by default on phone? less space"):
  // `folded` holds the groups the reader TOGGLED away from the tier's default — open on the wider
  // tiers, folded on the phone, where a list of headers is the overview and a tap opens one.
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  // A group holding the committed node starts open (review, 2026-10-25): folded, the row the scene
  // just committed sat hidden under its plate.
  const inspectedKey = hoverKeyOf(inspect);
  const selRow = inspectedKey == null ? undefined : rows.find((r) => r.recs.some((x) => hoverKeyOf(x.pick) === inspectedKey));
  const autoOpen = new Set<string>(selRow ? [`cc:${selRow.node.country || "unlocated"}`, ...selRow.nets.map((id) => `net:${id}`)] : []);
  const isFolded = (k: string) => folded.has(k) !== (phone && !autoOpen.has(k));
  const toggleFold = (k: string) =>
    setFolded((f) => {
      const n = new Set(f);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  type Item =
    | { head: RosterCountryGroup }
    | { net: { netId: string; count: number } }
    | { row: RosterRow; rec?: NodeRow; recs?: NodeRow[]; roles?: string[]; netId?: string };
  const items: Item[] = geoPhone
    ? groupRosterByCountry(rows).flatMap((g) => [{ head: g }, ...(isFolded(`cc:${g.key}`) ? [] : g.rows.map((row) => ({ row })))])
    : hyperPhone
      ? groupRosterByNetwork(rows).flatMap((g) => [
          { net: { netId: g.netId, count: g.entries.length } },
          ...(isFolded(`net:${g.netId}`) ? [] : g.entries.map((e) => ({ row: e.row, rec: e.rec, recs: e.recs, roles: e.roles, netId: g.netId }))),
        ])
      : rows.map((row) => ({ row }));

  if (rows.length === 0) {
    const cfg = metagraphById(filter);
    return (
      <p className="m-auto text-label text-muted-foreground">
        {!live ? "NO SIGNAL" : cfg ? `${cfg.name} has no locatable nodes.` : "Acquiring nodes…"}
      </p>
    );
  }

  const cell = (r: RosterRow, key: RosterSortKey) => {
    switch (key) {
      case "net":
        // EVERY NETWORK ON THE MACHINE, EACH AS ITS DOT AND TICKER (user, 2026-09-29: "just show
        // both tickers, so DAG and UP, both with their coloured bullet, consistently") — the anchor
        // log's own network-column treatment, so a single-network row reads "● DOR" and a
        // co-located one "● UP ● DAG", primary first. The full names ride the hover.
        return (
          <span
            className="flex items-center gap-3"
          >
            {r.nets.length === 0
              ? "—"
              : r.nets.map((id) => (
                  <span key={id} className="inline-flex items-center gap-2">
                    <IdentityDot hue={filterAccent(id)} />
                    {tickerOf(id)}
                  </span>
                ))}
          </span>
        );
      case "id":
        // The SHORT hash, the explorer's `NodePickerRow` treatment (2026-08-02): the full 64-char
        // id is `whitespace-nowrap` in a table cell, so it blew the NODE column — and with it the
        // table — past the raw layer's width. The id is a reference, not a reading column; the
        // full hash stays one hover away.
        // Phone tightens the short form once more (8…6 → 6…4): still a recognizable handle —
        // the full id stays on the hover title and the node card — and the 29px it frees is what
        // keeps the four surviving columns out of sideways scroll.
        {
          // An ALIAS names the node instead (user, 2026-11-30), capped so a long handle cannot widen
          // the column the short id was cut to fit.
          const alias = aliasOf(r);
          if (alias)
            return (
              <span className="flex items-center min-w-0 text-foreground-dim">
                <span className="max-w-[24ch] truncate">{alias}</span>
                {r.ids.length > 1 && <span className="ml-1.5 flex-none text-muted-foreground">+{r.ids.length - 1}</span>}
              </span>
            );
        }
        return (
          <span className="font-mono tabular-nums text-foreground-dim">
            {r.node.id ? (
              <>
                <span className="max-[700px]:hidden">{shortHash(r.node.id)}</span>
                <span className="min-[700px]:hidden">{`${r.node.id.slice(0, 6)}…${r.node.id.slice(-4)}`}</span>
              </>
            ) : (
              r.node.label
            )}
            {/* A machine that reports a different id to each network it serves: the rest are
                counted, never dropped (the full list rides the title). */}
            {r.ids.length > 1 && <span className="ml-1.5 text-muted-foreground">+{r.ids.length - 1}</span>}
          </span>
        );
      case "layer": {
        // The shared composition vocabulary (the node card's subtitle idiom): the make-up word
        // plus its layer codes as pills — never a raw role array.
        // The MACHINE's roles — the union across its merged records, so a machine serving two
        // networks states everything it runs.
        const comp = compositionRows([{ roles: r.roles, layer: r.node.layer }])[0];
        // The chips stand down on phone (the word stays): the make-up word is the summary this
        // column exists to say, the codes are its detail — and at 150px the pair was the widest
        // cell in hyper's phone roster. Never the inverse: codes without the word would be the
        // raw role array this column's convention exists to prevent.
        return comp ? (
          <span className="flex items-center gap-2">
            {comp.label}
            <span className="max-[700px]:hidden"><RoleChips codes={comp.codes} /></span>
          </span>
        ) : (
          "—"
        );
      }
      case "country":
        return r.node.country || "—";
      case "city":
        return r.node.city ?? "—";
      case "isp":
        return r.isp ? `${r.isp}${r.asn ? ` (${r.asn})` : ""}` : "—";
    }
  };

  return (
    // `max-[700px]:mt-8`: the phone list has no header row, which is what used to sit beside the
    // panel's × — without the room the close mark covered the first row's right end.
    <>
    {/* THE PHONE LIST NAMES ITSELF (user, 2026-10-07 — option B): the table has no header row on a
        phone, which left the panel's × alone on an empty line. That line now says what the list is
        and how many, with the × at its end. */}
    <p className="min-[700px]:hidden m-0 h-9 flex items-center gap-2 pr-10 border-b border-border text-body">
      <span className="font-medium text-foreground">Nodes</span>
      <span className="tabular-nums text-muted-foreground">{rows.length}</span>
    </p>
    <ScrollArea className="flex-1 min-h-0">
      <Table className="max-[700px]:block max-[700px]:[&_tbody]:block max-[700px]:[&_tr]:grid">
        <TableHeader className="sticky top-0 z-10 bg-[var(--panel-solid)] backdrop-blur-md max-[700px]:hidden">
          <TableRow className="border-border">
            {cols.map((c) => (
              <TableHead
                key={c.key}
                className={cn(c.phone === false && PHONE_HIDDEN)}
                aria-sort={sort.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
              >
                <button
                  type="button"
                  className="flex items-center gap-1 text-label uppercase tracking-caps text-muted-foreground hover:text-foreground cursor-pointer"
                  onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? ((s.dir * -1) as 1 | -1) : 1 }))}
                >
                  {c.label}
                  {sort.key === c.key &&
                    (sort.dir === 1 ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />)}
                </button>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((it) => {
            if ("head" in it) {
              const g = it.head;
              // The COUNTRY PLATE — the snapshot list's group header (design B1), so a group reads
              // the same in every raw list. Not a target: the country is the scene's own rung, and
              // a header that committed it would be a second way to write it from the raw layer.
              return (
                <TableRow key={`cc:${g.key}`} className="border-0 hover:bg-transparent">
                  <TableCell colSpan={cols.length} className="p-0 pt-2.5 max-[700px]:px-0">
                    <GroupPlate open={!isFolded(`cc:${g.key}`)} onToggle={() => toggleFold(`cc:${g.key}`)} className={PLATE}>
                      <span className="text-body font-medium text-foreground">{g.country ?? "Unlocated"}</span>
                      <span className="ml-auto text-label tabular-nums text-foreground-dim">{g.rows.length}</span>
                    </GroupPlate>
                  </TableCell>
                </TableRow>
              );
            }
            if ("net" in it) {
              const { netId, count } = it.net;
              // The NETWORK PLATE — the same group header as the country plate above and the
              // snapshot list's (B1). Not a target: committing a network is the top bar's alone.
              return (
                <TableRow key={`net:${netId}`} className="border-0 hover:bg-transparent">
                  <TableCell colSpan={cols.length} className="p-0 pt-2.5 max-[700px]:px-0">
                    <GroupPlate open={!isFolded(`net:${netId}`)} onToggle={() => toggleFold(`net:${netId}`)} className={PLATE}>
                      <IdentityDot hue={filterAccent(netId)} />
                      <span className="text-body font-medium text-foreground truncate">{metagraphById(netId)?.name ?? (netId === "dag" ? "DAG" : tickerOf(netId))}</span>
                      <span className="ml-auto text-label tabular-nums text-foreground-dim">{count}</span>
                    </GroupPlate>
                  </TableCell>
                </TableRow>
              );
            }
            const r = it.row;
            const own = "rec" in it ? it.rec : undefined;
            // The records this row stands for: in a network group, the machine's records IN THAT
            // network; otherwise every record merged into the row.
            const mine = "recs" in it && it.recs ? it.recs : r.recs;
            // A MERGED row is selected when ANY of its records is (a DAG bead committed in the scene
            // is this row as much as the metagraph record leading it), and its click then acts on
            // THAT record — so the re-click deselects what is committed rather than committing the
            // primary on top of it.
            const inspected = hoverKeyOf(inspect);
            const hit = inspected == null ? undefined : mine.find((x) => hoverKeyOf(x.pick) === inspected);
            const selected = hit != null;
            const commit = () =>
              applyClickActions(nodeSelectActions((hit ?? own ?? r.node).pick, { mode, currentFilter: filter, deselect: selected, commitNetwork: false }));
            const hoverId = (own ?? r.node).id;
            const hue = "netId" in it && it.netId ? it.netId : r.netId;
            return (
              <TableRow
                key={"netId" in it && it.netId ? `${r.key}|${it.netId}` : r.key}
                // The committed-selection language, bent to a table: the `--sel-bg` wash alone — the
                // ✓ retired on 2026-10-07 (user: "obsolete as the whole row is highlighted"). (SELECTED_ROW's box-shadow ring is skipped on purpose — a
                // box-shadow doesn't paint on a border-collapsed table row.)
                // Hover in the node's network hue (user, 2026-09-26) — the anchor log's recipe.
                className={cn(
                  "cursor-pointer text-body hover:bg-[color-mix(in_oklch,var(--row-hue,var(--primary))_12%,transparent)]",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)] focus-visible:outline-offset-[-2px]",
                  selected && "bg-[var(--sel-bg)] text-foreground",
                )}
                // A <tr> is not natively focusable — tabIndex + Enter/Space give the keyboard the
                // same commit the click makes, and focus previews what hover previews.
                tabIndex={0}
                // The selection follows the subject's identity (selection.tsx · selectionHue).
                style={{
                  ...(hue ? { "--row-hue": filterAccent(hue) } : {}),
                  ...(selected && hue ? selectionHue(filterAccent(hue)) : {}),
                } as CSSProperties}
                onMouseEnter={() => hoverId && setHoverNodeId(hoverId)}
                onMouseLeave={() => setHoverNodeId(null)}
                onFocus={() => hoverId && setHoverNodeId(hoverId)}
                onBlur={() => setHoverNodeId(null)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault(); // Space must not scroll the pane
                    commit();
                  }
                }}
                onClick={commit}
              >
                {cols.map((c) => (
                  <TableCell key={c.key} className={PHONE_HIDDEN}>{cell(r, c.key)}</TableCell>
                ))}
                {hyperPhone ? (
                  // LAYERS FIRST (design F1): the make-up word and its layer codes — what this node
                  // runs in THIS network — at the left, the short id at the right edge. One line:
                  // the place is Geography's lens (E1) and the node card's, one tap away.
                  <TableCell className="py-1.5 whitespace-normal">
                    <span className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 min-h-8">
                      {(() => {
                        const comp = compositionRows([{ roles: it.roles ?? r.roles, layer: (own ?? r.node).layer }])[0];
                        return (
                          <span className="flex items-center gap-2 min-w-0 text-foreground">
                            <span className="truncate">{comp?.label ?? "Unknown"}</span>
                            {comp && <RoleChips codes={comp.codes} />}
                          </span>
                        );
                      })()}
                      {(() => {
                        // An ALIAS in the plain face, capped; else the short id in mono (review, 2026-11-30).
                        const alias = nodeName(nodeNames, own ?? r.node);
                        return alias ? (
                          <span className="max-w-[16ch] truncate text-label text-foreground-dim">{alias}</span>
                        ) : (
                          <span className="font-mono tabular-nums text-label text-foreground-dim">
                            {hoverId ? `${hoverId.slice(0, 6)}…${hoverId.slice(-4)}` : (own ?? r.node).label}
                          </span>
                        );
                      })()}
                    </span>
                  </TableCell>
                ) : geoPhone ? (
                  // PLACE FIRST (design E1): the city, its provider beneath; WHO it is at the right
                  // edge, the network over the short id. The country is the plate above, and the
                  // make-up chip is Hypergraph's lens — the node card states it one tap away.
                  <TableCell className="min-[700px]:hidden py-1.5 whitespace-normal">
                    {/* Phone-only, like the other branch's cells: `geoPhone` is also true on a wider
                        tier whenever the list is grouped by country, where the columns carry the row. */}
                    <span className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 min-h-10">
                      <span className="flex flex-col min-w-0">
                        <span className="truncate text-foreground">{r.node.city ?? "Unknown city"}</span>
                        <span className="truncate text-label text-muted-foreground">{r.isp ?? "Unknown provider"}</span>
                      </span>
                      <span className="flex flex-col items-end gap-0.5 text-label">
                        {cell(r, "net")}
                        {cell(r, "id")}
                      </span>
                    </span>
                  </TableCell>
                ) : (
                <>
                {/* ONE FACT PER LINE ON PHONE (user, 2026-10-07 — the raw phone pass: "1 per row
                    looks clean, keep the tag also", then "add the icon to each"). The first line is
                    WHO — network, node id, and the make-up as the head's own qualifier chip — and
                    each fact below takes a line of its own, led by the kind mark the cards use for
                    it (the country pin, the provider rack). Nothing to separate, so no mid-dot and
                    no wrapping run of three facts; nothing stands down. */}
                <TableCell className="min-[700px]:hidden pb-0.5">
                  <span className="flex items-center gap-3">
                    {cell(r, "net")}
                    {cell(r, "id")}
                    <span className="ml-auto flex items-center gap-2">
                      {(() => {
                        const comp = compositionRows([{ roles: r.roles, layer: r.node.layer }])[0];
                        return comp ? <QualifierChip>{comp.label}</QualifierChip> : null;
                      })()}
                    </span>
                  </span>
                </TableCell>
                <TableCell className="min-[700px]:hidden pt-0 pb-2 text-label whitespace-normal">
                  {(() => {
                    const place = [r.node.city, r.node.country].filter(Boolean).join(", ");
                    const line = (Icon: LucideIcon, text: string, ink: string) => (
                      <span className={cn("flex items-center gap-1.5 min-w-0", ink)}>
                        <Icon aria-hidden className="size-3 flex-none opacity-70" />
                        <span className="truncate">{text}</span>
                      </span>
                    );
                    return (
                      <span className="flex flex-col gap-0.5">
                        {line(COUNTRY_ICON, place || "Unlocated", "text-muted-foreground")}
                        {/* ONE INK for both facts, the darker one (user, 2026-10-07): they are peers, told apart by
                            their marks, not ranked by a colour step. */}
                        {line(PROVIDER_ICON, r.isp ?? "Unknown provider", "text-muted-foreground")}
                      </span>
                    );
                  })()}
                </TableCell>
                </>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </ScrollArea>
    </>
  );
}

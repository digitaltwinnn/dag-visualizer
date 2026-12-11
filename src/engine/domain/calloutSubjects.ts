import type { LedgerRegister } from "@/src/store/mode";
import type { PlantId } from "./plantLayout";
import { drawsDataBlocks, readsBlockWindow } from "./viewPolicy";

// WHICH SUBJECT THE SNAPSHOTS VIEW LABELS ON THE SCENE (2026-11-07, user: the Data block "has no
// callout yet, instead I see both global and metagraph snapshot callouts", and in Transaction blocks
// the block label stood "even if the metagraph rung is selected" — "needs proper code and testing";
// 2026-11-08: "Two callouts is too much in the snapshot view, 1 callout that relates to the subject,
// nothing else"). The decision used to live twice, inline: `SceneCallout` chose the MODEL and
// `CalloutSync` chose the ANCHOR, each with its own chain of ifs, and the two drifted by register.
// This is the one chain both consult: the component draws the label it names, the projector anchors
// the same subject, so a label can never point at one thing while naming another.
//
// ONE LABEL, THE BOX'S: the open card is the subject, so its label is the scene's one — the Global
// snapshot card's bar, the Metagraph snapshot card's tile, the Transaction block's place, the Data
// block's mark on its tile, the Metagraph card's lane (else, with no lane, the snapshot inside it,
// else the global). With no subject card open (the note is the box, or none is), the register's
// REST card (`REGISTER_REST` — the card the note folds onto; user, 2026-11-09, after a morning on the
// register's own subject: "for view-mode metagraph snapshots and data blocks the default callout when
// AI cards is shown should be the global snapshot"): the live block in Transaction blocks (the live
// global is not drawn there, D3), else the snapshot, else the lane; the global snapshot in the other
// two, else the snapshot, else the lane. The pair's second label (2026-10-03, the global under the
// snapshot) is retired.

export type CalloutSubject = "global" | "block" | "dataBlock" | "metaSnap" | "lane" | null;

export interface CalloutSubjectInput {
  register: LedgerRegister;
  boxedCard: string | null;
  hasSnap: boolean;
  hasMetaSnap: boolean;
  hasBlock: boolean;
  hasDataBlock: boolean;
  /** The network the chamber resolves against HAS A LANE to point at (not all, the DAG, or the
   *  unlisted set — `ledgerNetwork`, then the lane test both owners already applied). */
  lane: boolean;
}

/** The one subject the scene labels, or null for no label. */
export function calloutSubject(i: CalloutSubjectInput): CalloutSubject {
  const inBlocks = readsBlockWindow(i.register);
  const global = i.hasSnap && !inBlocks ? "global" : null;
  switch (i.boxedCard) {
    case "snap": if (global) return global; break;
    case "metaSnap": if (i.hasMetaSnap) return "metaSnap"; break;
    case "block": if (inBlocks && i.hasBlock) return "block"; break;
    case "dataBlock": if (drawsDataBlocks(i.register) && i.hasDataBlock) return "dataBlock"; break;
    case "context": return i.lane ? "lane" : i.hasMetaSnap ? "metaSnap" : global;
  }
  // No subject card open: the register's rest card, then the nearest rung that stands.
  if (inBlocks) return i.hasBlock ? "block" : i.hasMetaSnap ? "metaSnap" : i.lane ? "lane" : null;
  return global ?? (i.hasMetaSnap ? "metaSnap" : i.lane ? "lane" : null);
}

// WHICH SUBJECT THE SUPPLY VIEW LABELS (2026-12-07, user: "Folding still keeps the callout? What is most
// logical? We need to ensure this behaves consistently across all views"). The rule every view keeps:
// the SELECTION decides what the scene shows (its emphasis, its camera, its label), the BOX only which
// rung of it they point at, and folding a card changes the rail and nothing else — the × is what
// releases. So the open card leads, and with no subject card open (folded, or the Gate AI or Supply
// card is the box) the label stays on what is still committed: a holder, or the deck when a mint or fee
// line was clicked. The Issued and removed card with nothing committed behind it is a slot, not a
// selection, so it labels only while it is the box; the Supply card is the whole plant and labels nothing.
/** The plant subject the scene labels: `committed` is the selection (`holderOf`, or "deck"). */
export function plantCalloutSubject(boxedCard: string | null, committed: PlantId | null): PlantId | null {
  return boxedCard === "deck" ? "deck" : committed;
}

// THE PLANT SUBJECT'S KEY: the label writes its subject's identity to `data-subject` and the projector
// reads it back (the Snapshots view's rule — the words and the point are one decision). One home for
// both halves, so the writer's prefix and the reader's parse cannot drift.
const PLANT_KEY = "plant|";
/** The `data-subject` key of a plant subject. */
export function plantSubjectKey(id: PlantId): string {
  return PLANT_KEY + id;
}
/** The plant subject a `data-subject` key names, or null for any other key (another view's subject). */
export function plantOfSubjectKey(key: string | null): PlantId | null {
  return key != null && key.startsWith(PLANT_KEY) ? (key.slice(PLANT_KEY.length) as PlantId) : null;
}

import { describe, it, expect } from "vitest";
import { bannedWords, checkNote, sentences, undash } from "@/src/data/noteHonesty";
import { changeShare, fact } from "@/src/data/noteFacts";
import type { Fact } from "@/src/data/noteTypes";

const F = (label: string, value: number, kind: Fact["kind"], text: string): Fact => ({ label, value, kind, text });
const facts = [
  F("USDC.dag snapshots anchored, ratio to previous span", 2.48, "ratio", "2.48"),
  F("BioFi snapshots anchored, ratio to previous span", 1.37, "ratio", "1.37"),
  F("Global snapshots in span", 12159, "count", "12,159"),
  F("Networks anchoring", 3, "count", "3"),
  F("Hetzner share of nodes", 0.58, "share", "58%"),
  F("Longest pause", 79200, "duration", "22h"),
  F("Busiest day", Date.UTC(2026, 9, 19), "date", "Oct 19"),
];
const names = ["USDC.dag", "BioFi", "Hetzner Online GmbH"];
const ok = (t: string, o?: { maxSentences?: number; minWords?: number }) => checkNote(t, facts, names, o).ok;

describe("checkNote — a change fact reads only in its own direction", () => {
  const moved = [F("Germany, nodes", 66, "count", "66"), changeShare("Germany, nodes", "a week ago", -6)];
  it("backs a fall written as a fall, or with no verb", () => {
    expect(checkNote("Germany fell 6% to 66 nodes.", moved, ["Germany"]).ok).toBe(true);
    expect(checkNote("Germany hosts 66 nodes, 6% fewer than a week ago.", moved, ["Germany"]).ok).toBe(true);
  });
  it("refuses a fall written as a rise", () => {
    expect(checkNote("Germany hosts 66 nodes, up 6% on a week ago.", moved, ["Germany"]).ok).toBe(false);
  });
});

describe("checkNote — numbers must be backed by a fact", () => {
  it("passes a note with no numbers that a ratio fact backs", () => {
    expect(checkNote("USDC.dag more than doubled its pace.", facts, names)).toEqual({ ok: true });
  });
  it("matches a percentage to a ratio as (r-1)*100", () => {
    expect(ok("BioFi rose by 37% against the span before.")).toBe(true);
  });
  it("matches a count written in full, and compacted within its written precision", () => {
    expect(ok("The hypergraph made 12,159 global snapshots.")).toBe(true);
    expect(ok("The hypergraph made 12.2K global snapshots.")).toBe(true);
  });
  it("rejects a count no fact holds", () => {
    expect(ok("The hypergraph made 205,723 global snapshots.")).toBe(false);
  });
  it("reads number words, and a date phrase is not a number", () => {
    expect(ok("Three networks anchored on Oct 19.")).toBe(true);
    expect(ok("Five networks anchored.")).toBe(false);
  });
  it("leaves a date that no date fact holds to be checked as a number", () => {
    expect(ok("Three networks anchored on Oct 20.")).toBe(false);
  });
  it("matches a percentage to a share and a duration to seconds", () => {
    expect(ok("Hetzner carries 58% of the nodes.")).toBe(true);
    expect(ok("The longest pause lasted 22 hours.")).toBe(true);
    expect(ok("The longest pause lasted 30 hours.")).toBe(false);
  });
  it("reads every written form of a ratio, a date and a duration", () => {
    expect(ok("USDC.dag ran at 2.5x the previous span, 2.5 times in all.")).toBe(true);
    expect(ok("USDC.dag ran at 3x the previous span.")).toBe(false);
    expect(ok("Busiest on October 19, 2026, 19 Oct and 2026-10-19.")).toBe(true);
    expect(ok("The pause ran 1320 minutes.")).toBe(true);
    expect(ok("The pause ran 45s.")).toBe(false);
  });
  it("does not read number words inside other words", () => {
    expect(ok("Someone noticed none, often.")).toBe(true);
  });
  it("does not let a layer name count as a number", () => {
    expect(ok("Nodes run L0 and data L1 layers.")).toBe(true);
  });
});

describe("checkNote — a written zero needs a measured zero", () => {
  const f = (v: number): Fact[] => [{ label: "X snapshots anchored, per day", value: v, kind: "count", text: String(v) }];
  it("is not backed by a small non-zero value", () => {
    expect(checkNote("X anchored 0 snapshots a day.", f(0.03), ["X"]).ok).toBe(false);
    expect(checkNote("X anchored 0 snapshots a day.", f(0), ["X"])).toEqual({ ok: true });
  });
});

describe("checkNote — ratio words need a ratio fact of that size", () => {
  it("holds a named network to its own ratio", () => {
    expect(ok("BioFi more than doubled its pace.")).toBe(false); // 1.37 < 2, even though USDC.dag's 2.48 exists
    expect(ok("BioFi tripled.")).toBe(false);
    expect(ok("USDC.dag doubled its pace.")).toBe(true);
    expect(ok("USDC.dag tripled.")).toBe(false); // 2.48 < 2.95
  });
  it("takes an unattributed ratio fact when no network is named", () => {
    expect(ok("The pace doubled.")).toBe(false); // only named networks' ratios exist; a nameless sentence cannot borrow one
    expect(checkNote("The pace doubled.", [F("Snapshots anchored, ratio to previous span", 2.1, "ratio", "2.1")], names).ok).toBe(true);
    expect(ok("The pace quadrupled.")).toBe(false);
    expect(ok("The pace halved.")).toBe(false);
  });
});

describe("checkNote — the house voice", () => {
  it("rejects an em dash and a spaced en dash or hyphen, but not a joining hyphen", () => {
    expect(ok("USDC.dag doubled — a busy week.")).toBe(false);
    expect(ok("USDC.dag doubled – a busy week.")).toBe(false);
    expect(ok("USDC.dag doubled - a busy week.")).toBe(false);
    expect(ok("Data-fingerprinting kept a steady pace.")).toBe(true);
  });
  it("rejects banned vocabulary, on word starts only", () => {
    for (const bad of ["machines", "ticks", "L1 snapshots", "feeless", "decentralised", "decentralization", "fleet", "fleets"])
      expect(ok(`USDC.dag doubled its ${bad}.`), bad).toBe(false);
    expect(ok("A sticky pace.")).toBe(true);
  });
  it("lets a name carry a banned word, since the name is not the model's prose", () => {
    expect(checkNote("TickTock doubled.", facts, ["TickTock"]).ok).toBe(false); // no ratio fact names it
    expect(checkNote("TickTock held steady.", facts, ["TickTock"]).ok).toBe(true);
  });
  it("holds a note to a whole sentence's length, so a fragment is never a note (the trial's \"the last 24 hours\")", () => {
    expect(checkNote("the last 24 hours", [], [], { minWords: 6 })).toMatchObject({ ok: false, reasons: expect.arrayContaining(["a fragment, not a sentence"]) });
    expect(ok("USDC.dag doubled its pace this week.", { minWords: 6 })).toBe(true);
    expect(ok("USDC.dag doubled.")).toBe(true); // a caption has no floor
  });

  it("caps the sentence count, 3 by default and as asked", () => {
    expect(ok("One. Two. Three. Four.")).toBe(false);
    expect(ok("The pace held. It stayed calm. Nothing moved.")).toBe(true);
    expect(ok("USDC.dag doubled. BioFi rose.", { maxSentences: 1 })).toBe(false);
    expect(ok("USDC.dag doubled its pace.", { maxSentences: 1 })).toBe(true);
  });
  it("does not split a sentence on a dot inside a name or a number", () => {
    expect(ok("USDC.dag ran at 2.5x the previous span.", { maxSentences: 1 })).toBe(true);
  });
  it("names the banned words it finds, and turns a dash clause into a comma", () => {
    expect(bannedWords("Fast, feeless transfers on decentralized nodes, not machines.")).toEqual(["feeless", "decentrali", "machine"]);
    expect(bannedWords("A sticky pace.")).toEqual([]);
    expect(bannedWords("Located nodes fell, and the located nodes in Germany held.")).toEqual(["Located nodes", "located nodes"]);
    expect(bannedWords("The nodes are located in Germany.")).toEqual([]); // the verb is plain English
    expect(undash("Proof of data — anchored to the Global L0.")).toBe("Proof of data, anchored to the Global L0.");
    expect(undash("Proof of data – anchored - here.")).toBe("Proof of data, anchored, here.");
    expect(undash("Data-fingerprinting as a service.")).toBe("Data-fingerprinting as a service.");
    expect(ok(undash("USDC.dag held steady — a calm week."))).toBe(true);
  });
  it("rejects an empty note and reports a reason per failure", () => {
    expect(ok("   ")).toBe(false);
    const r = checkNote("Five machines — all busy.", facts, names);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reasons.length).toBe(3);
  });
});

describe("checkNote — a named network is held to its own ratio, in tokens as in words", () => {
  it("rejects another network's x or % under a name", () => {
    expect(ok("BioFi ran at 2.5x its previous pace.")).toBe(false); // 2.5 is USDC.dag's
    expect(ok("BioFi rose by 148%.")).toBe(false); // from USDC.dag's 2.48
    expect(ok("USDC.dag ran at 2.5x its previous pace.")).toBe(true);
  });
  it("lets a % borrow a ratio only when the sentence names its network", () => {
    expect(ok("Hetzner carries 37% of the nodes.")).toBe(false); // BioFi's ratio, not a share
    expect(ok("Hetzner carries 58% of the nodes.")).toBe(true);
  });
});

describe("checkNote — quantity words it cannot verify fail closed", () => {
  it("rejects word quantities no fact is compared against", () => {
    for (const bad of [
      "Thirty networks anchored.", "Over a thousand nodes ran.", "Hundreds of nodes.",
      "Half the nodes run on Hetzner.", "BioFi grew threefold.", "BioFi's pace tenfold.",
      "BioFi doubles its pace.", "BioFi tripling its pace.", "Dozens of nodes ran.",
    ]) expect(ok(bad), bad).toBe(false);
  });
  it("keeps the checked ratio words and a dozen", () => {
    expect(ok("USDC.dag more than doubled its pace.")).toBe(true);
    expect(ok("USDC.dag doubled its pace.")).toBe(true);
    expect(ok("A dozen nodes ran.")).toBe(false); // 12 is backed by no fact
    expect(checkNote("A dozen nodes ran.", [F("Nodes", 12, "count", "12")], names).ok).toBe(true);
  });
  it("names the word in the reason", () => {
    const r = checkNote("Thirty networks anchored.", facts, names);
    expect(!r.ok && r.reasons).toContain("unverifiable quantity word: Thirty");
  });
});

describe("checkNote — a percentage is read in the direction the sentence says", () => {
  it("rejects a fall for a rising ratio, and a rise for a falling one", () => {
    expect(ok("BioFi fell by 37%.")).toBe(false);
    expect(ok("BioFi rose by 37%.")).toBe(true);
    const down = [F("BioFi snapshots anchored, ratio to previous span", 0.63, "ratio", "0.63")];
    expect(checkNote("BioFi fell by 37%.", down, names).ok).toBe(true);
    expect(checkNote("BioFi grew by 37%.", down, names).ok).toBe(false);
  });
  it("leaves all three readings with no direction verb", () => {
    expect(ok("BioFi moved by 37%.")).toBe(true);
  });
});

describe("checkNote — a nameless sentence cites only unattributed ratios", () => {
  const whole = [...facts, F("Snapshots anchored, ratio to previous span", 1.37, "ratio", "1.37")];
  const w = (t: string) => checkNote(t, whole, names).ok;
  it("lets a whole-network ratio back a %, an x and a ratio word", () => {
    expect(w("Snapshots anchored rose by 37% against the week before.")).toBe(true);
    expect(w("Global snapshots ran at 1.37x the usual pace.")).toBe(true);
    expect(w("Global snapshots doubled.")).toBe(false); // 1.37 is no doubling, and 2.48 is USDC.dag's
  });
  it("never borrows a named network's ratio", () => {
    expect(ok("Global snapshots ran at 2.5x the usual pace.")).toBe(false);
    expect(w("Global snapshots ran at 2.5x the usual pace.")).toBe(false);
    expect(ok("Hetzner carries 37% of the nodes.")).toBe(false);
    expect(w("BioFi rose by 37% against the span before.")).toBe(true);
  });
});

describe("checkNote — a ratio quoted as written (R33)", () => {
  const usual = F("Global snapshots per hour, ratio of recent to usual", 0.98, "ratio", "0.98");
  it("lets a plain number back itself when it IS an own ratio fact's text", () => {
    expect(checkNote("Global snapshots ran at a ratio of 0.98 to the usual rate.", [usual], names).ok).toBe(true);
  });
  it("a different decimal still fails", () => {
    expect(checkNote("Global snapshots ran at a ratio of 0.97 to the usual rate.", [usual], names).ok).toBe(false);
  });
  it("a named network's ratio text never backs a nameless sentence", () => {
    expect(ok("Global snapshots ran at a ratio of 1.37 to the span before.")).toBe(false);
    expect(ok("BioFi ran at a ratio of 1.37 to the span before.")).toBe(true);
  });
});

describe("checkNote — the DAG currency is a unit, not a network, and labels match whole words", () => {
  const hgNames = ["DAG", "USDC.dag", "BioFi", "Niger", "Nigeria"];
  const fees = (hg: number, usdc: number): Fact[] => [
    F("Fees, ratio to previous span", hg, "ratio", hg.toFixed(2)),
    F("USDC.dag fees, ratio to previous span", usdc, "ratio", usdc.toFixed(2)),
    F("Fees, per day, this span", 1200, "amount", "1.2K"),
  ];
  const probe = "Fees fell by 40% to 1.2K DAG per day.";
  it("passes History's commonest note: the hypergraph's own fall, priced in DAG", () => {
    expect(checkNote(probe, fees(0.6, 0.9), hgNames).ok).toBe(true);
  });
  it("reads \"$DAG\", the notes' spelling since 2026-11-20, as the same unit", () => {
    expect(checkNote("Fees fell by 40% to 1.2K $DAG per day.", fees(0.6, 0.9), hgNames).ok).toBe(true);
    expect(checkNote("Fees fell by 40% to 1.2K $DAG per day.", fees(0.9, 0.6), hgNames).ok).toBe(false);
  });
  it("never lets the unit borrow USDC.dag's ratio (substring 'dag')", () => {
    expect(checkNote(probe, fees(0.9, 0.6), hgNames).ok).toBe(false);
  });
  it("a network named in the sentence still names it, the unit aside", () => {
    expect(checkNote("USDC.dag fees fell by 40% to 1.2K DAG per day.", fees(0.9, 0.6), hgNames).ok).toBe(true);
    expect(checkNote("USDC.dag fees fell by 40% to 1.2K DAG per day.", fees(0.6, 0.9), hgNames).ok).toBe(false);
  });
  it("a name inside a longer word is not that name (Niger in Nigeria)", () => {
    const geo = [F("Nigeria, nodes now against a month ago", 1.5, "ratio", "1.50"), F("Niger, nodes now against a month ago", 1.2, "ratio", "1.20")];
    expect(checkNote("Niger grew by 20% in a month.", geo, hgNames).ok).toBe(true);
    expect(checkNote("Niger grew by 50% in a month.", geo, hgNames).ok).toBe(false);
  });
});

describe("checkNote — a nameless sentence cites the SUBJECT's own ratios (R39)", () => {
  const nf = [
    F("USDC.dag snapshots anchored, ratio to previous span", 1.37, "ratio", "1.37"),
    F("BioFi snapshots anchored, ratio to previous span", 1.5, "ratio", "1.50"),
    F("Nodes in the network, now against a month ago", 1.1, "ratio", "1.10"),
  ];
  const nn = ["USDC.dag", "BioFi"];
  it("a pronoun sentence passes on a network subject, citing its own ratio", () => {
    expect(checkNote("Its snapshots anchored rose by 37%.", nf, nn, { subject: "USDC.dag" }).ok).toBe(true);
  });
  it("still cannot borrow ANOTHER network's ratio", () => {
    expect(checkNote("Its snapshots anchored rose by 50%.", nf, nn, { subject: "USDC.dag" }).ok).toBe(false);
  });
  it("on a network subject an unattributed ratio is not its own", () => {
    expect(checkNote("Its nodes rose by 10%.", nf, nn, { subject: "USDC.dag" }).ok).toBe(false);
  });
  it("without a subject (the whole network), the unattributed ratios stay citable", () => {
    expect(checkNote("Nodes rose by 10%.", nf, nn).ok).toBe(true);
    expect(checkNote("Its snapshots anchored rose by 37%.", nf, nn).ok).toBe(false);
  });
  it("works for a country subject by its display name", () => {
    const geo = [F("Germany, nodes now against a month ago", 1.2, "ratio", "1.20"), F("France, nodes now against a month ago", 1.4, "ratio", "1.40")];
    const g = ["Germany", "France"];
    expect(checkNote("Its nodes grew by 20% in a month.", geo, g, { subject: "Germany" }).ok).toBe(true);
    expect(checkNote("Its nodes grew by 40% in a month.", geo, g, { subject: "Germany" }).ok).toBe(false);
  });
});

describe("checkNote — ordinal rank words need a matching rank fact", () => {
  const ranks = [
    F("BioFi rank by nodes", 2, "count", "2"),
    F("USDC.dag, nodes (second biggest network)", 40, "count", "40"),
  ];
  const r = (t: string) => checkNote(t, ranks, ["BioFi", "USDC.dag"]).ok;
  it("passes an ordinal a rank fact holds", () => {
    expect(r("BioFi is the second biggest network by nodes.")).toBe(true);
    expect(r("USDC.dag is the second biggest network.")).toBe(true);
  });
  it("rejects an ordinal no rank fact holds", () => {
    expect(r("BioFi is the third biggest network by nodes.")).toBe(false);
    expect(checkNote("BioFi is the second biggest network.", [F("Networks with nodes", 5, "count", "5")], ["BioFi"]).ok).toBe(false);
  });
  it("leaves a time unit and an indefinite 'a second' alone", () => {
    expect(checkNote("Fees ran at 1 second a snapshot.", [F("Mean spacing", 1, "duration", "1s")], []).ok).toBe(true);
    expect(checkNote("BioFi anchored for a second straight span.", [], ["BioFi"]).ok).toBe(true);
  });
});

describe("checkNote — a past value stands beside its own current figure (R60, R63)", () => {
  type End = "from" | "to";
  const Pf = (label: string, value: number, kind: Fact["kind"], text: string, key?: string, end?: End): Fact =>
    key && end ? { label, value, kind, text, pair: { key, end } } : { label, value, kind, text };
  // The facts behind the first live note under "say how much" (2026-10-27), one per line as the
  // model saw them, with the fleet's one figure the tiers' 86 (R58); 9 is Amazon's (and IONOS's)
  // node count, not the fleet's.
  const dump: Fact[] = [
    Pf("Nodes in the network", 86, "count", "86", "fleet", "to"),
    Pf("Germany, nodes (biggest country)", 33, "count", "33", "cc:DE", "to"),
    Pf("United States, nodes (second biggest country)", 27, "count", "27", "cc:US", "to"),
    Pf("Finland, nodes (third biggest country)", 17, "count", "17", "cc:FI", "to"),
    Pf("Hetzner Online, nodes (biggest provider)", 51, "count", "51"),
    Pf("Amazon.com, nodes (second biggest provider)", 9, "count", "9"),
    Pf("IONOS, nodes (third biggest provider)", 9, "count", "9"),
    Pf("Nodes in the network a month ago", 173, "count", "173", "fleet", "from"),
    Pf("Nodes in the network, now against a month ago", 86 / 173, "ratio", "0.50"),
    Pf("Germany, nodes a month ago", 67, "count", "67", "cc:DE", "from"),
    Pf("Germany, nodes now against a month ago", 33 / 67, "ratio", "0.49"),
    Pf("United States, nodes a month ago", 58, "count", "58", "cc:US", "from"),
    Pf("Finland, nodes a month ago", 41, "count", "41", "cc:FI", "from"),
    Pf("Span length", 2_592_000, "duration", "30d"),
  ];
  const geoNames = ["Constellation", "USDC.dag", "Germany", "United States", "US", "Finland", "Hetzner Online", "Hetzner", "Amazon.com", "IONOS"];
  const gate = (t: string, facts: readonly Fact[] = dump) => checkNote(t, facts, geoNames);
  const reasons = (t: string, facts: readonly Fact[] = dump) => {
    const r = gate(t, facts);
    return r.ok ? [] : r.reasons;
  };

  it("rejects the live failure, naming the past value, the figure beside it and its current figure", () => {
    expect(reasons("Nodes fell from 173 a month ago to 9. Germany dropped from 67 to 33.")).toEqual([
      "173 is a past value; the figure beside it, 9, is not its current figure 86",
    ]);
  });

  it("rejects every rewording the review found, whatever sits between the numbers", () => {
    for (const t of [
      "Nodes fell from 173 a month ago to just 9.",
      "Nodes fell from 173 over 30 days to 9.", // the span is no end
      "Nodes stand at 9, down from 173 a month ago.", // nothing after: the figure before
    ])
      expect(reasons(t), t).toEqual(["173 is a past value; the figure beside it, 9, is not its current figure 86"]);
    expect(reasons("Germany dropped from 67 to 33 and the United States 58 to 9.")).toEqual([
      "58 is a past value; the figure beside it, 9, is not its current figure 27",
    ]);
    expect(reasons("Germany and the United States fell from 67 and 58 to 33 and 9.")).toEqual([
      "58 is a past value; the figure beside it, 33, is not its current figure 27",
    ]);
  });

  it("rejects a past value stated alone: the earlier figure comes with the current one", () => {
    expect(reasons("A month ago the network located 173 nodes.")).toEqual(["173 is a past value; its current figure 86 is not in the sentence"]);
  });

  it("accepts a change whose current figure stands beside its past value, however it is worded", () => {
    for (const t of [
      "Nodes fell from 173 a month ago to 86.",
      "Germany dropped from 67 to 33.",
      "The network has 86 nodes, down from 173.",
      "Nodes fell from 173 over 30 days to just 86.",
      "Nodes fell from 173, down 50%, to 86.", // the size of the move is no end
    ])
      expect(gate(t), t).toEqual({ ok: true });
  });

  it("accepts the current figure anywhere before a past value nothing current follows (R65)", () => {
    // "Countries hosting nodes" stands between the fleet's 86 and its 173: the backward scan reads
    // past it to the pair's own current figure.
    const withCountries = [...dump, Pf("Countries hosting nodes", 12, "count", "12")];
    expect(gate("The network locates 86 nodes in 12 countries, down from 173 a month ago.", withCountries)).toEqual({ ok: true });
    // The ends written "respectively": each past value finds its own current figure before it.
    expect(gate("Germany fell to 33 and the United States to 27, from 67 and 58.")).toEqual({ ok: true });
    // Still held: no current figure of its own anywhere before, and the after rule is unchanged.
    expect(reasons("The network locates 9 nodes in 12 countries, down from 173.", withCountries)).toEqual([
      "173 is a past value; the figure beside it, 12, is not its current figure 86",
    ]);
    // Each pair written current figure first binds to the figure just before it (user, 2026-11-02).
    expect(gate("Germany fell to 33 from 67, and the United States to 27 from 58.")).toEqual({ ok: true });
  });

  it("holds numbers that are no past value to the one-fact rule, a range included", () => {
    expect(gate("The biggest countries range from 33 in Germany to 17 in Finland.")).toEqual({ ok: true });
    expect(gate("Amazon.com runs 9 nodes, and Hetzner Online 51.")).toEqual({ ok: true });
    expect(reasons("Amazon.com runs 12 nodes.")).toEqual(['"12" is not backed by any measured fact']);
  });

  // THE LIVE GEO NOTE (2026-10-27): several changes in one sentence, two of them ending at the same
  // current figure. Co-occurrence (R60) let any current figure in the sentence satisfy any past
  // value; adjacency (R63) holds each to the figure beside it.
  const live: Fact[] = [
    Pf("Nodes in the network", 88, "count", "88", "fleet", "to"),
    Pf("Nodes in the network a month ago", 174, "count", "174", "fleet", "from"),
    Pf("Germany, nodes (biggest country)", 33, "count", "33", "cc:DE", "to"),
    Pf("Germany, nodes a month ago", 66, "count", "66", "cc:DE", "from"),
    Pf("United States, nodes (second biggest country)", 33, "count", "33", "cc:US", "to"),
    Pf("United States, nodes a month ago", 60, "count", "60", "cc:US", "from"),
    Pf("Finland, nodes (third biggest country)", 19, "count", "19", "cc:FI", "to"),
    Pf("Finland, nodes a month ago", 41, "count", "41", "cc:FI", "from"),
  ];

  it("accepts the honest live geo note verbatim, and a shared current figure written once", () => {
    expect(
      gate("Nodes fell from 174 to 88. Germany dropped from 66 to 33, the United States from 60 to 33, and Finland from 41 to 19.", live),
    ).toEqual({ ok: true });
    expect(gate("Germany and the United States each fell to 33, from 66 and 60.", live)).toEqual({ ok: true });
  });

  it("rejects the current figures dealt to the wrong past values", () => {
    expect(reasons("Germany fell from 66 to 33, the United States from 60 to 19.", live)).toEqual([
      "60 is a past value; the figure beside it, 19, is not its current figure 33",
    ]);
    expect(reasons("Germany 66 to 19, the US 60 to 33, Finland 41 to 33.", live)).toEqual([
      "66 is a past value; the figure beside it, 19, is not its current figure 33",
      "41 is a past value; the figure beside it, 33, is not its current figure 19",
    ]);
    expect(reasons("Nodes fell from 174 to 19; 88 remain located.", live)).toEqual([
      "174 is a past value; the figure beside it, 19, is not its current figure 88",
    ]);
    expect(reasons("Nodes fell from 174 to 33, with 88 located.", live)).toEqual([
      "174 is a past value; the figure beside it, 33, is not its current figure 88",
    ]);
  });

  it("holds a past percentage to its current one too", () => {
    const shares: Fact[] = [
      Pf("Germany, share of the network's nodes a month ago", 0.38, "share", "38%", "share:DE", "from"),
      Pf("Germany, share of the network's nodes", 0.36, "share", "36%", "share:DE", "to"),
      Pf("Amazon.com, share of the network's nodes", 0.11, "share", "11%"),
    ];
    const r = checkNote("Germany's share fell from 38% to 11%.", shares, geoNames);
    expect(r).toEqual({ ok: false, reasons: ["38% is a past value; the figure beside it, 11%, is not its current figure 36%"] });
    expect(checkNote("Germany's share fell from 38% to 36%.", shares, geoNames)).toEqual({ ok: true });
    expect(checkNote("Germany's share fell from 38 to 36%.", shares, geoNames)).toEqual({ ok: true }); // the shared unit
  });

  // The rates and spacing of the other builders: their pairs read the same way.
  const rates: Fact[] = [
    Pf("Global snapshots per day, the weeks before", 41_200, "count", "41,200", "g", "from"),
    Pf("Global snapshots per day, last week", 49_512, "count", "49,512", "g", "to"),
    Pf("Global snapshots per day, ratio last week to the weeks before", 49_512 / 41_200, "ratio", "1.20"),
    Pf("Mean spacing between global snapshots, usual", 20, "duration", "20s", "spacing", "from"),
    Pf("Mean spacing between global snapshots, recent", 45, "duration", "45s", "spacing", "to"),
  ];
  const r = (t: string) => checkNote(t, rates, []);

  // A SPAN AGAINST THE ONE BEFORE IT (user, 2026-11-02): the current figure first, on its own sentence.
  it("passes a comparison written current figure first, with a second change after it", () => {
    const span = [fact("Global snapshots, per day, this span", 7478, "count", undefined, { key: "g", end: "to" }), fact("Global snapshots, per day, previous span", 4021, "count", undefined, { key: "g", end: "from" }), fact("Nodes at the start of the span", 163, "count", undefined, { key: "n", end: "from" }), fact("Nodes at the end of the span", 87, "count", undefined, { key: "n", end: "to" }), fact("Span length", 30 * 86_400, "duration")];
    expect(checkNote("Over the last 30 days, global snapshots averaged 7,478 per day, up from 4,021 in the 30 days before. Nodes fell from 163 to 87.", span, [], { maxSentences: 3, subject: undefined })).toEqual({ ok: true });
    expect(checkNote("Global snapshots averaged 7,478 per day, up from 4,021 in the 30 days before, and nodes fell from 163 to 87.", span, [], { maxSentences: 3, subject: undefined })).toEqual({ ok: true });
    // The figure before it has to be its own, and it has to end there: "to 87" hands it another.
    expect(checkNote("Nodes stood at 87, up from 4,021.", span, [], { maxSentences: 3, subject: undefined }).ok).toBe(false);
    expect(checkNote("Global snapshots stood at 7,478, down from 4,021 to 87.", span, [], { maxSentences: 3, subject: undefined }).ok).toBe(false);
  });

  it("leaves a start and an end alone: those did move inside the span", () => {
    const gauge = [fact("Nodes at the start", 163, "count", undefined, { key: "n", end: "from" }), fact("Nodes at the end", 87, "count", undefined, { key: "n", end: "to" })];
    expect(checkNote("Nodes fell from 163 to 87.", gauge, [], { maxSentences: 3 })).toEqual({ ok: true });
  });

  it("sends back a ratio written as how far a figure moved", () => {
    const ratio = [fact("Dor snapshots, ratio to previous span", 14.03, "ratio")];
    expect(checkNote("Dor rose 14.03.", ratio, ["Dor"], { maxSentences: 3 }).ok).toBe(false);
    expect(checkNote("Dor held a ratio of 14.03.", ratio, ["Dor"], { maxSentences: 3 })).toEqual({ ok: true });
  });

  it("sends back a note that says which moved most, or describes the card", () => {
    expect(bannedWords("Digital Evidence grew most")).toEqual(["grew most"]);
    expect(bannedWords("Dor lost the most nodes")).toEqual(["lost the most"]);
    expect(bannedWords("the network's activity is shown")).toEqual(["is shown"]);
    expect(bannedWords("BioFi saw significant activity")).toEqual(["significant"]);
    expect(bannedWords("most nodes run in Germany")).toEqual([]);
  });

  it("reads a pair at each number's written precision, and a bare number with the unit it is joined to", () => {
    expect(r("Global snapshots rose from 41.2K to 49.5K a day.").ok).toBe(true);
    expect(r("Global snapshots rose to 49,512 per day from 41,200.").ok).toBe(true);
    expect(r("Global snapshots rose from 41.2K to 45K a day.").ok).toBe(false);
    expect(r("Global snapshots rose by 20% to 49,512 a day.").ok).toBe(true);
    expect(r("Global snapshots rose from 41.2 to 49.5K a day.")).toEqual({ ok: true }); // the shared K (N2)
    expect(r("Global snapshots rose from 41.2 and then to 49.5K a day.").ok).toBe(false); // joined by more than a word: 41.2 stays bare
    expect(r("Global snapshots rose from 40 to 49.5K a day.").ok).toBe(false); // 40K is not 41,200
    expect(r("The spacing widened from 20 to 45 seconds.")).toEqual({ ok: true });
    expect(r("The spacing widened from 20s to 45s.")).toEqual({ ok: true });
    expect(r("The spacing widened from 20 seconds to 30 seconds.").ok).toBe(false);
  });

  it("KNOWN LIMITS, pinned so a change to them is deliberate", () => {
    // A figure is not bound to the quantity the sentence NAMES, nor to the verb's direction: a past
    // value beside its own current figure passes whatever subject or verb the sentence gives it.
    expect(gate("Finland fell from 66 to 33.", live)).toEqual({ ok: true }); // Germany's pair, Finland named
    expect(gate("Germany rose from 66 to 33.", live)).toEqual({ ok: true }); // a fall written as a rise
    expect(gate("Nodes rose from 86 to 173.")).toEqual({ ok: true }); // the ends swapped: 173's neighbour is 86
    // Two CURRENT figures have no past value to hold.
    const current: Fact[] = [
      Pf("Germany, share of the network's nodes", 0.38, "share", "38%"),
      Pf("Amazon.com, share of the network's nodes", 0.11, "share", "11%"),
    ];
    expect(checkNote("Germany's share fell from 38% to 11%.", current, geoNames)).toEqual({ ok: true });
    // A past value that coincides with some other current fact is read as current.
    expect(checkNote("The network fell from 9 to 51.", [...dump, Pf("X, nodes a month ago", 9, "count", "9", "x", "from")], geoNames)).toEqual({ ok: true });
    // The backward scan (R65) reads past other current figures to the pair's own: a past value with
    // nothing current after it binds to its current figure ANYWHERE before, so a figure between
    // the two may read as the one that changed ("Germany 33, down from 173" on the fleet's pair),
    // and a current figure two pairs share satisfies either ("Germany has 19 nodes, the US 33, down
    // from 66" with Germany and the United States both at 33: the shared-current class).
    expect(gate("The network has 86 nodes and Germany 33, down from 173.")).toEqual({ ok: true });
    expect(gate("Germany has 19 nodes, the US 33, down from 66.", live)).toEqual({ ok: true });
    // Adjacency's cost: honest forms whose ends do not sit side by side fail, and the model retries.
    expect(gate("Germany and the United States fell from 67 and 58 to 33 and 27.").ok).toBe(false); // coordinated ends
    expect(gate("The network fell to 86, from 173; Germany has 33.")).toEqual({ ok: true }); // the figure before it is its own
  });
});

describe("checkNote — a clock time a time fact holds is not a number (the Data blocks note's window end)", () => {
  const timed = [fact("Window end, the newest global snapshot", Date.UTC(2026, 10, 10, 14, 5, 41), "time"), F("Data blocks", 412, "count", "412")];
  const timedOk = (t: string) => checkNote(t, timed, []).ok;
  it("reads the fact's minute in UTC, in its 24-hour and 12-hour forms", () => {
    expect(timed[0]!.text).toBe("14:05 UTC");
    expect(timedOk("Over the last 11 minutes to 14:05 UTC, 412 data blocks were carried.")).toBe(false); // 11 minutes has no fact here
    expect(checkNote("Over the window to 14:05 UTC, 412 data blocks were carried.", timed, []).ok).toBe(true);
    expect(timedOk("As of 14:05, 412 data blocks were carried.")).toBe(true);
    expect(timedOk("As of 2:05 PM UTC, 412 data blocks were carried.")).toBe(true);
  });
  it("leaves a time no fact holds to be checked as numbers", () => {
    expect(timedOk("As of 14:06 UTC, 412 data blocks were carried.")).toBe(false);
    expect(timedOk("As of 15:05 UTC, 412 data blocks were carried.")).toBe(false);
  });
  it("a 12-hour form backs only the fact's own half of the day (review M1)", () => {
    expect(timedOk("As of 2:05 AM UTC, 412 data blocks were carried.")).toBe(false); // the fact is 14:05 — PM
    expect(timedOk("As of 2:05 p.m. UTC, 412 data blocks were carried.")).toBe(true);
    const noon = [fact("Window end", Date.UTC(2026, 10, 10, 12, 30), "time"), F("Data blocks", 5, "count", "5")];
    expect(checkNote("As of 12:30 PM UTC, 5 data blocks were carried.", noon, []).ok).toBe(true);
    expect(checkNote("As of 12:30 AM UTC, 5 data blocks were carried.", noon, []).ok).toBe(false);
    const midnight = [fact("Window end", Date.UTC(2026, 10, 10, 0, 30), "time"), F("Data blocks", 5, "count", "5")];
    expect(checkNote("As of 12:30 AM UTC, 5 data blocks were carried.", midnight, []).ok).toBe(true);
    expect(checkNote("As of 12:30 PM UTC, 5 data blocks were carried.", midnight, []).ok).toBe(false);
    const morning = [fact("Window end", Date.UTC(2026, 10, 10, 9, 0), "time"), F("Data blocks", 5, "count", "5")];
    expect(checkNote("As of 9:00 AM UTC, 5 data blocks were carried.", morning, []).ok).toBe(true);
    expect(checkNote("As of 9:00 PM UTC, 5 data blocks were carried.", morning, []).ok).toBe(false);
  });
  it("seconds are a figure no fact holds: the fact states its minute (review M1)", () => {
    expect(timedOk("As of 14:05:59 UTC, 412 data blocks were carried.")).toBe(false);
    expect(timedOk("As of 14:05:41 UTC, 412 data blocks were carried.")).toBe(false); // the fact's own seconds, unstated
    expect(timedOk("As of 2:05:41 PM UTC, 412 data blocks were carried.")).toBe(false);
  });
  it("an early hour reads with or without its leading zero", () => {
    const early = [fact("Window end", Date.UTC(2026, 10, 10, 9, 0), "time"), F("Data blocks", 5, "count", "5")];
    expect(early[0]!.text).toBe("09:00 UTC");
    expect(checkNote("As of 9:00 UTC, 5 data blocks were carried.", early, []).ok).toBe(true);
    expect(checkNote("As of 09:00 UTC, 5 data blocks were carried.", early, []).ok).toBe(true);
  });
});

// WHO MOVED (2026-11-27): inside one network's note, a share or a change belongs to the actor its
// label names — Digital Evidence's organisations — and only a sentence naming that actor cites it.
describe("checkNote — a share or a change is said only of the actor it belongs to", () => {
  const facts: Fact[] = [
    fact("Open Poker batches, per day, at the end of the span", 96, "count"),
    changeShare("Open Poker batches, per day, at the end of the span", "at the start of the span", 100),
    fact("Open Poker, share of the span's batches", 0.5, "share"),
    fact("Gate AI batches, per day, at the end of the span", 48, "count"),
    { ...fact("Digital Evidence metagraph snapshots anchored, per day, at the end of the span, change against at the start of the span, up", 3, "ratio"), text: "3x", move: "up" as const },
  ];
  const names = ["Digital Evidence", "Open Poker", "Gate AI"];
  const opts = { subject: "Digital Evidence", actors: ["Open Poker", "Gate AI"] };

  it("backs an actor's change and share only in a sentence naming it", () => {
    expect(checkNote("Open Poker's batches rose 100% to 96 per day.", facts, names, opts)).toEqual({ ok: true });
    expect(checkNote("Open Poker sent 50% of the batches.", facts, names, opts)).toEqual({ ok: true });
    expect(checkNote("Gate AI's batches rose 100% to 96 per day.", facts, names, opts).ok).toBe(false);
    expect(checkNote("Gate AI sent 50% of the batches.", facts, names, opts).ok).toBe(false);
    // A sentence naming no actor cites none of theirs, and still the network's own.
    expect(checkNote("Batches rose 100% over the week.", facts, names, opts).ok).toBe(false);
    expect(checkNote("Its metagraph snapshots rose 3x.", facts, names, opts)).toEqual({ ok: true });
    // …and a sentence naming an actor cites only that actor's changes.
    expect(checkNote("Open Poker's metagraph snapshots rose 3x.", facts, names, opts).ok).toBe(false);
  });

  it("names the actor rule in the retry reason, so the second answer knows where the figure goes", () => {
    const why = (t: string) => { const r = checkNote(t, facts, names, opts); return r.ok ? [] : r.reasons; };
    expect(why("Gate AI sent 50% of the batches.")).toContain(`"50%" is Open Poker's share: say it in a sentence about Open Poker alone`);
    expect(why("Batches rose 100% over the week.")).toContain(`"100%" is Open Poker's change: say it in a sentence about Open Poker alone`);
    expect(why("Open Poker's metagraph snapshots rose 3x.")).toContain(`"3x" is the network's own change: say it in a sentence of its own, never beside an organisation`);
    // a figure no fact backs keeps the plain reason
    expect(why("Gate AI sent 70% of the batches.")).toContain(`"70%" is not backed by any measured fact`);
  });

  it("leaves a plain count unscoped (the gate's standing limit) and changes nothing without actors", () => {
    expect(checkNote("Gate AI sent 96 batches a day.", facts, names, opts)).toEqual({ ok: true });
    expect(checkNote("Gate AI's batches rose 100% to 96 per day.", facts, names, { subject: "Digital Evidence" })).toEqual({ ok: true });
    expect(checkNote("Gate AI's batches rose 100% to 96 per day.", facts, names, { subject: "Digital Evidence", actors: [] })).toEqual({ ok: true });
  });
});

describe("sentences — the one splitter the gate and the card share", () => {
  it("splits on a full stop before a space, never inside a decimal or a dotted name", () => {
    expect(sentences("USDC.dag moved 1.5K over the day. Fees held!  Done?")).toEqual(["USDC.dag moved 1.5K over the day.", "Fees held!", "Done?"]);
  });
  it("keeps a dot inside a listed name whole", () => {
    expect(sentences("Hosted by Example Inc. Corp grew.", /Example Inc\. Corp/g)).toEqual(["Hosted by Example Inc. Corp grew."]);
  });
});

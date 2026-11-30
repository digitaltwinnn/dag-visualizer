// THE TABS — one recipe, every tab strip in the app. OUTLINED UNDERLINE TABS since 2026-11-30 (user:
// the bare underline over its panel "looks a bit half designed? … shouldn't the tab still have a
// subtle border or fill"; a filled folder tab joined to the panel was tried the same day — "looks
// ugly, what about keeping the line under it and a subtle hairline around it, no or less fill than
// the body?").
//
// History, because the look has turned several times. "File-cabinet" tabs from 2026-09-29: the active
// tab a rounded, filled, outlined shape notched into a body with the same outline. UNDERLINE tabs from
// 2026-10-02 (user: "I don't like the rounded corners with color — looks like a card, but this is a
// simple control"). A plate under the row since 2026-11-29 (`CARD_TAB_PANEL`). The rules now:
//   · THE OPEN TAB IS DRAWN, AND FILLED LESS THAN ITS BODY: a faint hairline on its top and sides,
//     rounded at the top, over HALF the body's plate (user, same day: "subtle fill in header?") — the
//     same material, one step quieter, so the tab reads as the body's head and not a second surface.
//   · THE ACCENT RULE STAYS ON THE BASELINE: 2px of the accent along the open tab's bottom edge, over
//     the row's hairline, and full-strength ink. A closed tab is muted ink and nothing else.
//   · THE BODY HANGS OFF THE BASELINE as its plate, so where the tab's content ends is drawn.
//
// Class strings rather than a component: each surface keeps its own sizes and its own Radix
// wiring; what cannot drift is the look. Every strip is a COUNTED tab row over a `CARD_TAB_PANEL`
// (the two snapshot cards and the raw pane).

/** The `TabsList` (variant "line" — the only one without a track behind it): the row's baseline
 *  hairline is its `after:`, under every tab (z-0; the open tab sits over it at z-1).
 *  ⚠️ THE LIST HUGS ITS TABS, SO THE ACCENT RULE LANDS ON THE BASELINE (user, 2026-10-04: "the
 *  underline … is not positioned correctly"). The primitive sizes a horizontal list through a
 *  group variant, `group-data-[orientation=horizontal]/tabs:h-9`, which outranks a plain `h-auto`;
 *  the override names the SAME variant (twMerge replaces it), and `items-end` keeps a tab on the
 *  baseline whatever height a call site gives it. */
export const CABINET_LIST =
  "relative flex h-auto group-data-[orientation=horizontal]/tabs:h-auto items-end flex-none w-full justify-start gap-1 rounded-none p-0 after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-border";

/** Every `TabsTrigger`. Every state is `!`: the primitive's line variant sets fill, border and an
 *  `after:` underline through group-and-state variants that outrank plain utilities. */
export const CABINET_TRIGGER = [
  "flex-none flex items-center justify-center gap-1.5 px-0.5 touch:min-h-11",
  "tracking-caps uppercase font-normal",
  "text-muted-foreground hover:text-foreground",
  "after:hidden focus-visible:ring-0 shadow-none!",
  "focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--primary)] focus-visible:outline-offset-[-2px]",
  // A closed tab has no fill, and its border is there but clear, so opening one moves nothing.
  "rounded-none! rounded-t-md! bg-transparent! border! border-transparent!",
  // OPEN: the faint hairline on the top and sides (the bottom is the accent rule's).
  "data-[state=active]:z-[1] data-[state=active]:text-foreground!",
  "data-[state=active]:border-[color-mix(in_oklch,var(--border)_70%,transparent)]! data-[state=active]:border-b-transparent!",
  "data-[state=active]:bg-[color-mix(in_oklch,var(--panel-plate)_50%,transparent)]!",
  // THE ACCENT RULE, a 2px background along the BOTTOM from the border box's edge, so it sits on the
  // row's baseline. ⚠️ A BACKGROUND, NOT AN INSET SHADOW (test pass, 2026-10-03): a tab's box is a
  // fractional width, and at a 3x pixel ratio an inset shadow leaked a one-pixel hairline down its edge.
  // ⚠️ ITS PLACE IS STATED AT REST and only its LENGTH changes on the open tab (user, 2026-10-03: the
  // rule "arriving from the top, looks strange" — the primitive transitions every property).
  "[background-image:linear-gradient(var(--primary),var(--primary))]! [background-origin:border-box]! [background-position:left_bottom]! bg-no-repeat! [background-size:0%_2px]!",
  "data-[state=active]:[background-size:100%_2px]!",
  // The growth is the primitive's `transition-all`; reduced motion gets the rule at full length.
  "motion-reduce:transition-none!",
].join(" ");

/** A CARD'S COUNTED TAB, added to `CABINET_TRIGGER` (user, 2026-11-29: the three caps tabs "don't fit
 *  the card" — 391px of tabs in a 282px card). Each tab takes an equal share of the row and stacks its
 *  figure over its name in plain case, so "Transactions" fits a third of a rail card whatever the
 *  counts grow to. `CountTabLabel` (components/CountTabLabel.tsx) is its content. */
export const CABINET_COUNT_TAB = "h-auto min-w-0 flex-1 basis-0 flex-col gap-0 pt-1.5 pb-1.5 text-label normal-case tracking-normal";

/** A CARD'S TAB PANEL (user, 2026-11-29: on the Metagraph snapshot card's Data blocks tab, "signed by
 *  6 dL1 validators" and the card's own "signed by 3 L0 validators" below it read as one list — "almost
 *  impossible to see that the 3 L0 have nothing to do with the tab section"). The open tab's content
 *  stands in a plate hanging off the tab row's baseline — the faint plate the explorer's control band
 *  wears, its hairline closing it at the sides and bottom — so where the tab ends is drawn, and the
 *  card's facts below read as the card's. The raw pane's lanes wear it too (user, 2026-11-30). */
export const CARD_TAB_PANEL = "rounded-b-md border border-t-0 border-border bg-[var(--panel-plate)] px-2.5 pt-2 pb-2.5";

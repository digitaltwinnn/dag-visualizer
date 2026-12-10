import { describe, expect, it } from "vitest";
import {
  CALLOUT_LEG_INSET,
  CALLOUT_OFF_X,
  CALLOUT_OFF_Y,
  CALLOUT_REACH_X,
  CALLOUT_ROOM_PAD,
  calloutRoomShift,
  CALLOUT_W,
  CALLOUT_H,
  CALLOUT_REACH_Y,
  CALLOUT_HANG_K,
  CALLOUT_HANG_REACH_X,
  CALLOUT_HANG_REACH_Y,
  CALLOUT_NAME_GAP,
  calloutCrowns,
  calloutHangs,
  calloutPlacement,
  calloutPhoneName,
} from "./calloutPlacement";

// The band the three supported tiers actually present, so the cases below read as real geometry
// rather than arithmetic. Desktop: rails sit BESIDE the canvas, so the band is the viewport.
// Tablet (measured live at 900px): the Explore sheet covers 0..300, the Details sheet 580..900.
const DESKTOP = { l: 0, r: 1600 };
const TABLET_EXPLORE = { l: 300, r: 900 };
const TABLET_BOTH = { l: 300, r: 580 };

const at = (x: number, band: { l: number; r: number }, y = 500, top = 0) =>
  calloutPlacement(x, y, band.l, band.r, top);

// The one size (user, 2026-11-09: "give callouts a fixed width and height to avoid the resize").
describe("the panel's one size", () => {
  it("the reach is the standoff plus the size, so placement and the drawn box agree", () => {
    expect(CALLOUT_REACH_X).toBe(CALLOUT_OFF_X + CALLOUT_W);
    expect(CALLOUT_REACH_Y).toBe(CALLOUT_OFF_Y + CALLOUT_H);
  });
});

describe("callout standoff", () => {
  it("derives the reach from the standoff, never the other way round", () => {
    // The reach is the standoff plus the panel itself, so it must exceed it on both axes. This
    // is the guard on the "change all four together" hazard the constants were split across.
    expect(CALLOUT_REACH_X).toBeGreaterThan(CALLOUT_OFF_X);
    expect(CALLOUT_REACH_Y).toBeGreaterThan(CALLOUT_OFF_Y);
  });

  it("the standoff is the approved pair, on the 1.4 slope the leader was tuned at", () => {
    // The stylesheet reads it as `--co-off-x/y` (SceneCallout writes the variables), so this pins
    // the VALUE the user approved (2026-10-25: "a bit shorter" than 100/140) and its slope.
    expect([CALLOUT_OFF_X, CALLOUT_OFF_Y]).toEqual([56, 78]);
    expect(CALLOUT_OFF_Y / CALLOUT_OFF_X).toBeCloseTo(1.4, 1);
  });
});

describe("calloutPlacement on desktop", () => {
  it("stands up-right in open space", () => {
    expect(at(700, DESKTOP)).toEqual({ show: true, flip: false, drop: false });
  });

  it("flips toward the left once the panel would overrun the right edge", () => {
    expect(at(DESKTOP.r - CALLOUT_REACH_X - 1, DESKTOP).flip).toBe(false);
    expect(at(DESKTOP.r - CALLOUT_REACH_X + 1, DESKTOP).flip).toBe(true);
  });

  it("drops below the anchor only near the top of the canvas", () => {
    expect(at(700, DESKTOP, CALLOUT_REACH_Y + 1).drop).toBe(false);
    expect(at(700, DESKTOP, CALLOUT_REACH_Y - 1).drop).toBe(true);
  });

  it("measures drop against the canvas top, not the viewport's", () => {
    // The canvas sits under the command bar (and its filter strip, when open), so `top` moves.
    expect(at(700, DESKTOP, CALLOUT_REACH_Y - 10, 0).drop).toBe(true);
    expect(at(700, DESKTOP, CALLOUT_REACH_Y - 10, 0 - CALLOUT_REACH_Y).drop).toBe(false);
  });

  it("shows everywhere across a desktop band — the tier never declines on width", () => {
    for (let x = DESKTOP.l; x <= DESKTOP.r; x += 25) {
      expect(at(x, DESKTOP).show).toBe(true);
    }
  });
});

describe("calloutPlacement against an overlaying sheet", () => {
  it("keeps the callout the Explore sheet leaves room for", () => {
    // The live case at 900px: anchor 450, panel 551..696, clear canvas. It rendered correctly
    // before this rule existed and must go on doing so.
    expect(at(450, TABLET_EXPLORE)).toEqual({ show: true, flip: false, drop: false });
  });

  it("declines the anchor hidden UNDER a sheet", () => {
    expect(at(200, TABLET_EXPLORE).show).toBe(false);
    expect(at(700, TABLET_BOTH).show).toBe(false);
  });

  it("declines rather than render the fragment between two sheets", () => {
    // The reported defect: 900px, both sheets open, a geo node at x=450. The panel had 25px.
    expect(at(450, TABLET_BOTH).show).toBe(false);
  });

  it("declines on the LEFT sheet alone too — the defect is not a both-sheets corner case", () => {
    // An anchor just inside the Explore sheet's edge has no room to its left and, on a narrow
    // enough band, none to its right either.
    expect(at(320, { l: 300, r: 600 }).show).toBe(false);
  });

  it("flips into the room the sheet leaves instead of declining", () => {
    // Explore open, anchor near the right of a wide-enough band: no room right, plenty left.
    expect(at(700, TABLET_EXPLORE)).toEqual({ show: true, flip: true, drop: false }); // 700 − 372 = 328 ≥ 300
  });

  it("never flips into the sheet it just avoided", () => {
    const p = at(440, { l: 300, r: 820 });
    expect(p.show).toBe(true);
    expect(p.flip).toBe(false); // 440 + 372 = 812 fits right; flipping would land at 68, under the sheet
  });

  it("on the desktop rails' SOFT band a panel that fits on neither side takes the roomier side", () => {
    // 1400px viewport, rails pulling the band to 360..1030, a hub framed at the centre — a band
    // the full reach (344) clears on neither side.
    const rails = { l: 360, r: 1030 };
    expect(at(700, rails).show).toBe(false); // the sheets' rule: hidden
    const soft = calloutPlacement(700, 500, rails.l, rails.r, 0, { overrun: true });
    expect(soft).toMatchObject({ show: true, flip: true }); // 340 of room left vs 330 right
    expect(calloutPlacement(600, 500, rails.l, rails.r, 0, { overrun: true })).toMatchObject({ show: true, flip: false });
    // A measured panel narrower than the widest one fits where the constant did not.
    expect(calloutPlacement(700, 500, rails.l, rails.r, 0, { reachX: CALLOUT_OFF_X + 220 })).toMatchObject({ show: true, flip: false });
    // Outside the band is still nothing, soft or not.
    expect(calloutPlacement(200, 500, rails.l, rails.r, 0, { overrun: true }).show).toBe(false);
  });

  it("declines when the sheets leave no band at all", () => {
    expect(calloutPlacement(450, 500, 600, 300, 0).show).toBe(false);
    expect(calloutPlacement(450, 500, 450, 450, 0).show).toBe(false);
  });
});

// The leader-end inset — where the leader INK stops short of the panel corner. Both owners
// (SceneCallout's primary leader, Engine's multi-leader fan corner) read this one constant;
// the pin is that it stays a small positive inset, well inside the leader's own run.
describe("CALLOUT_LEG_INSET", () => {
  it("is a small positive inset inside the leader's run", () => {
    expect(CALLOUT_LEG_INSET).toBeGreaterThan(0);
    expect(CALLOUT_LEG_INSET).toBeLessThan(CALLOUT_OFF_Y);
  });
});

describe("calloutHangs — the second Snapshots label, below-left of its bar", () => {
  // Measured live at 1600×900: the global snapshot's bar projects to about (772, 574) and the
  // bottom band's top edge sits at 770.
  const BAR = { x: 772, y: 574 };
  const BAND_TOP = 770;

  it("hangs into the strip between the floor and the band on a desktop frame", () => {
    expect(calloutHangs(BAR.x, BAR.y, DESKTOP.l, DESKTOP.r, BAND_TOP - 10)).toBe(true);
  });

  it("declines when the strip is too short, so the caller stands the label where it always stood", () => {
    // A 780px-high window: the band rides up and the floor's bar sits close above it.
    expect(calloutHangs(BAR.x, 650 - CALLOUT_HANG_REACH_Y + 1, DESKTOP.l, DESKTOP.r, 650)).toBe(false);
  });

  it("declines when the panel would run off the band's left edge", () => {
    expect(calloutHangs(CALLOUT_HANG_REACH_X - 1, BAR.y, DESKTOP.l, DESKTOP.r, BAND_TOP)).toBe(false);
    expect(calloutHangs(TABLET_EXPLORE.l + 40, BAR.y, TABLET_EXPLORE.l, TABLET_EXPLORE.r, 2000)).toBe(false);
  });

  it("declines an anchor outside the band, and a band that does not exist", () => {
    expect(calloutHangs(100, BAR.y, TABLET_EXPLORE.l, TABLET_EXPLORE.r, 2000)).toBe(false);
    expect(calloutHangs(BAR.x, BAR.y, 600, 600, 2000)).toBe(false);
  });

  it("shortens BOTH axes by one factor — the leader keeps the standing label's angle", () => {
    // The reach is the scaled standoff plus the panel, on each axis. A factor applied to one
    // axis alone would turn the line, which is the one thing the hang must not do.
    expect(CALLOUT_HANG_K).toBeGreaterThan(0);
    expect(CALLOUT_HANG_K).toBeLessThan(1);
    expect(CALLOUT_HANG_REACH_X - (CALLOUT_REACH_X - CALLOUT_OFF_X)).toBe(Math.round(CALLOUT_OFF_X * CALLOUT_HANG_K));
    expect(CALLOUT_HANG_REACH_Y).toBeGreaterThan(Math.round(CALLOUT_OFF_Y * CALLOUT_HANG_K));
  });

  it("mirrors the factor app/globals.css hardcodes", () => {
    // :is(#callout, #callout-2)[data-hang] { --co-k: 0.55 } — change both or neither.
    expect(CALLOUT_HANG_K).toBe(0.55);
  });
});

describe("calloutCrowns — Issued and removed's label, centred over the line between its circles", () => {
  // Measured live at 2536×1624 (the user's frame): the header line's middle projects to about
  // (1170, 495) with the free band 650..1750 and the command bar's bottom at 130.
  const MID = { x: 1170, y: 495 };
  const BAND = { l: 650, r: 1750 };

  it("crowns a line with room above it and the panel's width on both sides", () => {
    expect(calloutCrowns(MID.x, MID.y, BAND.l, BAND.r, 130)).toBe(true);
  });

  it("declines when the panel would overrun either edge of the band", () => {
    expect(calloutCrowns(BAND.l + CALLOUT_W / 2 - 1, MID.y, BAND.l, BAND.r, 130)).toBe(false);
    expect(calloutCrowns(BAND.r - CALLOUT_W / 2 + 1, MID.y, BAND.l, BAND.r, 130)).toBe(false);
    expect(calloutCrowns(BAND.l + CALLOUT_W / 2, MID.y, BAND.l, BAND.r, 130)).toBe(true);
  });

  it("declines when the line is too near the top for the standoff and the panel", () => {
    expect(calloutCrowns(MID.x, 130 + CALLOUT_REACH_Y - 1, BAND.l, BAND.r, 130)).toBe(false);
    expect(calloutCrowns(MID.x, 130 + CALLOUT_REACH_Y, BAND.l, BAND.r, 130)).toBe(true);
  });

  it("declines an anchor outside the band, and a band that does not exist", () => {
    expect(calloutCrowns(100, MID.y, BAND.l, BAND.r, 130)).toBe(false);
    expect(calloutCrowns(MID.x, MID.y, 900, 900, 130)).toBe(false);
  });
});

describe("calloutPhoneName — the phone label is the subject's name beside its ring", () => {
  // A panel over the scene repeated the open card and covered the subject's surroundings (user,
  // 2026-11-29); the name alone sits beside the ring, to the right unless the right cannot hold it.
  const W = 390, TOP = 64, BOTTOM = 500, NW = 80, AIR = 8;
  const name = (x: number, y = 300, w = NW) => calloutPhoneName(x, y, 0, W, TOP, BOTTOM, w);

  it("sits to the right of the ring where the right has room", () => {
    expect(name(195)).toMatchObject({ show: true, flip: false });
    expect(name(W - AIR - CALLOUT_NAME_GAP - NW)).toMatchObject({ show: true, flip: false });
  });
  it("flips to the left near the right edge", () => {
    expect(name(W - AIR - CALLOUT_NAME_GAP - NW + 1)).toMatchObject({ show: true, flip: true });
  });
  it("a name too long for either side stays on the roomier one, and may take only that side's room", () => {
    expect(name(150, 300, 400)).toEqual({ show: true, flip: false, room: W - AIR - (150 + CALLOUT_NAME_GAP) });
    expect(name(240, 300, 400)).toEqual({ show: true, flip: true, room: 240 - CALLOUT_NAME_GAP - AIR });
  });
  it("hides when the subject is under the bar, under the sheet or outside the band", () => {
    expect(name(195, TOP - 1).show).toBe(false);
    expect(name(195, BOTTOM + 1).show).toBe(false);
    expect(name(-5).show).toBe(false);
    expect(calloutPhoneName(195, 300, 200, 200, TOP, BOTTOM, NW).show).toBe(false);
  });
});

describe("calloutRoomShift", () => {
  it("moves a subject centred in the gap left just far enough that its panel fits on the right", () => {
    const gap = 528, shift = calloutRoomShift(gap);
    expect(shift).toBeGreaterThan(0);
    // The anchor, centred less the shift, leaves the reach and the pad before the right edge.
    expect(gap / 2 - shift + CALLOUT_REACH_X + CALLOUT_ROOM_PAD).toBeCloseTo(gap);
    expect(calloutPlacement(gap / 2 - shift, 400, 0, gap, 0)).toMatchObject({ show: true, flip: false });
  });
  it("is 0 where the gap already holds the panel beside a centred subject, and never past a third of a narrow gap", () => {
    expect(calloutRoomShift(2 * (CALLOUT_REACH_X + CALLOUT_ROOM_PAD) + 40)).toBe(0);
    expect(calloutRoomShift(300)).toBeCloseTo(100);
  });
});


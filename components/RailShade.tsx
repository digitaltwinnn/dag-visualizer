"use client";

import { useEffect, type ReactNode } from "react";
import { useStore } from "@/src/store/store";
import { useBreakpoint } from "@/components/useBreakpoint";

// DESKTOP rail collapse-to-thread + scene-yield dim (card-redesign follow-up, 2026-08-08 — the
// scene is the star; adjudicated against literal auto-collapse-on-interact, which hides the
// interaction's own feedback surface and churns constantly under orbit damping). BOTH rails
// collapse together (user: they're symmetric, and the motive is whole-HUD) — the ONE control is
// the command bar's PresentationToggle (SCENE state); this wrapper just realizes it per rail:
//   · `visibility:hidden` (not display:none) so layout is preserved and the thread keeps
//     measuring its dots — they remain as the minimized rail (the possibility map);
//   · DIMS while the user's own hand is on the camera — see `useSceneYield`. NOT for a commit
//     flight: this is the desktop rail, and `flight` is opted into by the phone dock alone.
// States + reduced-motion live in the `.rail-shade` recipe (globals.css), which fades the HUD
// BACK faster than it steps aside — the return answers a gesture already finished.
export function RailShade({ children }: { children: ReactNode }) {
  const hidden = useStore((s) => s.railsHidden);
  const yielding = useSceneYield();
  return (
    // ⚠️ `flex-none`, NEVER `min-h-0` (found 2026-10-03, chasing "the swipe has some flashes"). The
    // rail is the scroller and this wrapper is its one flex child. Shrinkable, it took the rail's
    // own height and let the cards overflow IT — so the `--rail-fade` runway that `.rail-clip`
    // adds as padding shortened this box instead of extending the scroll, and RailScroll's
    // measure (scrollHeight minus the runway) read one height with the class and another
    // without. Whenever the cards overran the lane by less than the fade, the class flipped on
    // and off EVERY FRAME — the rail's bottom mask strobing, measured at 60 toggles a second —
    // and at any overrun the last card could never scroll clear of the fade. Unshrinkable, the
    // padding lands after the content and both hold.
    <div
      className="rail-shade flex flex-col gap-[var(--rail-gap)] flex-none"
      data-hidden={hidden ? "" : undefined}
      data-dim={!hidden && yielding ? "" : undefined}
    >
      {children}
    </div>
  );
}

/**
 * The ONE read behind the HUD's step-back. Two channels, because the Engine writes them from
 * different places and for different reasons:
 *
 *   · `sceneDragging` — the USER's own hand on the camera (OrbitControls input only, never Engine
 *     tweens). Every tier yields to it: direct manipulation is the scene being addressed.
 *   · `cameraFlying` — the ENGINE answering a commit (user, 2026-08-12: "when we swipe a card or
 *     click another one in the card hierarchy the scene moves the camera accordingly; during this
 *     short animation period can we apply a similar effect to the cards/panels"). OPT-IN via
 *     `flight`, and only the PHONE dock opts in.
 *
 * ⚠️ THE COMMIT-FLIGHT DIM IS FOR PHONE ONLY (user, 2026-08-13). Every wider tier already has a
 * step-aside the user is expected to reach for, so dimming its cards for 1.4s after every commit
 * spends motion on a problem that tier doesn't have: desktop has the command bar's SCENE toggle
 * (and its rails sit BESIDE the scene, not over it), and the tablet edge-tab sheet is dismissed by
 * the same tab that opened it, with the scene keeping full width behind it. Phone has neither — a
 * 60vh sheet over a persistent dock bar, where the flight is the only moment the view underneath
 * is worth seeing. The gate is STRUCTURAL rather than a media query: `RailShade` is rendered by
 * the desktop branch of ExploreRail/Inspector, `RailDock` by the tablet and phone ones, and within
 * RailDock the phone branch is the one passing `trigger="bottom-bar-half"` — so the surface that
 * opts in IS the tier (convention 7's allow-list), with no breakpoint to keep in sync.
 */
export function useSceneYield(opts?: { flight?: boolean }): boolean {
  const flight = !!opts?.flight;
  // ONLY WHILE THE SCENE IS ON SCREEN (user, 2026-10-25: on the phone's raw page a row click left
  // "the bottom section transparent for the duration of the (scene) animation"). The dim exists
  // so the view underneath can be seen moving; under the raw layer the scene has receded behind
  // the pane, and the dock — which stays on the raw page — was fading for nothing.
  // ⚠️ ONE SELECTOR, THE ANSWER (2026-11-29, the smoothness pass): subscribing to the three inputs
  // separately re-rendered every caller whenever any of them moved — the top bar, the band and the
  // register switch re-rendered on every commit's camera flight although none of them opts into
  // `flight`, measured as a third of a card tap's render on a phone. The selector returns the
  // boolean itself, so a caller re-renders only when its answer changes.
  return useStore((s) => s.section === "scene" && (s.sceneDragging || (flight && s.cameraFlying)));
}

/** THE PHONE'S CLEARED STAGE (see `html[data-scene-deep]` in globals.css): raises the attribute
 *  while the reader's own hand is on the scene, on the phone tier, with no sheet open. Only the
 *  hand, never a commit flight — a flight follows a tap on a control, and the bar that was just
 *  tapped must not vanish under the finger. Renders nothing; mounted once by the shell. */
export function PhoneSceneYield(): null {
  const bp = useBreakpoint();
  const yielding = useSceneYield();
  const collapsed = useStore((s) => s.phoneDock == null);
  const on = bp === "phone" && yielding && collapsed;
  useEffect(() => {
    const root = document.documentElement;
    if (on) root.dataset.sceneDeep = "";
    else delete root.dataset.sceneDeep;
    return () => {
      delete root.dataset.sceneDeep;
    };
  }, [on]);
  return null;
}

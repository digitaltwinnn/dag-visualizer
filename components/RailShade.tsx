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
//   · DIMS while the user's own hand is on the camera — see `useSceneYield`.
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
 * The ONE read behind the HUD's step-back: `sceneDragging`, the USER's own hand on the camera
 * (OrbitControls input only, never Engine tweens). Every tier yields to it: direct manipulation is
 * the scene being addressed.
 *
 * ⚠️ NO DIM FOR A COMMIT FLIGHT (user, 2026-12-11: "The phone card-fade while the scene moves is kinda
 * distracting; remove it"). From 2026-08-12 the phone sheet also stepped back while the Engine flew
 * the camera after a commit (`cameraFlying`), so the card just tapped faded under the finger on every
 * selection. Only the reader's own hand dims the HUD now, on every tier.
 */
export function useSceneYield(): boolean {
  // ONLY WHILE THE SCENE IS ON SCREEN (user, 2026-10-25: on the phone's raw page a row click left
  // "the bottom section transparent for the duration of the (scene) animation"). The dim exists
  // so the view underneath can be seen moving; under the raw layer the scene has receded behind
  // the pane, and the dock — which stays on the raw page — was fading for nothing.
  // ONE SELECTOR, THE ANSWER (2026-11-29, the smoothness pass): a caller re-renders only when the
  // boolean changes, never on each of its inputs.
  return useStore((s) => s.section === "scene" && s.sceneDragging);
}

/** THE PHONE'S CLEARED STAGE (see `html[data-scene-deep]` in globals.css): raises the attribute
 *  while the reader's own hand is on the scene, on the phone tier, with no sheet open. Renders
 *  nothing; mounted once by the shell. */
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

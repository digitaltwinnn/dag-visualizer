"use client";

import { useEffect } from "react";

// THE VIEWPORT GUARD (user, 2026-11-29: "keep the phone bottom section at the bottom when running
// across different browsers like x app embedded"). The app is one fixed stage — nothing on the page
// scrolls, every bar is `position: fixed` — and an embedded browser (X's, others' in-app WebViews)
// can break that in two ways a normal browser does not:
//
//  1. THE DOCUMENT SCROLLS ANYWAY. `overflow: hidden` on html/body does not stop an iOS WebView from
//     panning the document (a rubber-band, a focus scroll, a toolbar collapse), and a scrolled
//     document carries the layout viewport — and every `bottom: 0` bar with it — off the visible
//     area. So the document is held at 0: any scroll is undone the moment it happens.
//  2. A STALE VIEWPORT. An in-app browser that presents the page while its own sheet is still
//     animating can leave WebKit's fixed elements placed for the smaller frame they were first laid
//     out in, until something forces a re-layout — the bottom section then sits mid-screen. So the
//     guard re-asserts the stage (scroll to 0, a fresh `--app-h`) on every viewport signal, and
//     again shortly after load and after a return to the tab, when no signal may fire at all.
//
// `--app-h` is the window's live inner height, for any rule that wants it instead of `100%`/`dvh`
// (whose support and meaning vary in exactly these browsers). Renders nothing; mounted once.
export default function ViewportGuard(): null {
  useEffect(() => {
    const root = document.documentElement;
    const vv = window.visualViewport;
    // A focused text field may scroll the page to stay above the keyboard; that one scroll is the
    // browser's to make, and it is undone when the field lets go (the next signal settles it).
    const typing = () => {
      const a = document.activeElement;
      return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || (a as HTMLElement).isContentEditable);
    };
    const settle = () => {
      if ((window.scrollX !== 0 || window.scrollY !== 0) && !typing()) window.scrollTo(0, 0);
      const h = `${Math.round(window.innerHeight)}px`;
      if (root.style.getPropertyValue("--app-h") !== h) root.style.setProperty("--app-h", h);
    };
    const later = [120, 400, 1200].map((ms) => window.setTimeout(settle, ms));
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      settle();
      later.push(window.setTimeout(settle, 400));
    };
    settle();
    window.addEventListener("scroll", settle, { passive: true });
    window.addEventListener("resize", settle);
    window.addEventListener("orientationchange", settle);
    window.addEventListener("pageshow", settle);
    document.addEventListener("visibilitychange", onVisible);
    document.addEventListener("focusout", settle);
    vv?.addEventListener("resize", settle);
    return () => {
      later.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("scroll", settle);
      window.removeEventListener("resize", settle);
      window.removeEventListener("orientationchange", settle);
      window.removeEventListener("pageshow", settle);
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("focusout", settle);
      vv?.removeEventListener("resize", settle);
    };
  }, []);
  return null;
}

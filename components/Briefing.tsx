"use client";

import { useEffect, useRef, useState } from "react";
import { track } from "@vercel/analytics";
import { cn } from "@/lib/utils";
import { AI_NOTES_ICON } from "@/components/icons";
import { briefingReq, briefingWords } from "@/components/notes/briefingNote";
import { AI_TITLE } from "@/components/notes/noteSubject";
import TypedNote from "@/components/notes/TypedNote";
import useNote from "@/components/notes/useNote";
import EcgMark from "@/components/topbar/EcgMark";
import { useBreakpoint } from "@/components/useBreakpoint";
import type { NoteView } from "@/src/data/noteTypes";
import { BLOCKS_PAGE, VIEWS } from "@/components/views";
import { breakpointOf } from "@/src/data/breakpoint";
import { SITE_ORIGIN } from "@/src/data/site";
import { BRIEFING_STOPS, stopRegister, type BriefingStop, BRIEFING_TYPE_SLOW, HANDOVER_SHEET_AT_MS, BRIEFING_WORDS_OUT_MS, SCENE_WAIT_MS, STOP_MS, briefsOn, hasLanded, mayAdvance, nextStop, prevStop } from "@/src/engine/domain/briefing";
import { switchLedgerRegister } from "@/src/store/applyClickActions";
import { useStore } from "@/src/store/store";

// THE BRIEFING (`domain/briefing.ts` has the tour as data, the design is in docs/superpowers/specs):
// the controller and the caption. It writes `store.briefing`, and everything else follows that one
// channel: the HUD stands down, the URL holds, the Engine runs the pace and lifts the scene.
//
// Skip or Escape ends it where it stands: the visitor stays in that view, the words fade, and the
// interface arrives through the HUD's own fade. The scene stays the scene (user, 2026-11-01): the
// pointer passes through to the canvas, a drag orbits as it always does, and it holds the clock. It
// is framed as the view rests, the HUD standing invisible where it will land, so the end moves
// nothing on desktop and tablet. Run to its end, it takes three beats (`BRIEFING_WORDS_OUT_MS`): the
// words go, the scene moves alone, the HUD arrives as it lands.
// The clock is frame-driven, so a hidden tab holds the tour instead of running it out unseen.

const SEEN_KEY = "dag:briefed";

function seenThisSession(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) != null;
  } catch {
    return false;
  }
}

function markSeen(): void {
  try {
    sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Private mode: the tour simply plays again next time.
  }
}

type End = "done" | "skip" | "key" | "back" | "unready";

function endBriefing(stop: number, how: End): void {
  const s = useStore.getState();
  if (how === "done") s.setMode(BRIEFING_STOPS[0]!.mode);
  // A tour played to its end hands the live view over (`components/TourHandover.tsx`); any other
  // ending is the reader already taking it.
  if (how === "done") s.setHandover(true);
  s.setBriefing(null); // after the mode, so the route publishes where the tour left off
  // ON THE PHONE THE TOUR HANDS OVER TO THE EXPLORE SHEET (user, 2026-11-03: "after intro also open
  // the 'explore' section by default"): the tour is the one arrival that ends with the reader on
  // their own, and a bare globe over a closed dock left them to find the list. Not a pick, so the
  // no-auto-open rule (a selection never opens a sheet) is untouched.
  // It opens once the dock bar has faded back in (`HANDOVER_SHEET_AT_MS`), and only if the reader
  // has not taken over meanwhile — a tap on a dock half or a gesture that ended the hand-over.
  if (how === "done" && breakpointOf(window.innerWidth) === "phone") {
    window.setTimeout(() => {
      const now = useStore.getState();
      if (now.handover && now.briefing == null && now.phoneDock == null && breakpointOf(window.innerWidth) === "phone") now.setPhoneDock("explore");
    }, HANDOVER_SHEET_AT_MS);
  } else if (breakpointOf(window.innerWidth) === "phone") s.setPhoneDock("explore");
  track("briefing-end", { how, at: stopLabel(BRIEFING_STOPS[stop]!) });
}

/** What a stop is called: its view, or the register that makes the Snapshots view a second stop. */
const stopLabel = (stop: BriefingStop): string => (stop.register === "blocks" ? "blocks" : stop.mode);
const stopName = (stop: BriefingStop): string => (stop.register === "blocks" ? BLOCKS_PAGE.name : VIEWS.find((v) => v.id === stop.mode)!.name);

/** Show a stop: its view, then its register (a stop with none puts the Snapshots view back in its
 *  own, so a stop that carries a register never leaves the next one showing it). */
function showStop(stop: BriefingStop): void {
  // The register first, then the view (review I2): one URL write, the view's motion cause kept.
  switchLedgerRegister(stopRegister(stop));
  useStore.getState().setMode(stop.mode);
}

/** Move the tour to a stop: the clock starts over there, so a stop stepped to gets its full time. */
const goTo = (i: number) => {
  const s = useStore.getState();
  showStop(BRIEFING_STOPS[i]!);
  s.setBriefing(i);
};

export default function Briefing() {
  const stop = useStore((s) => s.briefing);
  // The stop on screen outlives the tour by the words' own fade, so an end never cuts them.
  const [shown, setShown] = useState<number | null>(null);
  if (stop != null && stop !== shown) setShown(stop);

  useEffect(() => {
    if (stop != null || shown == null) return;
    const id = setTimeout(() => setShown(null), BRIEFING_WORDS_OUT_MS);
    return () => clearTimeout(id);
  }, [stop, shown]);

  useEffect(() => {
    if (!briefsOn({ pathname: location.pathname, seen: seenThisSession() })) return;
    markSeen();
    useStore.getState().setBriefing(0);
  }, []);

  return shown == null ? null : <Tour stop={shown} leaving={stop == null} />;
}

function Tour({ stop, leaving }: { stop: number; leaving: boolean }) {
  const phone = useBreakpoint() === "phone";
  const ready = useStore((s) => s.sceneReady);
  // Every stop's note is asked for at the start, so a line is on hand when its view arrives.
  const geo = useNote(briefingReq({ mode: "geo" }));
  const ledger = useNote(briefingReq({ mode: "ledger" }));
  const hyper = useNote(briefingReq({ mode: "hyper" }));
  const trend = useNote(briefingReq({ mode: "trend" }));
  const at = BRIEFING_STOPS[stop]!;
  const view = stopLabel(at);
  // Every stop has its own note.
  const noteView = briefingReq(at).view;
  const notes: Partial<Record<NoteView, ReturnType<typeof useNote>>> = { geo, ledger, hyper, trend };
  const words = briefingWords(noteView, notes[noteView]?.res ?? null);
  const name = stopName(at);
  const fill = useRef<HTMLElement | null>(null);
  // The last stop's time is up: the ending's three beats run from here.
  const [ending, setEnding] = useState(false);
  const fading = ending || leaving;
  // The scene is pressed: a drag, or the moment before one. A visitor turning a view has not finished
  // with it. Read off the press itself, so a press that never moves holds the tour too.
  const held = useRef(false);

  // On the scene, not on the mount: a stop nobody could see is no stop, and the first mount runs
  // before analytics has its queue.
  useEffect(() => {
    if (ready) track("briefing-stop", { stop: view });
  }, [ready, view]);

  useEffect(() => {
    if (fading) return;
    let raf = 0;
    let last = performance.now();
    let waited = 0;
    let ran = 0;
    const tick = (now: number) => {
      const since = Math.max(0, now - last); // a frame's own time can fall before the stop began
      const dt = Math.min(since, 1000); // a tab coming back must not jump the tour; a slow phone keeps real time
      waited += dt;
      last = now;
      const s = useStore.getState();
      if (s.engineFailed || (!s.sceneReady && waited > SCENE_WAIT_MS)) return endBriefing(stop, "unready");
      if (s.sceneReady && !held.current) ran += dt;
      if (fill.current) fill.current.style.transform = `scaleX(${Math.min(1, ran / STOP_MS)})`;
      if (!held.current && mayAdvance(ran, s.motionPhase)) {
        const next = nextStop(stop);
        if (next == null) return setEnding(true);
        goTo(next);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [stop, view, fading]);

  // THE ENDING'S SECOND AND THIRD BEATS: the globe comes back, and the HUD arrives as it lands.
  useEffect(() => {
    if (!ending || leaving) return;
    const start = performance.now();
    let raf = 0;
    let moved = false;
    let saw = false;
    const tick = (now: number) => {
      const since = now - start;
      const s = useStore.getState();
      if (!moved && since >= BRIEFING_WORDS_OUT_MS) {
        moved = true;
        s.setMode(BRIEFING_STOPS[0]!.mode);
        s.setBriefingLanding(true);
      } else if (moved) {
        saw ||= s.motionPhase != null;
        if (hasLanded(since - BRIEFING_WORDS_OUT_MS, saw, s.motionPhase)) return endBriefing(stop, "done");
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ending, leaving, stop]);

  useEffect(() => {
    const press = (e: PointerEvent) => {
      if (e.target instanceof HTMLCanvasElement) held.current = true;
    };
    const release = () => {
      held.current = false;
    };
    window.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
    };
  }, []);

  useEffect(() => {
    if (leaving) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") endBriefing(stop, ending ? "done" : "key");
      if (ending) return;
      const step = e.key === "ArrowRight" ? nextStop(stop) : e.key === "ArrowLeft" ? prevStop(stop) : null;
      if (step != null) goTo(step);
    };
    const onPop = () => endBriefing(stop, ending ? "done" : "back");
    window.addEventListener("keydown", onKey);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onPop);
    };
  }, [stop, ending, leaving]);

  const live = fading ? "pointer-events-none" : "pointer-events-auto";
  const bars = (
    <div className={cn("flex flex-1 gap-1", live)}>
      {/* Each segment is a way back or forward. Out of the Tab order, so Skip stays the first stop
          for a keyboard, which has the arrow keys. A stop's fill is keyed on the tour's stop: the
          clock writes it by hand, and React would not repaint one stepped back past. */}
      {BRIEFING_STOPS.map((v, i) => (
        <button
          key={stopLabel(v)}
          type="button"
          tabIndex={-1}
          aria-label={`Go to ${stopName(v)}`}
          onClick={() => goTo(i)}
          className="group -my-3 flex-1 py-3 touch:-my-5 touch:py-5"
        >
          <span className="block h-[5px] overflow-hidden rounded-full bg-foreground/20 group-hover:bg-foreground/40">
            <i
              key={stop}
              ref={i === stop ? fill : undefined}
              className="block h-full origin-left bg-[var(--ai-mark)]"
              style={{ transform: `scaleX(${i < stop ? 1 : 0})` }}
            />
          </span>
        </button>
      ))}
    </div>
  );
  const skip = (
    <button
      type="button"
      onClick={() => endBriefing(stop, "skip")}
      // A PILL, never a circle (user, 2026-11-08: "give the 'skip' button a minimal width, it becomes a
      // circle sometimes"): the row it sits in squeezed it to its padding — a fixed minimum width and
      // no shrink hold its shape at every tier.
      className={cn("h-10 min-w-[5.5rem] shrink-0 rounded-full bg-foreground px-6 text-body font-semibold text-background hover:bg-foreground/85 max-[700px]:px-3 touch:min-h-11", live)}
    >
      Skip
    </button>
  );
  // The top bar that carries the brand is stood down, so the tour says where you are itself. The
  // footer that says this is unofficial is stood down with it, so that line rides the name.
  const site = (
    <span className="flex shrink-0 flex-col gap-0.5">
      <span className="flex items-center gap-1.5 text-body font-semibold text-foreground">
        <EcgMark />
        {new URL(SITE_ORIGIN).host}
      </span>
      <span className="text-label tracking-caps uppercase text-primary-ink select-none">
        unofficial community project
      </span>
    </span>
  );
  const Mark = AI_NOTES_ICON;
  const who = words.ai && (
    <span className="flex shrink-0 items-center gap-1.5 text-body font-semibold text-[var(--ai-mark)]">
      <Mark aria-hidden className="size-3.5" />
      Powered by {AI_TITLE}
    </span>
  );

  return (
    <section
      aria-label="Network briefing"
      className="fixed inset-0 z-50 pointer-events-none"
    >
      {/* The caption types itself in, so a screen reader hears this instead: one region, standing
          from the start, so the first stop is announced and each is announced once. */}
      <p className="sr-only" aria-live="polite">{ready ? `${name}: ${words.text}` : ""}</p>
      {ready && (
        <div
          className={cn("absolute inset-0 transition-opacity ease-out motion-reduce:transition-none", fading && "opacity-0")}
          style={{ transitionDuration: `${BRIEFING_WORDS_OUT_MS}ms` }}
        >
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[30%] [background:linear-gradient(transparent,var(--scene-ground)_25%)] max-[700px]:h-[44%] max-[700px]:[background:linear-gradient(transparent,var(--scene-ground)_38%)]" />
          {phone ? (
            <div className="absolute inset-x-0 top-0 flex flex-col gap-1 px-3 pt-[calc(env(safe-area-inset-top)+10px)]">
              {bars}
              {site}
            </div>
          ) : (
            <div className="absolute inset-x-0 top-0 flex items-center gap-3.5 px-[max(16px,3.7vw)] pt-[calc(env(safe-area-inset-top)+24px)]">
              {site}
              {bars}
              {skip}
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 px-[max(16px,3.7vw)] pb-[calc(env(safe-area-inset-bottom)+22px)]">
            {/* SKIP SITS IN THE THUMB'S REACH ON A PHONE (user, 2026-11-29, option 2 of `three-questions`
                B: "move the skip button to the bottom? Easier to reach"): on the caption's own label row,
                right-aligned, so the caption keeps its full width. The bars and the site name stay at the
                top as the tour's status; the wider tiers keep Skip beside the bars. */}
            {phone ? (
              <div className="mb-2 flex min-h-5 items-center justify-between gap-3">
                {who || <span />}
                {skip}
              </div>
            ) : (
              <div className="mb-1 flex min-h-5 justify-center max-[700px]:justify-start">{who}</div>
            )}
            <div aria-hidden className="mx-auto min-h-[2.52em] max-w-[79%] text-balance text-center text-briefing font-medium text-foreground max-[700px]:mx-0 max-[700px]:min-h-[3.8em] max-[700px]:max-w-full max-[700px]:text-left max-[700px]:text-wrap">
              <TypedNote key={`${stop}:${words.text}`} text={words.text} always slow={BRIEFING_TYPE_SLOW} />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

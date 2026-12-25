# #45 Recover from a failed still
Date: 2026-12-24
PR: #57

## What I did
Gave a still that fails partway the same ending as every other painter failure: the dark hero from #44.
- `startStill` in `engine.ts` now handles a rejected still.
- `paintStill` in `still.ts` throws when it can't get a 2D canvas, instead of returning `null`.
- A still that was replaced or cancelled is ignored, even if it fails afterward.

## Why
#44 left one gap. While motion is paused, the painting is made off screen by an async function, and nothing handled its rejection. With reduced motion that still is the only thing painted, so a failure left an empty hero with buttons that did nothing.

## How it works
- **An async function never throws at its caller.** Even an error before its first `await` becomes a rejected promise, so the guards around `startStill`'s callers couldn't see it.
- **The rejection handler throws again, inside `guard()`.** That reuses the #44 path: the engine destroys itself, reports the error, and `PaintingBoundary` shows the dark hero. No React code changed.
- **`null` now only means "cancelled".** Before, it also meant "no 2D canvas", so that failure was silently ignored.
- **A cancelled still can't fail.** The handler checks the still's abort signal first. If the cause is real, the still that replaced it hits it too, and reports it.
- **This removes a recovery.** Before, pressing another mode after a failed still could start one that worked. Now one failure ends the painting until a reload, matching #44's no-retry decision.
- **Results (headless Edge):** a failure forced at every step of a still, on first load, mode change, resize, and pause during the reveal, ends in the dark hero with one console error, no unhandled rejection, and no observers or listeners left.

## Problems I hit
- **The issue was out of date.** It asked for the canvas to keep what it showed, but #44 had since chosen the dark hero for every failure. I changed the criteria and left a comment saying why.
- **A silent failure the issue didn't mention:** the `null` return for a missing canvas.
- **A test that checked the wrong thing.** To test a still replaced by a resize, the failure was forced right after resizing. Resizes wait 150 ms before they're handled, so that still was current, and the dark hero was the right answer. Holding the failure until the resize had replaced it tested the real case.
- **An unfair comparison.** The first "before" build of main used webpack, which skipped Tailwind, so the page had no styles and kept resizing. Building it the normal way fixed that.

## What I learned
- **An async function never throws at its caller.** It returns a promise that
  rejects. #44's guards wrap synchronous calls, so they never saw a still fail, even
  when it failed in the first slice, before any `await`. The fix was a rejection
  handler on the still's promise that hands the error to the same guard.
- **One value shouldn't mean two things.** `paintStill` returned `null` both when it
  was cancelled and when there was no 2D context, so a missing context looked like a
  cancellation and failed silently. Now a missing context throws, and `null` only
  means "cancelled".
- **Cancelled work has to stay cancelled when it fails.** A still replaced by a mode
  change or resize, or cancelled by resuming motion, could still reject later and
  surface as an unhandled rejection. Checking the abort signal first means a stale
  still is ignored, whether it draws or fails. If the cause is real, the next still
  hits it and reports it.
- **Test the test.** One check that a stale still fails safely after a resize forced
  the failure before the resize had taken effect, so it wasn't testing what it
  claimed. After fixing it, the same test showed the bug on main and the fix on the
  branch.
- **Acceptance criteria can go out of date.** #45 was written at the same time as #44,
  and it asked to keep the last frame. #44's fix later rejected that. I updated the
  criteria and commented on the issue with the reason, so the history explains the
  change.
- **Simpler sometimes means giving something up.** Before, pressing another mode
  could recover from a failed still. Now one failure ends the painting until a
  reload. I accepted that to keep one fallback path that's tested and measured, the
  same no-retry choice as #44.

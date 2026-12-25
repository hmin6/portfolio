# #44 Keep the page usable if the painter fails
Date: 2026-12-24
PR: #55

## What I did
Isolated the painter, so an error in it costs only the painting:
- `PaintingBoundary` is an error boundary around the painting. The heading, intro, GitHub, Resume, and Pause motion stay outside it.
- `Painting` holds the canvases and the painter's effects, moved out of `PaintedHero`.
- The engine stops itself on any later error and cleans up after a failed setup.
- The fallback is the dark hero, without the time-of-day and lantern controls.

## Why
The system design review (#41) guessed that a throw during setup would replace the whole page with Next's error screen, taking the Resume link with it. Nobody had reproduced it.

## How it works
- **What React catches.** An error boundary catches errors thrown while rendering or in an effect, but not in animation frames, timers, observers, or event handlers.
- **Setup errors reach the boundary by themselves,** because `createPainter` runs in an effect inside it.
- **Later errors are passed along.** `guard()` in `engine.ts` wraps the painting work that runs after setup: frames, resizes, motion changes, button calls, and swapping in a finished still. On a throw it destroys the engine and calls `onError`. `Painting` stores the error in state and throws it again while rendering, where the boundary can catch it.
- **Every failure the engine catches gets the dark hero.** Keeping the last frame was the first plan. The text scrim is CSS, so it would survive, but strokes go straight onto the visible canvas, so a frame can be left half painted, and a resize would put the text over a stretched painting nobody measured.
- **Focus moves first.** If a control about to be hidden has focus, focus goes to Pause motion before it disappears. Pause motion stays because it also stops the string dividers.
- **Logging.** Next writes boundary-caught errors to the production console, checked in the built site, so there's no logging code.
- **Results (Edge 159):** nine kinds of forced failure all leave the page working, with one console error each and nothing left attached. The lowest text contrast on the fallback is 13.02:1. `measure:hero` still passes on the normal path. I also checked the preview by hand in Firefox, on desktop and Android.

## Problems I hit
- **Setup wasn't the only way to lose the page.** Changing mode while paused, or pausing during the opening reveal, did the same, because both run in effects.
- **A failed setup kept running.** With reduced motion the old code threw twice: `createPainter` had attached its observers before throwing, and nobody had a handle to remove them. The resize observer caused the second throw: with it turned off, the old build throws once.
- **Pause motion moved on phones.** Alone in its two-column grid, it jumped to the left. `col-start-2` keeps it on the right.
- **A focus test that misled me.** Typing the forced failure into DevTools left focus on the page body, not on Pause motion. Focus only moves if a hidden control has it when the painter fails. Forcing the failure on a timer, with focus kept on Day, showed it working.
- **Firefox warns about two unused font preloads.** The live site does the same, so it's a separate issue (#56).
- **Not covered:** a still that fails partway through is still an unhandled rejection (#45).

## What I learned
- **Where an error is thrown decides how much breaks.** React's error boundaries catch
  errors from render and effects, but not from animation frames, timers, event
  handlers or promises. So the same throw took down the whole page during setup,
  which runs in an effect, and only froze the painting in a later frame. The
  Pause and mode-change crashes surprised me most: those buttons look like event
  handlers, but their engine calls run in effects, so they could lose the page too.
- **Errors outside React have to be brought back in.** The engine guards catch a
  throw from a frame, resize or button call, stop the engine, and put the error in
  React state. Rethrowing it during render lets the boundary handle it, so those
  failures end in the same fallback as a failed setup, instead of a brown canvas or a
  Day button over a Night painting. A still that fails partway isn't covered yet (#45).
- **A failed setup has to clean up after itself.** With reduced motion, `createPainter`
  threw after attaching its observers, and the resize observer kept running, so the
  setup threw twice. The old build left 2 observers and 3 listeners attached after
  that failure; cleaning up before rethrowing leaves none.
- **One fallback beats a clever one.** Keeping the last painted frame sounded nicer,
  but a throw can leave partial strokes, and a later resize would stretch the
  painting under text whose contrast was never measured. The dark hero is one path I
  could test and measure: 13.02:1 for text and 10.62:1 for focus rings and edges.
- **Separate what you verified from what you inferred.** The plan marked which
  failures were forced in a browser and which followed from React's rules. Two
  inferences were then checked instead of trusted: the leaked observer, and whether
  boundary errors are logged in production (they are, once each, so no logging code
  was needed).
- **A test has to recreate the situation it claims to check.** My DevTools focus test
  said focus fell to the page body, and my timed test said it moved to Pause motion.
  Typing in DevTools had most likely taken focus off Day before the failure, so the
  first test never had a focused control to move. The timed test kept focus in the
  page, which is what a real visitor would have.

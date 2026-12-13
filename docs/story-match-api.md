# Story Match API (Round 5)

For story chapters (to be written later). A chapter can start a hockey match with chosen settings, pause and resume it, and read the winner and final score. The code is in `src/story/matchSession.ts`. The working example is `tests/matchSession.test.ts`.

## Start a match

```ts
import { startMatch } from '../story/matchSession';

const session = startMatch(state, {
  layout: 'team3',   // 'versus' = 1v1, 'team2' = 2v2, 'team3' = 3v3
  goalTarget: 3,     // optional: goals to win (default: the panel value, 5)
  timeLimit: 120,    // optional: seconds of live play, 0 = no clock; tied at time = sudden death
  rival: 'easy',     // optional: 'easy' | 'normal' | 'hard' Rivals for this match only
  seed: 42,          // optional: same seed + same inputs = same match
});
```

Settings apply to this match only. They never change the player's saved tuning. Anything left out uses the normal panel value, so the match plays exactly like the same mode started from the scoreboard. Your AI teammates always play at Normal.

## Run, pause, resume

```ts
// Each fixed step (120 per second), pass the player's input:
session.step(input.humanInput(renderer.view, aimFallback), dt);

session.pause();    // freezes physics, AI, and the clock; input sent while paused is discarded
session.resume();
session.isPaused;   // true / false
```

While paused, or after the match ends, `step` does nothing.

## Read the result

```ts
session.onEnd((result) => {
  // result.winner      'beach-house' (the player's team) or 'rugged-rival'
  // result.playerWon   true / false
  // result.home        player's team goals
  // result.away        Rivals' goals
  // result.decidedBy   'goalTarget' | 'timeLimit' | 'suddenDeath'
  // result.layout, result.elapsed (seconds of live play)
});

session.isOver;     // true once the match has ended
session.result();   // the same result object, or null while the match is still going
```

## Not included yet

- No story scenes, menus, or dialogue. The chapter decides what to do with the result.
- No pause key or on-screen pause button. The browser game does not call this API yet; wiring it to the story UI comes with the story.
- Goalie difficulty is not a per-match setting, because both goalies share one global setting.

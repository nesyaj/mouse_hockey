import { describe, expect, it } from 'vitest';
import { HOME_TEAM, PLAYER_ID, RIVAL_ID } from '../src/core/state';
import type { HumanInput } from '../src/core/control';
import type { GameEvent } from '../src/core/events';
import { startMatch } from '../src/story/matchSession';
import type { MatchResult } from '../src/modes/match';
import { DT, freshState, freshTuning } from './helpers';
import { holdPuck, park } from './versusHelpers';

/** The human's input for one step (all buttons released unless set). */
const input = (shoot = false, aim = { x: 0, y: -600 }): HumanInput => ({
  cmd: { move: { x: 0, y: 0 }, aim, shoot },
  switchPressed: false,
});

/**
 * Round 5 example: how a future story chapter uses the match API.
 * Start a 1v1 with chosen settings, pause and resume it, and read the winner and final score.
 * The goal is scripted (open net, frozen goalies) so the result is the same on every machine.
 */
describe('story match API (Round 5)', () => {
  it('example: start a configured match, pause and resume it, then read the winner and score', () => {
    const state = freshState(); // the game starts in Free Practice, as in the browser
    const saved = freshTuning();

    // 1. A story starts a match with its own settings.
    const session = startMatch(state, { layout: 'versus', goalTarget: 1, rival: 'hard', seed: 3 });
    expect(state.layout).toBe('versus');
    expect(session.match.goalTargetFor(state)).toBe(1);
    expect(session.match.ai.debugLines()[0]).toContain('rival AI');
    // The settings apply to this match only: the saved tuning is untouched.
    expect(state.tuning.match).toEqual(saved.match);
    expect(state.tuning.ai).toEqual(saved.ai);

    let result: MatchResult | null = null;
    let endCalls = 0;
    session.onEnd((r) => {
      result = r;
      endCalls++;
    });

    // Wait out the "get ready" pause.
    while (session.match.phase !== 'live') session.step(input(), DT);

    // Set up a sure goal: goalies frozen, the top net's right side open, the player holding the puck.
    state.tuning.goalie.speed = 0;
    state.tuning.goalie.acceleration = 0;
    const goal = state.goals[0];
    state.goalies[0].pos = { x: -45, y: goal.lineY + 9 };
    const player = state.skaters.find((s) => s.id === PLAYER_ID)!;
    const rival = state.skaters.find((s) => s.id === RIVAL_ID)!;
    park(rival, { x: 250, y: 300 });
    const target = { x: 25, y: goal.lineY - 10 };
    holdPuck(state, player, { x: 40, y: goal.lineY + 200 }, target);

    // 2. Pause: nothing moves, the clock stops, and a shot pressed during the pause never fires.
    session.pause();
    const before = { time: state.time, elapsed: session.match.elapsed, puck: { ...state.puck.pos }, score: { ...session.match.score } };
    for (let i = 0; i < 120; i++) expect(session.step(input(true, target), DT)).toEqual([]);
    expect(state.time).toBe(before.time);
    expect(session.match.elapsed).toBe(before.elapsed);
    expect(state.puck.pos).toEqual(before.puck);
    expect(state.puck.carrierId).toBe(PLAYER_ID);
    expect(session.match.score).toEqual(before.score);

    // Resume and shoot.
    session.resume();
    const events: GameEvent[] = session.step(input(true, target), DT);
    for (let i = 0; i < 600 && !session.isOver; i++) events.push(...session.step(input(false, target), DT));

    // 3. Read the winner and final score.
    expect(events.some((e) => e.type === 'goal')).toBe(true);
    expect(session.isOver).toBe(true);
    expect(session.result()).toMatchObject({ winner: HOME_TEAM, playerWon: true, home: 1, away: 0, layout: 'versus', decidedBy: 'goalTarget' });
    expect(result).toEqual(session.result());
    expect(endCalls).toBe(1);
    // After the end, further steps do nothing.
    expect(session.step(input(true, target), DT)).toEqual([]);
  });
});

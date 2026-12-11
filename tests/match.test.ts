import { describe, expect, it } from 'vitest';
import type { PlayerCommand } from '../src/core/commands';
import type { ModeEvent, SimEvent } from '../src/core/events';
import { step } from '../src/core/simulation';
import { AWAY_TEAM, HOME_TEAM, PLAYER_ID, RIVAL_ID, setLayout, startPositions, versusStartPositions, type GameState } from '../src/core/state';
import { FreePractice } from '../src/modes/freePractice';
import { Match } from '../src/modes/match';
import { Commentary } from '../src/ui/referee';
import { formatClock } from '../src/ui/hud';
import { DT, freshState, runMode } from './helpers';
import { holdPuck, park, playerOf, rivalOf } from './versusHelpers';

/** Step the match with the AI muted (rival idle) unless `rivalActive`. Player input is constant. */
function runMatch(state: GameState, m: Match, seconds: number, player: Partial<PlayerCommand> = {}, rivalActive = false) {
  const sim: SimEvent[] = [];
  const mode: ModeEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const pc: PlayerCommand = { move: player.move ?? { x: 0, y: 0 }, aim: player.aim ?? { x: 0, y: -600 }, shoot: i === 0 ? (player.shoot ?? false) : false };
    const rc: PlayerCommand = rivalActive ? m.ai.command(state, DT) : { move: { x: 0, y: 0 }, aim: rivalOf(state).aim, shoot: false };
    const ev = step(state, { [PLAYER_ID]: m.filterCommand(pc), [RIVAL_ID]: m.filterCommand(rc) }, DT);
    sim.push(...ev);
    mode.push(...m.afterStep(state, ev, DT));
  }
  return { sim, mode };
}

/** Start a match, wait out the ready pause, then score one goal for `team` by shooting into an open net. */
function scoreFor(state: GameState, m: Match, team: string) {
  const top = team === HOME_TEAM;
  const goal = state.goals[top ? 0 : 1];
  const gk = state.goalies[top ? 0 : 1];
  gk.pos = { x: -45, y: goal.lineY + goal.facing * 9 };
  state.tuning.goalie.speed = 0;
  state.tuning.goalie.acceleration = 0;
  const shooter = top ? playerOf(state) : rivalOf(state);
  park(top ? rivalOf(state) : playerOf(state), { x: 250, y: 0 });
  const target = { x: 25, y: goal.lineY - goal.facing * 10 };
  holdPuck(state, shooter, { x: 40, y: goal.lineY + goal.facing * 200 }, target);
  const sim: SimEvent[] = [];
  const mode: ModeEvent[] = [];
  for (let i = 0; i < Math.round(1 / DT); i++) {
    const shot: PlayerCommand = { move: { x: 0, y: 0 }, aim: target, shoot: i === 0 };
    const idle: PlayerCommand = { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, shoot: false };
    const cmds = top ? { [PLAYER_ID]: shot, [RIVAL_ID]: idle } : { [PLAYER_ID]: idle, [RIVAL_ID]: shot };
    const ev = step(state, cmds, DT);
    sim.push(...ev);
    mode.push(...m.afterStep(state, ev, DT));
  }
  return { sim, mode };
}

function liveMatch(): { s: GameState; m: Match } {
  const s = freshState();
  const m = new Match();
  m.start(s);
  runMatch(s, m, s.tuning.match.readyPause + DT * 2);
  return { s, m };
}

describe('1v1 match (Checkpoint 2D)', () => {
  it('starts with a frozen faceoff: puck on center ice, skaters equidistant', () => {
    const s = freshState();
    const m = new Match();
    m.start(s);
    expect(s.layout).toBe('versus');
    const start = versusStartPositions(s.rink);
    expect(playerOf(s).pos).toEqual(start.player);
    expect(rivalOf(s).pos).toEqual(start.rival);
    expect(s.puck.pos).toEqual({ x: 0, y: 0 });
    expect(m.phase).toBe('ready');
    expect(m.filterCommand({ move: { x: 1, y: 0 }, aim: { x: 0, y: 0 }, shoot: true, steal: true })).toMatchObject({ move: { x: 0, y: 0 }, shoot: false, steal: false });
    const r = runMatch(s, m, s.tuning.match.readyPause + DT * 2);
    expect(r.mode.some((e) => e.type === 'matchLive')).toBe(true);
    expect(m.phase).toBe('live');
  });

  it('a player goal counts for Beach House and the Rivals restart with the puck in their zone', () => {
    const { s, m } = liveMatch();
    const r = scoreFor(s, m, HOME_TEAM);
    expect(r.mode.find((e) => e.type === 'matchGoal')).toMatchObject({ team: HOME_TEAM, home: 1, away: 0 });
    expect(m.score).toEqual({ home: 1, away: 0 });
    const after = runMatch(s, m, s.tuning.match.goalPause + DT * 2);
    expect(after.mode.some((e) => e.type === 'positionsReset')).toBe(true);
    expect(s.puck.carrierId).toBe(RIVAL_ID);
    expect(rivalOf(s).pos.y).toBeLessThan(-200); // in its own (top) zone
    expect(playerOf(s).pos.y).toBeGreaterThan(0); // scorer waits on its own side
    expect(m.phase).toBe('ready');
  });

  it('a rival goal counts for the Rivals and the player restarts with the puck', () => {
    const { s, m } = liveMatch();
    const r = scoreFor(s, m, AWAY_TEAM);
    expect(r.mode.find((e) => e.type === 'matchGoal')).toMatchObject({ team: AWAY_TEAM, home: 0, away: 1 });
    runMatch(s, m, s.tuning.match.goalPause + DT * 2);
    expect(s.puck.carrierId).toBe(PLAYER_ID);
    expect(playerOf(s).pos.y).toBeGreaterThan(200);
  });

  it('ends when a team reaches the goal target, then freezes until restart', () => {
    const { s, m } = liveMatch();
    s.tuning.match.goalTarget = 2;
    scoreFor(s, m, HOME_TEAM);
    runMatch(s, m, s.tuning.match.goalPause + s.tuning.match.readyPause + DT * 4);
    const second = scoreFor(s, m, HOME_TEAM);
    expect(second.mode.find((e) => e.type === 'matchGoal')).toMatchObject({ matchPoint: false });
    const end = runMatch(s, m, s.tuning.match.goalPause + DT * 2);
    expect(end.mode.find((e) => e.type === 'matchEnd')).toMatchObject({ winner: HOME_TEAM, home: 2, away: 0 });
    expect(m.phase).toBe('over');
    expect(m.filterCommand({ move: { x: 1, y: 0 }, aim: { x: 0, y: 0 }, shoot: true }).shoot).toBe(false);
    m.reset(s);
    expect(m.score).toEqual({ home: 0, away: 0 });
    expect(m.phase).toBe('ready');
  });

  it('flags match point when a team is one goal from winning', () => {
    const { s, m } = liveMatch();
    s.tuning.match.goalTarget = 2;
    const r = scoreFor(s, m, AWAY_TEAM);
    expect(r.mode.find((e) => e.type === 'matchGoal')).toMatchObject({ matchPoint: true });
  });

  it('with a time limit: the leader wins when time runs out', () => {
    const { s, m } = liveMatch();
    s.tuning.match.timeLimit = 15;
    scoreFor(s, m, HOME_TEAM);
    const r = runMatch(s, m, 20);
    expect(r.mode.find((e) => e.type === 'matchEnd')).toMatchObject({ winner: HOME_TEAM });
  });

  it('with a time limit: a tie goes to sudden death, and the next goal wins', () => {
    const { s, m } = liveMatch();
    s.tuning.match.timeLimit = 15;
    const r = runMatch(s, m, 16);
    expect(r.mode.some((e) => e.type === 'suddenDeath')).toBe(true);
    expect(m.suddenDeath).toBe(true);
    expect(m.hud(s).timeLeft).toBeNull();
    scoreFor(s, m, AWAY_TEAM);
    const end = runMatch(s, m, s.tuning.match.goalPause + DT * 2);
    expect(end.mode.find((e) => e.type === 'matchEnd')).toMatchObject({ winner: AWAY_TEAM, home: 0, away: 1 });
  });

  it('a covered puck is cleared to the corner away from the nearest attacker', () => {
    const { s, m } = liveMatch();
    const gk = s.goalies[0];
    park(rivalOf(s), { x: 250, y: 300 });
    park(playerOf(s), { x: 60, y: gk.pos.y + 70 }); // attacker on the right of the goalie
    s.puck.pos = { x: gk.pos.x, y: gk.pos.y + s.tuning.goalie.radius + s.puck.radius + 2 };
    s.puck.lastCarrierTeam = HOME_TEAM;
    const r = runMatch(s, m, s.tuning.goalie.coverTime + s.tuning.match.coverClearDelay + 0.2);
    expect(r.mode.some((e) => e.type === 'goalieClear')).toBe(true);
    const clear = r.mode.find((e) => e.type === 'goalieClear') as { pos: { x: number } };
    expect(clear.pos.x).toBeLessThan(gk.pos.x); // swept left, away from the attacker
  });

  it('a live match with the real AI produces a sensible scoreboard', () => {
    const s = freshState();
    const m = new Match(5);
    m.start(s);
    runMatch(s, m, 30, {}, true);
    const hud = m.hud(s);
    expect(hud.title).toBe('1v1');
    expect(hud.headline).toMatch(/^\d+ - \d+$/);
    expect(hud.score).toBeDefined();
  });

  it('Free Practice still works after leaving a match (back to one goal)', () => {
    const s = freshState();
    new Match().start(s);
    expect(s.goals.length).toBe(2);
    // main.ts switches to the mode's declared layout before starting it.
    const practice = new FreePractice();
    setLayout(s, practice.layout ?? 'single');
    practice.start(s);
    expect(s.goals.length).toBe(1);
    expect(s.goalies.length).toBe(1);
    expect(s.skaters.map((k) => k.id)).toEqual([PLAYER_ID]);
    expect(s.skaters[0].pos).toEqual(startPositions(s.rink).skater);
    const r = runMode(s, practice, 2, { move: { x: 0, y: -1 } });
    expect(r.sim.some((e) => e.type === 'pickup')).toBe(true);
  });
});

describe('Ghost Mouse 1v1 commentary', () => {
  const goalEvent = (team: string, extra: Partial<{ matchPoint: boolean; comeback: boolean }> = {}): ModeEvent => ({
    type: 'matchGoal', team, home: 1, away: 0, matchPoint: false, tied: false, comeback: false, ...extra,
  });

  it('reacts to goals for and against, match point, and comebacks', () => {
    expect(new Commentary().handle([goalEvent(HOME_TEAM)])?.category).toBe('goal');
    expect(new Commentary().handle([goalEvent(AWAY_TEAM)])?.category).toBe('conceded');
    expect(new Commentary().handle([goalEvent(HOME_TEAM, { matchPoint: true })])?.category).toBe('matchPoint');
    expect(new Commentary().handle([goalEvent(HOME_TEAM, { comeback: true })])?.category).toBe('comeback');
  });

  it('reacts to steals from both sides, checks, blocks, and the match result', () => {
    const pos = { x: 0, y: 0 };
    expect(new Commentary().handle([{ type: 'steal', skaterId: PLAYER_ID, victimId: RIVAL_ID, pos }])?.category).toBe('steal');
    expect(new Commentary().handle([{ type: 'steal', skaterId: RIVAL_ID, victimId: PLAYER_ID, pos }])?.category).toBe('stolenFrom');
    expect(new Commentary().handle([{ type: 'check', skaterId: RIVAL_ID, victimId: PLAYER_ID, pos, speed: 300 }])?.category).toBe('checked');
    expect(new Commentary().handle([{ type: 'shotBlock', skaterId: RIVAL_ID, pos, speed: 900 }])?.category).toBe('shotBlock');
    expect(new Commentary().handle([{ type: 'matchEnd', winner: HOME_TEAM, home: 5, away: 3 }])?.category).toBe('matchWon');
    expect(new Commentary().handle([{ type: 'matchEnd', winner: AWAY_TEAM, home: 2, away: 5 }])?.category).toBe('matchLost');
  });

  it('announces the 1v1 mode after the greeting', () => {
    const c = new Commentary();
    c.handle([{ type: 'modeStart', mode: 'practice' }]);
    c.tick(10);
    expect(c.handle([{ type: 'modeStart', mode: 'match' }])?.category).toBe('matchStart');
  });
});

describe('scoreboard clock format', () => {
  it('shows tenths under a minute and m:ss above', () => {
    expect(formatClock(9.94)).toBe('9.9s');
    expect(formatClock(75)).toBe('1:15');
    expect(formatClock(-3)).toBe('0.0s');
  });
});

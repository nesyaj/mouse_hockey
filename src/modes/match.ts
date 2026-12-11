import { SkaterAI } from '../ai/skater';
import type { Controller, PlayerCommand } from '../core/commands';
import type { ModeEvent, SimEvent } from '../core/events';
import { goalieClearPuck } from '../core/simulation';
import { AWAY_TEAM, HOME_TEAM, resetPositions, restartWithPossession, RIVAL_ID, setLayout, type GameState } from '../core/state';
import { distance } from '../core/vec2';
import { TEAM_NAMES } from '../content/teams';
import { pct, type GameMode, type HudModel } from './mode';

export type MatchPhase = 'ready' | 'live' | 'goal' | 'over';

interface TeamStats {
  shots: number;
  steals: number;
  checks: number;
  blocks: number;
  possession: number;
}

const emptyTeam = (): TeamStats => ({ shots: 0, steals: 0, checks: 0, blocks: 0, possession: 0 });

/**
 * 1v1 match: the player (Beach House Mice, attacking up) against one AI skater
 * (Rugged Rival Mice, attacking down), with a goalie in each net.
 *
 * Approved rules:
 *  - First to `match.goalTarget` goals wins (default 5).
 *  - Optional clock (`match.timeLimit`, 0 = off). Tied when it runs out: sudden death, next goal wins.
 *  - Opening faceoff: puck on the center dot, both skaters the same distance away.
 *  - After a goal: the team that was scored on restarts with the puck in its own zone.
 *  - A goalie who covers the puck holds it briefly, then clears it to the corner away from the
 *    nearest attacker. No faceoff system.
 *
 * Like every mode, this is a thin rules layer. It never touches physics; the AI drives its skater
 * through the same command interface as the player.
 */
export class Match implements GameMode {
  readonly id = 'match' as const;
  readonly layout = 'versus' as const;
  readonly ai: SkaterAI;
  score = { home: 0, away: 0 };
  stats: Record<string, TeamStats> = { [HOME_TEAM]: emptyTeam(), [AWAY_TEAM]: emptyTeam() };
  phase: MatchPhase = 'ready';
  winner: string | null = null;
  suddenDeath = false;
  /** Seconds of live play so far (the clock only runs while the puck is live). */
  elapsed = 0;
  lastScorer: string | null = null;
  private phaseTime = 0;
  private clearTimer: number | null = null;
  private pendingEnd = false;
  private worstDeficit: Record<string, number> = { [HOME_TEAM]: 0, [AWAY_TEAM]: 0 };

  constructor(aiSeed = 7) {
    this.ai = new SkaterAI(RIVAL_ID, aiSeed);
  }

  controllers(): Controller[] {
    return [this.ai];
  }

  start(state: GameState): ModeEvent[] {
    setLayout(state, 'versus');
    resetPositions(state);
    this.score = { home: 0, away: 0 };
    this.stats = { [HOME_TEAM]: emptyTeam(), [AWAY_TEAM]: emptyTeam() };
    this.winner = null;
    this.suddenDeath = false;
    this.elapsed = 0;
    this.lastScorer = null;
    this.clearTimer = null;
    this.pendingEnd = false;
    this.worstDeficit = { [HOME_TEAM]: 0, [AWAY_TEAM]: 0 };
    this.ai.reset();
    this.ai.reseed();
    this.enterReady(state);
    return [{ type: 'modeStart', mode: 'match' }, { type: 'positionsReset', full: true }];
  }

  private enterReady(state: GameState): void {
    this.phase = 'ready';
    this.phaseTime = state.tuning.match.readyPause;
  }

  filterCommand(cmd: PlayerCommand): PlayerCommand {
    if (this.phase === 'live') return cmd;
    return { move: { x: 0, y: 0 }, aim: cmd.aim, shoot: false, steal: false };
  }

  afterStep(state: GameState, events: SimEvent[], dt: number): ModeEvent[] {
    const out: ModeEvent[] = [];
    const m = state.tuning.match;

    if (this.phase === 'ready') {
      this.phaseTime -= dt;
      if (this.phaseTime <= 0) {
        this.phase = 'live';
        out.push({ type: 'matchLive' });
      }
      return out;
    }

    if (this.phase === 'goal') {
      this.phaseTime -= dt;
      if (this.phaseTime > 0) return out;
      if (this.pendingEnd) {
        this.phase = 'over';
        out.push({ type: 'matchEnd', winner: this.winner ?? HOME_TEAM, home: this.score.home, away: this.score.away });
        return out;
      }
      const conceding = this.lastScorer === HOME_TEAM ? AWAY_TEAM : HOME_TEAM;
      restartWithPossession(state, conceding);
      this.ai.reset();
      this.clearTimer = null;
      this.enterReady(state);
      out.push({ type: 'positionsReset', full: true });
      return out;
    }

    if (this.phase === 'over') return out;

    // Live play.
    this.tally(state, events, dt);
    for (const e of events) {
      if (e.type === 'goal') {
        out.push(...this.onGoal(state, e.team ?? AWAY_TEAM));
        return out;
      }
      if (e.type === 'cover') this.clearTimer = m.coverClearDelay;
    }

    if (this.clearTimer !== null) {
      this.clearTimer -= dt;
      if (this.clearTimer <= 0) {
        this.clearTimer = null;
        if (state.puck.covered) {
          goalieClearPuck(state, this.nearestAttackerPos(state));
          out.push({ type: 'goalieClear', pos: { ...state.puck.pos } });
        }
      }
    }

    this.elapsed += dt;
    if (m.timeLimit > 0 && !this.suddenDeath && this.elapsed >= m.timeLimit) {
      if (this.score.home === this.score.away) {
        this.suddenDeath = true;
        out.push({ type: 'suddenDeath' });
      } else {
        this.winner = this.score.home > this.score.away ? HOME_TEAM : AWAY_TEAM;
        this.phase = 'over';
        out.push({ type: 'matchEnd', winner: this.winner, home: this.score.home, away: this.score.away });
      }
    }
    return out;
  }

  /** `defendingTeam` is the team whose net the puck went into. */
  private onGoal(state: GameState, defendingTeam: string): ModeEvent[] {
    const scorer = defendingTeam === HOME_TEAM ? AWAY_TEAM : HOME_TEAM;
    const before = { ...this.score };
    if (scorer === HOME_TEAM) this.score.home++;
    else this.score.away++;
    this.lastScorer = scorer;

    const mine = scorer === HOME_TEAM ? this.score.home : this.score.away;
    const deficitBefore = scorer === HOME_TEAM ? before.away - before.home : before.home - before.away;
    const target = state.tuning.match.goalTarget;
    const won = this.suddenDeath || mine >= target;
    // A comeback: this team was down by 2 or more at some point, and this goal ties it or takes the lead.
    const comeback = this.worstDeficit[scorer] >= 2 && (deficitBefore === 0 || deficitBefore === 1);
    this.worstDeficit[HOME_TEAM] = Math.max(this.worstDeficit[HOME_TEAM], this.score.away - this.score.home);
    this.worstDeficit[AWAY_TEAM] = Math.max(this.worstDeficit[AWAY_TEAM], this.score.home - this.score.away);

    this.phase = 'goal';
    this.phaseTime = state.tuning.match.goalPause;
    this.pendingEnd = won;
    if (won) this.winner = scorer;
    return [
      {
        type: 'matchGoal',
        team: scorer,
        home: this.score.home,
        away: this.score.away,
        matchPoint: !won && (this.score.home === target - 1 || this.score.away === target - 1),
        tied: this.score.home === this.score.away,
        comeback,
      },
    ];
  }

  private tally(state: GameState, events: SimEvent[], dt: number): void {
    const teamOf = (id: string) => state.skaters.find((s) => s.id === id)?.team ?? HOME_TEAM;
    for (const e of events) {
      if (e.type === 'release') this.stats[teamOf(e.skaterId)].shots++;
      else if (e.type === 'steal') this.stats[teamOf(e.skaterId)].steals++;
      else if (e.type === 'check') this.stats[teamOf(e.skaterId)].checks++;
      else if (e.type === 'shotBlock') this.stats[teamOf(e.skaterId)].blocks++;
    }
    const carrier = state.puck.carrierId;
    if (carrier) this.stats[teamOf(carrier)].possession += dt;
  }

  /** Where the closest skater to the covering goalie is, so the clear goes the other way. */
  private nearestAttackerPos(state: GameState) {
    const gk = state.goalies[state.puck.coveredBy] ?? state.goalies[0];
    let best = state.skaters[0]?.pos;
    let bestD = Infinity;
    for (const s of state.skaters) {
      if (s.team === gk.team) continue;
      const d = distance(s.pos, gk.pos);
      if (d < bestD) {
        bestD = d;
        best = s.pos;
      }
    }
    return best;
  }

  reset(state: GameState): ModeEvent[] {
    return this.start(state);
  }

  hud(state: GameState): HudModel {
    const m = state.tuning.match;
    const home = this.stats[HOME_TEAM];
    const away = this.stats[AWAY_TEAM];
    const totalPossession = home.possession + away.possession;
    let status: string;
    if (this.phase === 'over') status = `${TEAM_NAMES[this.winner ?? HOME_TEAM]} win! Press Restart.`;
    else if (this.phase === 'goal') status = `${TEAM_NAMES[this.lastScorer ?? HOME_TEAM]} score!`;
    else if (this.phase === 'ready') status = this.score.home + this.score.away === 0 ? 'Faceoff: get ready' : 'Get ready';
    else status = this.suddenDeath ? 'Sudden death: next goal wins' : `First to ${m.goalTarget}`;
    return {
      title: '1v1',
      headline: `${this.score.home} - ${this.score.away}`,
      stats: [
        ['Shots', `${home.shots} - ${away.shots}`],
        ['Steals', `${home.steals} - ${away.steals}`],
        ['Possession', totalPossession > 0 ? `${pct(home.possession, totalPossession)} - ${pct(away.possession, totalPossession)}` : '-'],
        ['Blocks', `${home.blocks} - ${away.blocks}`],
      ],
      timeLeft: m.timeLimit > 0 && !this.suddenDeath ? Math.max(0, m.timeLimit - this.elapsed) : null,
      status,
      resetLabel: 'Restart',
      score: { ...this.score },
    };
  }
}

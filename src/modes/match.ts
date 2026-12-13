import { SkaterAI } from '../ai/skater';
import { TeamCoordinator } from '../ai/team';
import { OPPONENT_DIFFICULTY, type Difficulty, type Tuning } from '../config/tuning';
import type { Controller, PlayerCommand } from '../core/commands';
import type { ModeEvent, ModeId, SimEvent } from '../core/events';
import { goalieClearPuck } from '../core/simulation';
import { AWAY_TEAM, HOME_TEAM, resetPositions, restartWithPossession, RIVAL_ID, setLayout, teamIds, type GameState, type TeamLayout } from '../core/state';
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
  /** Round 3 passing stats. */
  passes: number;
  completions: number;
  interceptions: number;
}

const emptyTeam = (): TeamStats => ({ shots: 0, steals: 0, checks: 0, blocks: 0, possession: 0, passes: 0, completions: 0, interceptions: 0 });

export interface MatchOptions {
  /** 'versus' = 1v1 (default), 'team2' = 2v2, 'team3' = 3v3. */
  layout?: 'versus' | TeamLayout;
  /**
   * Round 5: per-match overrides (for story chapters). Each one applies to this match only and never
   * changes the saved tuning. Leave one out to use the tuning panel's value, exactly as before.
   */
  /** Goals to win (whole number, at least 1). */
  goalTarget?: number;
  /** Seconds of live play before the clock runs out (0 = no clock). Tied at time: sudden death. */
  timeLimit?: number;
  /** Rival skill for this match (rival skaters only; your AI teammates stay Normal). */
  rival?: Difficulty;
}

/** Round 5: how a finished match was decided. */
export type DecidedBy = 'goalTarget' | 'timeLimit' | 'suddenDeath';

/** Round 5: the outcome of a finished match, for story code to read. */
export interface MatchResult {
  /** Winning team id (HOME_TEAM = the player's Beach House Mice, AWAY_TEAM = the Rivals). */
  winner: string;
  /** True when the player's team won. */
  playerWon: boolean;
  /** Final score. `home` is the player's team. */
  home: number;
  away: number;
  layout: 'versus' | TeamLayout;
  decidedBy: DecidedBy;
  /** Seconds of live play when the match ended. */
  elapsed: number;
}

/**
 * Competitive match, shared by 1v1 and 2v2 (one rules engine, two layouts).
 *
 * 1v1: the player (Beach House Mice, attacking up) against one AI skater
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
 * 2v2 (Round 3): two skaters and a goalie per team. Every skater has an AI controller; the one the
 * human currently controls (`state.controlledId`) is skipped by the step runner. The friendly AI
 * teammate plays at the Normal preset; Rival difficulty sets both rival skaters (approved Decision 3).
 *
 * Like every mode, this is a thin rules layer. It never touches physics; the AI drives its skater
 * through the same command interface as the player.
 */
export class Match implements GameMode {
  readonly id: ModeId;
  readonly layout: 'versus' | TeamLayout;
  /** Every AI controller in this match, in roster order. */
  readonly ais: SkaterAI[];
  private readonly coordinators: TeamCoordinator[] = [];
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
  /** Round 5: how the match ended (set when it ends). */
  private decidedBy: DecidedBy | null = null;
  /** Round 5: per-match overrides (undefined = use the tuning value). */
  private readonly goalTargetOverride?: number;
  private readonly timeLimitOverride?: number;

  constructor(aiSeed = 7, opts: MatchOptions = {}) {
    this.layout = opts.layout ?? 'versus';
    if (opts.goalTarget !== undefined) this.goalTargetOverride = Math.max(1, Math.round(opts.goalTarget));
    if (opts.timeLimit !== undefined) this.timeLimitOverride = Math.max(0, opts.timeLimit);
    // Rival skill for this match only: the preset's values on top of the current AI tuning.
    const rivalSkill = opts.rival ? (t: Tuning) => ({ ...t.ai, ...OPPONENT_DIFFICULTY[opts.rival!] }) : undefined;
    this.id = this.layout === 'team2' ? 'team' : this.layout === 'team3' ? 'team3' : 'match';
    if (this.layout === 'versus') {
      this.ais = [new SkaterAI(RIVAL_ID, aiSeed, rivalSkill ? { skill: rivalSkill } : {})];
    } else {
      const home = new TeamCoordinator(HOME_TEAM);
      const away = new TeamCoordinator(AWAY_TEAM);
      this.coordinators.push(home, away);
      const teammateSkill = (t: GameState['tuning']) => ({ ...t.ai, ...OPPONENT_DIFFICULTY.normal });
      const ids = teamIds(this.layout);
      this.ais = [
        ...ids.home.map((id, i) => new SkaterAI(id, aiSeed + 101 + i, { team: home, skill: teammateSkill })),
        ...ids.away.map((id, i) => new SkaterAI(id, aiSeed + i * 37, rivalSkill ? { team: away, skill: rivalSkill } : { team: away })),
      ];
    }
  }

  /** Goals to win in this match (override, else the tuning value). */
  goalTargetFor(state: Readonly<GameState>): number {
    return this.goalTargetOverride ?? state.tuning.match.goalTarget;
  }

  /** Clock length in this match, in seconds (override, else the tuning value; 0 = no clock). */
  timeLimitFor(state: Readonly<GameState>): number {
    return this.timeLimitOverride ?? state.tuning.match.timeLimit;
  }

  /** Round 5: the outcome once the match is over, otherwise null. */
  result(): MatchResult | null {
    if (this.phase !== 'over' || this.winner === null) return null;
    return {
      winner: this.winner,
      playerWon: this.winner === HOME_TEAM,
      home: this.score.home,
      away: this.score.away,
      layout: this.layout,
      decidedBy: this.decidedBy ?? 'goalTarget',
      elapsed: this.elapsed,
    };
  }

  /** The (first) rival AI. In 1v1 this is the only AI. */
  get ai(): SkaterAI {
    return this.ais.find((a) => a.skaterId === RIVAL_ID || a.skaterId.startsWith('away')) ?? this.ais[0];
  }

  controllers(): Controller[] {
    return this.ais;
  }

  /** Round 4 debug markers: each skater's role and behavior, and the spot its AI is heading for. */
  debugMarks(): { id: string; label: string; target: { x: number; y: number } | null }[] {
    return this.ais.map((a) => ({
      id: a.skaterId,
      label: a.humanControlled ? `YOU (${a.role ?? '-'})` : `${a.role ?? '-'} / ${a.behavior}`,
      target: a.humanControlled ? null : a.lastTarget,
    }));
  }

  /** Debug overlay lines for every AI skater. */
  debugLines(state: GameState): string[] {
    void state;
    // 3v3: one line per skater keeps the panel readable (roles and targets are drawn on the ice).
    return this.layout === 'team3' ? this.ais.map((a) => a.debugLines()[0]) : this.ais.flatMap((a) => a.debugLines());
  }

  start(state: GameState): ModeEvent[] {
    setLayout(state, this.layout);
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
    this.decidedBy = null;
    for (const a of this.ais) {
      a.reset();
      a.reseed();
    }
    for (const c of this.coordinators) c.reset();
    this.enterReady(state);
    return [{ type: 'modeStart', mode: this.id }, { type: 'positionsReset', full: true }];
  }

  private enterReady(state: GameState): void {
    this.phase = 'ready';
    this.phaseTime = state.tuning.match.readyPause;
  }

  filterCommand(cmd: PlayerCommand, skaterId?: string): PlayerCommand {
    void skaterId; // the same rule applies to every skater, human or AI
    if (this.phase === 'live') return cmd;
    return { move: { x: 0, y: 0 }, aim: cmd.aim, shoot: false, steal: false, pass: false };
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
      for (const a of this.ais) a.reset();
      for (const c of this.coordinators) c.reset();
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
    const timeLimit = this.timeLimitFor(state);
    if (timeLimit > 0 && !this.suddenDeath && this.elapsed >= timeLimit) {
      if (this.score.home === this.score.away) {
        this.suddenDeath = true;
        out.push({ type: 'suddenDeath' });
      } else {
        this.winner = this.score.home > this.score.away ? HOME_TEAM : AWAY_TEAM;
        this.decidedBy = 'timeLimit';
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
    const target = this.goalTargetFor(state);
    const won = this.suddenDeath || mine >= target;
    // A comeback: this team was down by 2 or more at some point, and this goal ties it or takes the lead.
    const comeback = this.worstDeficit[scorer] >= 2 && (deficitBefore === 0 || deficitBefore === 1);
    this.worstDeficit[HOME_TEAM] = Math.max(this.worstDeficit[HOME_TEAM], this.score.away - this.score.home);
    this.worstDeficit[AWAY_TEAM] = Math.max(this.worstDeficit[AWAY_TEAM], this.score.home - this.score.away);

    this.phase = 'goal';
    this.phaseTime = state.tuning.match.goalPause;
    this.pendingEnd = won;
    if (won) {
      this.winner = scorer;
      this.decidedBy = this.suddenDeath ? 'suddenDeath' : 'goalTarget';
    }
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
      if (e.type === 'release') {
        if (e.kind === 'pass') this.stats[teamOf(e.skaterId)].passes++;
        else this.stats[teamOf(e.skaterId)].shots++;
      } else if (e.type === 'passComplete') this.stats[teamOf(e.skaterId)].completions++;
      else if (e.type === 'interception') this.stats[teamOf(e.skaterId)].interceptions++;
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
    const home = this.stats[HOME_TEAM];
    const away = this.stats[AWAY_TEAM];
    const totalPossession = home.possession + away.possession;
    let status: string;
    if (this.phase === 'over') status = `${TEAM_NAMES[this.winner ?? HOME_TEAM]} win! Press Restart.`;
    else if (this.phase === 'goal') status = `${TEAM_NAMES[this.lastScorer ?? HOME_TEAM]} score!`;
    else if (this.phase === 'ready') status = this.score.home + this.score.away === 0 ? 'Faceoff: get ready' : 'Get ready';
    else status = this.suddenDeath ? 'Sudden death: next goal wins' : `First to ${this.goalTargetFor(state)}`;
    const possession: [string, string] = ['Possession', totalPossession > 0 ? `${pct(home.possession, totalPossession)} - ${pct(away.possession, totalPossession)}` : '-'];
    const stats: [string, string][] =
      this.layout !== 'versus'
        ? [
            ['Shots', `${home.shots} - ${away.shots}`],
            ['Passes', `${home.completions}/${home.passes} - ${away.completions}/${away.passes}`],
            ['Takeaways', `${home.steals + home.interceptions} - ${away.steals + away.interceptions}`],
            possession,
          ]
        : [
            ['Shots', `${home.shots} - ${away.shots}`],
            ['Steals', `${home.steals} - ${away.steals}`],
            possession,
            ['Blocks', `${home.blocks} - ${away.blocks}`],
          ];
    return {
      title: this.layout === 'team3' ? '3v3' : this.layout === 'team2' ? '2v2' : '1v1',
      headline: `${this.score.home} - ${this.score.away}`,
      stats,
      timeLeft: this.timeLimitFor(state) > 0 && !this.suddenDeath ? Math.max(0, this.timeLimitFor(state) - this.elapsed) : null,
      status,
      resetLabel: 'Restart',
      score: { ...this.score },
    };
  }
}

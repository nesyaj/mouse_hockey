/**
 * Ghost Mouse referee: placeholder commentary.
 *
 * EDIT FREELY. This file is content, not code. Jaysen and Sam are expected to rewrite
 * his voice. Rules of thumb from the creative direction:
 *  - Mischievous and sarcastic, but he genuinely cares about hockey.
 *  - He never interferes with play. He only comments.
 *  - Keep lines short enough to read during play (under about 70 characters).
 *
 * Each category is a list. One line is picked at random, avoiding the last one used.
 * `mood` sets his face: neutral, smug, shocked, delighted, or bored.
 */
import type { GhostMood } from '../rendering/mouseSprite';

export type LineCategory =
  | 'welcome'
  | 'practiceStart'
  | 'shootoutStart'
  | 'attemptStart'
  | 'goal'
  | 'bigGoal'
  | 'streak'
  | 'save'
  | 'cover'
  | 'post'
  | 'miss'
  | 'timeout'
  | 'pokeCheck'
  | 'boardRattle'
  | 'idle';

export const GHOST_MOUSE_LINES: Record<LineCategory, { mood: GhostMood; lines: string[] }> = {
  welcome: {
    mood: 'smug',
    lines: [
      "Welcome to the kitchen. I've officiated here since before the toaster.",
      'Skates laced? Good. The ice waits for no mouse.',
    ],
  },
  practiceStart: {
    mood: 'neutral',
    lines: [
      "Practice. No clock, no pressure. I'll still be judging you.",
      'Take your time. I have all of eternity. Literally.',
      'Warm up those whiskers. The Rivals certainly are.',
    ],
  },
  shootoutStart: {
    mood: 'smug',
    lines: [
      'Shootout rules: one mouse, one puck, one very grumpy goalie.',
      'The championship of the counter begins now. No pressure.',
      'I have seen legends crumble right here. By the sugar cubes.',
    ],
  },
  attemptStart: {
    mood: 'neutral',
    lines: [
      'Next shooter. Breathe. Squeak if you must.',
      'Puck is down. Make the ancestors proud.',
      'Eyes up, tail steady.',
      'The goalie has been eating his crumbs. Careful.',
    ],
  },
  goal: {
    mood: 'delighted',
    lines: [
      'GOAL! The crumbs are trembling!',
      'Top shelf! Where they keep the good cheese!',
      "He scores! I'd applaud if my paws were solid!",
      'Into the net! That one goes in the pantry history books.',
      'Goal! Somebody tell the mice behind the fridge!',
    ],
  },
  bigGoal: {
    mood: 'shocked',
    lines: [
      'What a rocket! I felt that in the afterlife!',
      'That shot nearly knocked me back into the living world!',
    ],
  },
  streak: {
    mood: 'delighted',
    lines: [
      'Another one! Someone check that goalie for holes.',
      "A streak! I haven't seen this since the Great Crumb Cup.",
    ],
  },
  save: {
    mood: 'shocked',
    lines: [
      'Saved! Those sponge pads are not just for dishes.',
      'Stopped cold. Like the freezer drawer.',
      'The Rival stands tall. Well, tall for a mouse.',
    ],
  },
  cover: {
    mood: 'bored',
    lines: [
      'He smothers it. Whistle. Next.',
      'Covered. I saw it. I see everything.',
      "That puck isn't going anywhere. Neither am I.",
    ],
  },
  post: {
    mood: 'shocked',
    lines: [
      'DING! The post says hello.',
      'Iron! Well, toothpick. Same sound.',
      "Off the post! So close I'm haunted by it.",
    ],
  },
  miss: {
    mood: 'smug',
    lines: [
      'Wide. The cheese wedge thanks you for the visit.',
      'That one is headed for the sink.',
      "I've seen better aim from the cat. And she's asleep.",
    ],
  },
  timeout: {
    mood: 'bored',
    lines: [
      'Time! Admiring the ice is not a shooting strategy.',
      'The clock ran out. It does that.',
    ],
  },
  pokeCheck: {
    mood: 'smug',
    lines: [
      'Poke check! He took your lunch.',
      'Stripped! You walked right into his kitchen.',
    ],
  },
  boardRattle: {
    mood: 'neutral',
    lines: ['Rattle those popsicle sticks!', "Easy on the boards. They're glued."],
  },
  idle: {
    mood: 'bored',
    lines: ['The ice is getting bored.', 'I could do this all night. I do, actually.'],
  },
};

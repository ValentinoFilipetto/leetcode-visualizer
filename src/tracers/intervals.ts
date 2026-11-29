import type { Recorder } from '../trace/recorder';
import type { CellState, IntervalsViz, Tracer, Visual } from '../types';
import { intervalsViz } from './helpers';

type Iv = [number, number];

const fmt = (iv: Iv) => `[${iv[0]}, ${iv[1]}]`;

/** One interval per row keeps overlaps readable. */
function rows(list: Iv[], state: (i: number) => CellState | undefined, title: string, extra?: IntervalsViz['intervals']): Visual {
  const max = Math.max(...list.flat(), ...(extra ?? []).map((e) => e.end), 1);
  return intervalsViz(
    title,
    [
      ...list.map((iv, i) => ({ start: iv[0], end: iv[1], label: fmt(iv), state: state(i), row: i })),
      ...(extra ?? []).map((e, k) => ({ ...e, row: list.length + k })),
    ],
    { min: 0, max },
  );
}

/* ── Meeting Rooms ────────────────────────────────────────────────────────── */

function canAttendMeetings(r: Recorder, input: Iv[]) {
  const intervals = input.slice().sort((a, b) => a[0] - b[0]);

  r.step({
    at: 'intervals.sort((a, b) -> Integer.compare(a.start, b.start));',
    explain: `Sort by start time — ${input.map(fmt).join(', ')} → ${intervals.map(fmt).join(', ')}. After that, only neighbouring pairs can clash.`,
    visuals: [rows(intervals, () => undefined, 'intervals (sorted by start)')],
  });

  for (let i = 0; i < intervals.length - 1; i++) {
    const a = intervals[i];
    const b = intervals[i + 1];
    const clash = a[1] > b[0];
    r.step({
      at: 'if (intervals.get(i).end > intervals.get(i + 1).start) return false;',
      explain: clash
        ? `${fmt(a)} ends at ${a[1]}, after ${fmt(b)} starts at ${b[0]} — they overlap.`
        : `${fmt(a)} ends at ${a[1]}, no later than ${fmt(b)} starts at ${b[0]} — no clash.`,
      vars: { i, 'get(i).end': a[1], 'get(i + 1).start': b[0] },
      visuals: [
        rows(intervals, (k) => (k === i ? (clash ? 'error' : 'active') : k === i + 1 ? (clash ? 'error' : 'compare') : undefined), 'intervals (sorted by start)'),
      ],
      tone: clash ? 'error' : 'neutral',
    });
    if (clash) {
      r.step({
        at: 'if (intervals.get(i).end > intervals.get(i + 1).start) return false;',
        explain: 'One person cannot attend two overlapping meetings.',
        visuals: [rows(intervals, (k) => (k === i || k === i + 1 ? 'error' : 'muted'), 'intervals')],
        tone: 'error',
        result: 'return false',
      });
      return;
    }
  }

  r.step({
    at: 'return true;',
    explain: 'No neighbouring pair overlaps, so every meeting can be attended.',
    visuals: [rows(intervals, () => 'success', 'intervals')],
    tone: 'success',
    result: 'return true',
  });
}

/* ── Insert Interval ──────────────────────────────────────────────────────── */

function insertInterval(r: Recorder, intervals: Iv[], newIntervalInput: Iv) {
  const newInterval: Iv = [...newIntervalInput] as Iv;
  const res: Iv[] = [];

  const view = (i: number, state: CellState): Visual[] => [
    rows(
      intervals,
      (k) => (k === i ? state : k < i ? 'muted' : undefined),
      'intervals (already sorted)',
      [{ start: newInterval[0], end: newInterval[1], label: `new ${fmt(newInterval)}`, state: 'compare' }],
    ),
    rows(res, () => 'success', 'res'),
  ];

  r.step({
    at: 'List<int[]> res = new ArrayList<>();',
    explain: `Walk the sorted intervals once. Each one either ends before ${fmt(newIntervalInput)}, starts after it, or overlaps and gets absorbed into it.`,
    visuals: view(-1, 'idle'),
  });

  for (let i = 0; i < intervals.length; i++) {
    const interval = intervals[i];
    if (newInterval[0] > interval[1]) {
      res.push(interval);
      r.step({
        at: ['if (newInterval[0] > intervals[i][1]) {', 'res.add(intervals[i]);'],
        explain: `${fmt(interval)} ends at ${interval[1]}, before the new interval starts at ${newInterval[0]} — no overlap possible, keep it as is.`,
        vars: { i, interval: fmt(interval), newInterval: fmt(newInterval) },
        visuals: view(i, 'visited'),
      });
    } else if (newInterval[1] < interval[0]) {
      res.push([...newInterval] as Iv);
      for (let j = i; j < intervals.length; j++) res.push(intervals[j]);
      r.step({
        at: ['} else if (newInterval[1] < intervals[i][0]) {', 'res.add(newInterval);@1', 'for (int j = i; j < intervals.length; j++) res.add(intervals[j]);'],
        explain: `${fmt(interval)} starts at ${interval[0]}, after the new interval ends at ${newInterval[1]}. The merge window is closed: place the new interval, then copy this one and everything after it unchanged — the input is sorted, so none of them can overlap.`,
        vars: { i, inserted: fmt(newInterval) },
        visuals: [rows(intervals, (k) => (k >= i ? 'active' : 'muted'), 'intervals'), rows(res, () => 'success', 'res')],
        tone: 'success',
      });
      r.step({
        at: 'return res.toArray(new int[0][]);@1',
        explain: 'Return early — there is nothing left to compare.',
        visuals: [rows(res, () => 'success', 'res')],
        tone: 'success',
        result: `return [${res.map(fmt).join(', ')}]`,
      });
      return;
    } else {
      const merged: Iv = [Math.min(newInterval[0], interval[0]), Math.max(newInterval[1], interval[1])];
      r.step({
        at: ['newInterval[0] = Math.min(newInterval[0], intervals[i][0]);', 'newInterval[1] = Math.max(newInterval[1], intervals[i][1]);'],
        explain: `${fmt(interval)} overlaps the new interval ${fmt(newInterval)} — widen it to ${fmt(merged)} and keep going.`,
        vars: { i, interval: fmt(interval), newInterval: fmt(merged) },
        visuals: view(i, 'compare'),
        tone: 'warn',
      });
      newInterval[0] = merged[0];
      newInterval[1] = merged[1];
    }
  }

  res.push([...newInterval] as Iv);
  r.step({
    at: ['res.add(newInterval);@2', 'return res.toArray(new int[0][]);@2'],
    explain: 'The loop ended without finding an interval that starts after the new one, so the (possibly widened) new interval goes last.',
    visuals: [rows(res, () => 'success', 'res')],
    tone: 'success',
    result: `return [${res.map(fmt).join(', ')}]`,
  });
}

/* ── Merge Intervals ──────────────────────────────────────────────────────── */

function mergeIntervals(r: Recorder, input: Iv[]) {
  const intervals = input.map((iv) => [...iv] as Iv).sort((a, b) => a[0] - b[0]);
  const res: Iv[] = [[...intervals[0]] as Iv];
  const last = () => res[res.length - 1];
  const snap = () => res.map((iv) => [...iv] as Iv);

  const view = (i: number, state: CellState): Visual[] => [
    rows(intervals, (k) => (k === i + 1 ? state : k <= i ? 'done' : undefined), 'intervals (sorted by start)'),
    rows(snap(), (k) => (k === res.length - 1 ? 'active' : 'success'), 'res  (last one is still growing)'),
  ];

  r.step({
    at: ['Arrays.sort(intervals, (a, b) -> Integer.compare(a[0], b[0]));', 'res.add(intervals[0]);'],
    explain: `Sorting by start (${intervals.map(fmt).join(', ')}) means a new interval can only ever overlap the last one in res.`,
    vars: { 'res.getLast()': fmt(last()) },
    visuals: view(-1, 'idle'),
  });

  for (let i = 0; i < intervals.length - 1; i++) {
    const next = intervals[i + 1];
    const prev = [...last()] as Iv;
    if (prev[1] < next[0]) {
      res.push([...next] as Iv);
      r.step({
        at: ['if (res.getLast()[1] < intervals[i + 1][0]) {', 'res.add(intervals[i + 1]);'],
        explain: `${fmt(prev)} ends at ${prev[1]}, before ${fmt(next)} starts at ${next[0]} — nothing later can reach back to it, so ${fmt(next)} starts a new group.`,
        vars: { i, 'intervals[i+1]': fmt(next), 'res.getLast()': fmt(last()) },
        visuals: view(i, 'compare'),
        tone: 'success',
      });
    } else {
      last()[1] = Math.max(prev[1], next[1]);
      r.step({
        at: 'res.getLast()[1] = Math.max(res.getLast()[1], intervals[i + 1][1]);',
        explain:
          next[1] > prev[1]
            ? `${fmt(next)} starts at ${next[0]}, inside ${fmt(prev)} — absorb it by stretching the end to ${last()[1]}.`
            : `${fmt(next)} lies entirely inside ${fmt(prev)} — absorbing it changes nothing (max keeps ${prev[1]}).`,
        vars: { i, 'intervals[i+1]': fmt(next), 'res.getLast()': fmt(last()) },
        visuals: view(i, 'window'),
        tone: 'warn',
      });
    }
  }

  r.step({
    at: 'return res.toArray(new int[0][]);',
    explain: 'Every group was closed off as soon as a gap appeared, so res already holds the merged intervals.',
    visuals: [rows(snap(), () => 'success', 'res')],
    tone: 'success',
    result: `return [${res.map(fmt).join(', ')}]`,
  });
}

/* ── Non-overlapping Intervals ────────────────────────────────────────────── */

function eraseOverlapIntervals(r: Recorder, input: Iv[]) {
  const intervals = input.map((iv) => [...iv] as Iv).sort((a, b) => a[0] - b[0]);
  let lastEnd = intervals[0][1];
  let res = 0;
  const removed = new Set<number>();
  let lastIdx = 0; // the kept interval that currently owns lastEnd

  const view = (i: number, state: CellState): Visual[] => [
    rows(
      intervals,
      (k) => (removed.has(k) ? 'error' : k === i + 1 ? state : k <= i ? 'done' : undefined),
      `intervals (sorted by start) · lastEnd = ${lastEnd}`,
    ),
  ];

  r.step({
    at: ['Arrays.sort(intervals, (a, b) -> Integer.compare(a[0], b[0]));', 'int lastEnd = intervals[0][1];', 'int numberOfRemovals = 0;'],
    explain:
      'Greedy rule: when two intervals overlap, remove the one that ends later — it blocks more of what follows, and keeping the earlier end can never be worse.',
    visuals: view(-1, 'idle'),
  });

  for (let i = 0; i < intervals.length - 1; i++) {
    const next = intervals[i + 1];
    if (next[0] < lastEnd) {
      res++;
      const keptEnd = Math.min(lastEnd, next[1]);
      if (next[1] < lastEnd) {
        removed.add(lastIdx);
        lastIdx = i + 1;
      } else {
        removed.add(i + 1);
      }
      r.step({
        at: ['if (lastEnd > intervals[i + 1][0]) {', 'numberOfRemovals++;', 'lastEnd = Math.min(lastEnd, intervals[i + 1][1]);'],
        explain: `lastEnd = ${lastEnd} is past the start of ${fmt(next)} (${next[0]}) — they overlap. Remove one of them (${res} so far) and keep the earlier end, ${keptEnd}.`,
        vars: { i, 'intervals[i+1]': fmt(next), lastEnd: keptEnd, numberOfRemovals: res },
        visuals: [
          rows(
            intervals,
            (k) => (removed.has(k) ? 'error' : k === i + 1 ? 'compare' : k <= i ? 'done' : undefined),
            `intervals · lastEnd = ${keptEnd}`,
          ),
        ],
        tone: 'warn',
      });
      lastEnd = keptEnd;
    } else {
      lastEnd = Math.max(lastEnd, next[1]);
      lastIdx = i + 1;
      r.step({
        at: ['} else {', 'lastEnd = Math.max(lastEnd, intervals[i + 1][1]);'],
        explain: `${fmt(next)} starts at ${next[0]}, at or after lastEnd — no overlap, so keep it and move lastEnd to ${lastEnd}.`,
        vars: { i, lastEnd, numberOfRemovals: res },
        visuals: view(i, 'success'),
      });
    }
  }

  r.step({
    at: 'return numberOfRemovals;',
    explain: `Removing ${res} interval(s) leaves a non-overlapping set.`,
    vars: { numberOfRemovals: res },
    visuals: view(intervals.length, 'idle'),
    tone: 'success',
    result: `return ${res}`,
  });
}

/* ── Registry ─────────────────────────────────────────────────────────────── */

export const intervalTracers: Record<string, Tracer> = {
  'easy/intervals/MeetingRooms': {
    examples: [
      { label: 'overlapping', input: 'intervals = [(0,30), (5,10), (15,20)]', run: (r) => canAttendMeetings(r, [[0, 30], [5, 10], [15, 20]]) },
      { label: 'no overlap', input: 'intervals = [(5,8), (9,15)]', run: (r) => canAttendMeetings(r, [[5, 8], [9, 15]]) },
    ],
  },
  'medium/intervals/InsertInterval': {
    examples: [
      { label: 'merging in the middle', input: 'intervals = [[1,3],[6,9]], newInterval = [2,5]', run: (r) => insertInterval(r, [[1, 3], [6, 9]], [2, 5]) },
      {
        label: 'swallowing several',
        input: 'intervals = [[1,2],[3,5],[6,7],[8,10],[12,16]], newInterval = [4,8]',
        run: (r) => insertInterval(r, [[1, 2], [3, 5], [6, 7], [8, 10], [12, 16]], [4, 8]),
      },
      { label: 'goes last', input: 'intervals = [[1,2],[3,5]], newInterval = [4,8]', run: (r) => insertInterval(r, [[1, 2], [3, 5]], [4, 8]) },
    ],
  },
  'medium/intervals/MergeIntervals': {
    examples: [
      { label: '[[1,3],[2,6],[8,10],[15,18]]', input: 'intervals = [[1,3],[2,6],[8,10],[15,18]]', run: (r) => mergeIntervals(r, [[1, 3], [2, 6], [8, 10], [15, 18]]) },
      { label: 'unsorted input', input: 'intervals = [[5,7],[1,4],[2,3]]', run: (r) => mergeIntervals(r, [[5, 7], [1, 4], [2, 3]]) },
    ],
  },
  'medium/intervals/NonOverlappingIntervals': {
    examples: [
      { label: '[[1,2],[2,3],[3,4],[1,3]]', input: 'intervals = [[1,2],[2,3],[3,4],[1,3]]', run: (r) => eraseOverlapIntervals(r, [[1, 2], [2, 3], [3, 4], [1, 3]]) },
      { label: '[[1,2],[1,3],[1,4]]', input: 'intervals = [[1,2],[1,3],[1,4]]', run: (r) => eraseOverlapIntervals(r, [[1, 2], [1, 3], [1, 4]]) },
    ],
  },
};

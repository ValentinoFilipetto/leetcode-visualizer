import type { Recorder } from '../trace/recorder';
import type { CellState, Tracer, Visual } from '../types';
import { arr, chars, frames, list, setOf } from './helpers';

/* ── Happy Number ─────────────────────────────────────────────────────────── */

function isHappy(r: Recorder, start: number) {
  const seen = new Set<number>();
  let n = start;

  const view = (state: CellState, digits?: number[]): Visual[] => [
    ...(digits ? [arr(digits, { title: `digits of ${n}`, labels: digits.map((d) => `${d}² = ${d * d}`), indexed: false })] : []),
    {
      ...setOf('seen', seen),
      entries: [...seen].map((key) => ({ key, state: key === n ? state : undefined })),
    },
  ];

  r.step({
    at: 'Set<Integer> seen = new HashSet<>();',
    explain:
      'Replace the number by the sum of the squares of its digits, over and over. Either it reaches 1, or it enters a cycle — and a set is what detects the cycle.',
    vars: { n },
    visuals: view('idle'),
  });

  while (!seen.has(n)) {
    seen.add(n);
    const digits = String(n).split('').map(Number);
    const next = digits.reduce((sum, d) => sum + d * d, 0);
    r.step({
      at: ['seen.add(n);', 'n = sumOfSquares(n);'],
      explain: `${n} → ${digits.map((d) => `${d}²`).join(' + ')} = ${next}.`,
      vars: { n, next },
      visuals: view('active', digits),
    });
    n = next;
    if (n === 1) {
      r.step({
        at: 'if (n == 1) return true;',
        explain: 'Reaching 1 means the number is happy.',
        vars: { n },
        visuals: view('success'),
        tone: 'success',
        result: 'return true',
      });
      return;
    }
  }

  r.step({
    at: 'return false;',
    explain: `${n} has already been seen, so the sequence is looping forever and can never reach 1.`,
    vars: { n },
    visuals: [
      {
        ...setOf('seen', seen),
        entries: [...seen].map((key) => ({ key, state: key === n ? 'error' : undefined })),
      },
    ],
    tone: 'error',
    result: 'return false',
  });
}

/* ── Longest Common Prefix ────────────────────────────────────────────────── */

function longestCommonPrefix(r: Recorder, strs: string[]) {
  let res = '';

  const view = (i: number, badRow: number, state: CellState): Visual[] =>
    strs.map((s, row) =>
      arr(chars(s), {
        title: row === 0 ? 'strs[0]  (the reference string)' : `strs[${row}]`,
        states: chars(s).map((_, k) => (k < i ? 'success' : k === i ? (row === badRow ? 'error' : state) : undefined)),
      }),
    );

  r.step({
    at: 'StringBuilder res = new StringBuilder();',
    explain: 'Vertical scanning: compare the character at the same position across every string, and stop at the first disagreement.',
    vars: { res: '""' },
    visuals: view(0, -1, 'active'),
  });

  for (let i = 0; i < strs[0].length; i++) {
    const c = strs[0][i];
    for (let j = 1; j < strs.length; j++) {
      const curr = strs[j];
      if (i >= curr.length || curr[i] !== c) {
        r.step({
          at: 'if (i >= curr.length() || curr.charAt(i) != c) return res.toString();',
          explain:
            i >= curr.length
              ? `"${curr}" is only ${curr.length} characters long, so the prefix cannot grow past ${i}.`
              : `"${curr}" has '${curr[i]}' at position ${i}, not '${c}' — the prefix stops here.`,
          vars: { i, c, j, curr: `"${curr}"`, res: `"${res}"` },
          visuals: view(i, j, 'compare'),
          tone: 'warn',
          result: `return "${res}"`,
        });
        return;
      }
    }

    res += c;
    r.step({
      at: ['char c = strs[0].charAt(i);', 'res.append(c);'],
      explain: `Every string has '${c}' at position ${i} — the prefix is now "${res}".`,
      vars: { i, c, res: `"${res}"` },
      visuals: view(i, -1, 'success'),
      tone: 'success',
    });
  }

  r.step({
    at: 'return res.toString();@2',
    explain: `strs[0] ran out without a mismatch, so it is itself the common prefix: "${res}".`,
    vars: { res: `"${res}"` },
    visuals: view(strs[0].length, -1, 'success'),
    tone: 'success',
    result: `return "${res}"`,
  });
}

/* ── Majority Element (Boyer-Moore) ───────────────────────────────────────── */

function majorityElement(r: Recorder, nums: number[]) {
  let count = 0;
  let cur = nums[0];

  const view = (i: number, state: CellState): Visual[] => [
    arr(nums, {
      title: 'nums',
      states: nums.map((_, k) => (k === i ? state : k < i ? (nums[k] === cur ? 'success' : 'muted') : undefined)),
      pointers: [{ name: 'num', index: i }],
      note: `currentMajorityElement = ${cur}, count = ${count}`,
    }),
  ];

  r.step({
    at: ['int count = 0;', 'int currentMajorityElement = nums[0];'],
    explain:
      'Boyer-Moore voting: hold one candidate and a counter. Equal values vote for it and different ones vote against it. A value that fills more than half the array cannot be outvoted by everything else combined.',
    vars: { currentMajorityElement: cur, count },
    visuals: [arr(nums, { title: 'nums', note: `currentMajorityElement = ${cur}, count = ${count}` })],
  });

  for (let i = 0; i < nums.length; i++) {
    const num = nums[i];
    if (num === cur) {
      count++;
      r.step({
        at: 'if (num == currentMajorityElement) count++;',
        explain: `${num} matches the candidate, so it is one more vote in favour: count rises to ${count}.`,
        vars: { num, currentMajorityElement: cur, count },
        visuals: view(i, 'success'),
      });
      continue;
    }
    count--;
    if (count === 0) {
      const old = cur;
      cur = num;
      count++;
      r.step({
        at: ['if (num != currentMajorityElement) count--;', 'if (count == 0) {', 'currentMajorityElement = num;', 'count++;@2'],
        explain: `${num} cancels the last vote for ${old}, bringing count to 0. Everything so far has cancelled out and nothing is ahead, so ${num} becomes the candidate with count 1.`,
        vars: { num, currentMajorityElement: cur, count },
        visuals: view(i, 'active'),
        tone: 'warn',
      });
    } else {
      r.step({
        at: 'if (num != currentMajorityElement) count--;',
        explain: `${num} differs from the candidate ${cur}, so it cancels one of its votes: count falls to ${count}. ${cur} is still ahead.`,
        vars: { num, currentMajorityElement: cur, count },
        visuals: view(i, 'error'),
      });
    }
  }

  r.step({
    at: 'return currentMajorityElement;',
    explain: `A value appearing more than n/2 times cannot be cancelled away, so the surviving candidate ${cur} is the majority element.`,
    vars: { currentMajorityElement: cur, count },
    visuals: [arr(nums, { title: 'nums', states: nums.map((v) => (v === cur ? 'success' : 'muted')) })],
    tone: 'success',
    result: `return ${cur}`,
  });
}

/* ── Range Sum Query - Immutable ──────────────────────────────────────────── */

function rangeSumQuery(r: Recorder, nums: number[], queries: [number, number][]) {
  const prefix = new Array(nums.length + 1).fill(0);

  const view = (activePrefix: number[], activeNums: number[]): Visual[] => [
    arr(nums, { title: 'nums', states: nums.map((_, i) => (activeNums.includes(i) ? 'active' : undefined)) }),
    arr(prefix, {
      title: 'prefix  (prefix[i] = sum of the first i values)',
      states: prefix.map((_, i) => (activePrefix.includes(i) ? 'success' : undefined)),
    }),
  ];

  r.step({
    at: 'prefix = new int[nums.length + 1];',
    explain: 'The extra leading 0 removes the "does the range start at 0?" special case from sumRange.',
    visuals: view([0], []),
  });

  for (let i = 0; i < nums.length; i++) {
    prefix[i + 1] = prefix[i] + nums[i];
    r.step({
      at: 'prefix[i + 1] = prefix[i] + nums[i];',
      explain: `prefix[${i + 1}] = prefix[${i}] + nums[${i}] = ${prefix[i]} + ${nums[i]} = ${prefix[i + 1]}.`,
      vars: { i, 'prefix[i + 1]': prefix[i + 1] },
      visuals: view([i, i + 1], [i]),
    });
  }

  for (const [left, right] of queries) {
    const sum = prefix[right + 1] - prefix[left];
    r.step({
      at: 'return prefix[right + 1] - prefix[left];',
      explain: `sumRange(${left}, ${right}) = prefix[${right + 1}] − prefix[${left}] = ${prefix[right + 1]} − ${prefix[left]} = ${sum}. One subtraction, no loop.`,
      vars: { left, right, sum },
      visuals: [
        arr(nums, { title: 'nums', states: nums.map((_, i) => (i >= left && i <= right ? 'window' : 'muted')) }),
        arr(prefix, { title: 'prefix', states: prefix.map((_, i) => (i === left || i === right + 1 ? 'success' : undefined)) }),
      ],
      tone: 'success',
      result: `sumRange(${left}, ${right}) = ${sum}`,
    });
  }
}

/* ── H-Index ──────────────────────────────────────────────────────────────── */

function hIndex(r: Recorder, input: number[]) {
  const citations = input.slice().sort((a, b) => a - b);
  const n = citations.length;

  r.step({
    at: 'Arrays.sort(citations);',
    explain: `Sorting ascending (${list(input)} → ${list(citations)}) means that from index i onwards there are exactly n − i papers, each with at least citations[i] citations.`,
    visuals: [arr(citations, { title: 'citations (sorted)' })],
  });

  for (let i = 0; i < n; i++) {
    const hCandidate = n - i;
    const ok = citations[i] >= hCandidate;
    r.step({
      at: ['int hCandidate = n - i; // Number of papers with at least citations[i] citations', 'if (citations[i] >= hCandidate) {'],
      explain: ok
        ? `From index ${i} on there are ${hCandidate} papers, and citations[${i}] = ${citations[i]} ≥ ${hCandidate} — so ${hCandidate} papers have at least ${hCandidate} citations each.`
        : `From index ${i} on there are ${hCandidate} papers, but citations[${i}] = ${citations[i]} < ${hCandidate} — not enough.`,
      vars: { i, 'citations[i]': citations[i], hCandidate },
      visuals: [
        arr(citations, {
          title: 'citations (sorted)',
          states: citations.map((_, k) => (k === i ? (ok ? 'success' : 'error') : k > i ? 'window' : 'muted')),
          pointers: [{ name: 'i', index: i }],
        }),
      ],
      tone: ok ? 'success' : 'neutral',
    });
    if (ok) {
      r.step({
        at: 'return hCandidate;',
        explain: `The h-index is ${hCandidate}.`,
        visuals: [
          arr(citations, { title: 'citations (sorted)', states: citations.map((_, k) => (k >= i ? 'success' : 'muted')) }),
        ],
        tone: 'success',
        result: `return ${hCandidate}`,
      });
      return;
    }
  }

  r.step({
    at: 'return 0;',
    explain: 'No paper has enough citations.',
    visuals: [arr(citations, { title: 'citations (sorted)' })],
    tone: 'warn',
    result: 'return 0',
  });
}

/* ── Sort Colors ──────────────────────────────────────────────────────────── */

function sortColors(r: Recorder, input: number[]) {
  const nums = input.slice();
  const frequencies = [0, 0, 0];

  const freqViz = (active?: number): Visual =>
    arr(frequencies, {
      title: 'frequencies',
      labels: ['0s', '1s', '2s'],
      indexed: false,
      states: frequencies.map((_, i) => (i === active ? 'active' : undefined)),
    });

  r.step({
    at: 'int[] frequencies = new int[3];',
    explain: 'Only three possible values, so counting them is enough — a counting sort in two passes, no comparisons.',
    visuals: [arr(nums, { title: 'nums' }), freqViz()],
  });

  for (let i = 0; i < nums.length; i++) {
    frequencies[nums[i]]++;
    r.step({
      at: 'for (int num : nums) frequencies[num]++;',
      explain: `nums[${i}] = ${nums[i]} → there are now ${frequencies[nums[i]]} of them.`,
      vars: { num: nums[i] },
      visuals: [
        arr(nums, { title: 'nums', states: nums.map((_, k) => (k === i ? 'active' : k < i ? 'visited' : undefined)) }),
        freqViz(nums[i]),
      ],
    });
  }

  for (let i = 0; i < nums.length; i++) {
    const value = frequencies[0] > 0 ? 0 : frequencies[1] > 0 ? 1 : 2;
    frequencies[value]--;
    nums[i] = value;
    r.step({
      at: value === 0 ? ['if (frequencies[0] > 0) {', 'nums[i] = 0;'] : value === 1 ? ['} else if (frequencies[1] > 0) {', 'nums[i] = 1;'] : ['} else {', 'nums[i] = 2;'],
      explain: `Write the smallest colour still available: nums[${i}] = ${value}.`,
      vars: { i, value },
      visuals: [
        arr(nums, { title: 'nums', states: nums.map((_, k) => (k === i ? 'active' : k < i ? 'success' : 'muted')) }),
        freqViz(value),
      ],
    });
  }

  r.step({
    at: 'public void sortColors(int[] nums) {',
    explain: 'Sorted in O(n) time and O(1) extra space.',
    visuals: [arr(nums, { title: 'nums', states: nums.map(() => 'success') })],
    tone: 'success',
    result: `nums = ${list(nums)}`,
  });
}

/* ── Sort an Array (merge sort) ───────────────────────────────────────────── */

function sortArray(r: Recorder, input: number[]) {
  const nums = input.slice();
  const calls: string[] = [];

  type V = { l?: number; m?: number; r?: number; i?: number; j?: number; temp?: number[]; done?: boolean };
  const view = (o: V = {}): Visual[] => {
    const inRange = (k: number) => o.l === undefined || o.r === undefined || (k >= o.l && k <= o.r);
    const out: Visual[] = [
      arr(nums, {
        title: o.m !== undefined ? `arr  (left half [${o.l}..${o.m}], right half [${o.m + 1}..${o.r}])` : 'arr',
        window: o.l !== undefined && o.r !== undefined ? { from: o.l, to: o.r, label: `[${o.l}..${o.r}]` } : undefined,
        states: nums.map((_, k) => {
          if (!inRange(k)) return 'muted';
          if (o.done) return 'success';
          if (o.i !== undefined && k === o.i) return 'active';
          if (o.j !== undefined && k === o.j) return 'compare';
          if (o.temp && o.m !== undefined && ((k <= o.m && o.i !== undefined && k < o.i) || (k > o.m && o.j !== undefined && k < o.j)))
            return 'visited';
          return undefined;
        }),
        pointers: [
          ...(o.i !== undefined && o.m !== undefined && o.i <= o.m ? [{ name: 'i', index: o.i, tone: 1 as const }] : []),
          ...(o.j !== undefined && o.r !== undefined && o.j <= o.r ? [{ name: 'j', index: o.j, tone: 2 as const }] : []),
        ],
      }),
    ];
    if (o.temp) out.push(arr(o.temp, { title: 'temp  (merged so far)', states: o.temp.map((_, k) => (k === o.temp!.length - 1 ? 'success' : 'done')) }));
    out.push(frames('call stack', calls.slice().reverse()));
    return out;
  };

  function merge(l: number, m: number, rr: number) {
    const temp: number[] = [];
    let i = l;
    let j = m + 1;

    while (i <= m && j <= rr) {
      if (nums[i] <= nums[j]) {
        temp.push(nums[i]);
        r.step({
          at: ['if (arr[i] <= arr[j]) {', 'temp.add(arr[i]);@1', 'i++;@1'],
          explain:
            nums[i] === nums[j]
              ? `${nums[i]} = ${nums[j]}: take the left one first. Using <= rather than < keeps equal values in their original order, which makes the sort stable.`
              : `${nums[i]} < ${nums[j]}: both halves are already sorted, so the smaller of the two fronts is the smallest value left overall.`,
          vars: { l, m, r: rr, i, j },
          visuals: view({ l, m, r: rr, i, j, temp }),
        });
        i++;
      } else {
        temp.push(nums[j]);
        r.step({
          at: ['} else {', 'temp.add(arr[j]);@1', 'j++;@1'],
          explain: `${nums[j]} < ${nums[i]}: the right half's front is smaller, so it goes next.`,
          vars: { l, m, r: rr, i, j },
          visuals: view({ l, m, r: rr, i, j, temp }),
        });
        j++;
      }
    }

    while (i <= m) {
      temp.push(nums[i]);
      r.step({
        at: ['while (i <= m) {', 'temp.add(arr[i]);@2', 'i++;@2'],
        explain: `The right half is used up. What is left of the left half is already sorted and larger than everything taken, so ${nums[i]} is copied straight over.`,
        vars: { l, m, r: rr, i, j },
        visuals: view({ l, m, r: rr, i, j, temp }),
      });
      i++;
    }

    while (j <= rr) {
      temp.push(nums[j]);
      r.step({
        at: ['while (j <= r) {', 'temp.add(arr[j]);@2', 'j++;@2'],
        explain: `The left half is used up, so the remaining right-half value ${nums[j]} is copied straight over.`,
        vars: { l, m, r: rr, i, j },
        visuals: view({ l, m, r: rr, i, j, temp }),
      });
      j++;
    }

    for (let k = l; k <= rr; k++) nums[k] = temp[k - l];
    r.step({
      at: ['for (i = l; i <= r; i++) {', 'arr[i] = temp.get(i - l);'],
      explain: `Copy temp back over arr[${l}..${rr}]. This range is now one sorted run, ready to be merged by the caller.`,
      vars: { l, r: rr },
      visuals: view({ l, r: rr, temp, done: true }),
      tone: 'success',
    });
  }

  function mergeSort(l: number, rr: number) {
    calls.push(`mergeSort(${l}, ${rr})`);
    if (l >= rr) {
      r.step({
        at: 'if (l >= r) return;',
        explain: `A single element (${nums[l]}) is already sorted. This is where the recursion stops.`,
        vars: { l, r: rr },
        visuals: view({ l, r: rr }),
      });
      calls.pop();
      return;
    }
    const m = Math.floor((l + rr) / 2);
    r.step({
      at: 'int m = (l + r) / 2;',
      explain: `Split [${l}..${rr}] at m = ${m}. Sort each half on its own first; two sorted halves can then be merged in one linear pass.`,
      vars: { l, r: rr, m },
      visuals: view({ l, m, r: rr }),
    });
    mergeSort(l, m);
    mergeSort(m + 1, rr);
    merge(l, m, rr);
    calls.pop();
  }

  r.step({
    at: 'mergeSort(nums, 0, nums.length - 1);',
    explain: 'Merge sort: keep halving until every piece has one element, then merge the pieces back together in sorted order. It is O(n log n) even in the worst case.',
    visuals: view(),
  });

  mergeSort(0, nums.length - 1);

  r.step({
    at: 'return nums;',
    explain: 'The last merge combined the two sorted halves of the whole array. O(n log n) time, O(n) extra space for temp.',
    visuals: [arr(nums, { title: 'nums', states: nums.map(() => 'success') })],
    tone: 'success',
    result: `return ${list(nums)}`,
  });
}

/* ── Find the Duplicate Number ────────────────────────────────────────────── */

function findDuplicate(r: Recorder, input: number[]) {
  const nums = input.slice();

  const view = (i: number, index: number, state: CellState): Visual[] => [
    arr(nums, {
      title: 'nums  (a negative value marks "index already visited")',
      states: nums.map((v, k) => (k === index ? state : k === i ? 'active' : v < 0 ? 'visited' : undefined)),
      pointers: [
        { name: 'num', index: i },
        { name: 'index', index, tone: 2 },
      ],
    }),
  ];

  r.step({
    at: 'public int findDuplicate(int[] nums) {',
    explain:
      'The values are in 1…n, so each value can point at an index. Flipping the sign of that slot records "this value was seen" without any extra memory.',
    visuals: [arr(nums, { title: 'nums' })],
  });

  for (let i = 0; i < nums.length; i++) {
    const num = nums[i];
    const index = Math.abs(num) - 1;
    if (nums[index] < 0) {
      r.step({
        at: ['if (nums[index] < 0) {', 'return Math.abs(num);'],
        explain: `Value ${Math.abs(num)} points at index ${index}, which is already negative — so ${Math.abs(num)} has been seen before.`,
        vars: { num: Math.abs(num), index },
        visuals: view(i, index, 'error'),
        tone: 'success',
        result: `return ${Math.abs(num)}`,
      });
      return;
    }
    nums[index] *= -1;
    r.step({
      at: 'nums[index] *= -1;',
      explain: `Value ${Math.abs(num)} is new: negate nums[${index}] to record it.`,
      vars: { num: Math.abs(num), index, 'nums[index]': nums[index] },
      visuals: view(i, index, 'window'),
    });
  }

  r.step({
    at: 'return -1;',
    explain: 'No value repeated.',
    visuals: [arr(nums, { title: 'nums' })],
    tone: 'error',
    result: 'return -1',
  });
}

/* ── Product of Array Except Self ─────────────────────────────────────────── */

function productExceptSelf(r: Recorder, nums: number[]) {
  const res = new Array(nums.length).fill(0);
  let prefix = 1;

  r.step({
    at: ['int[] res = new int[nums.length];', 'int prefix = 1;'],
    explain:
      'Everything except nums[i] is "everything to its left" × "everything to its right". Two sweeps compute both without division and without extra arrays.',
    visuals: [arr(nums, { title: 'nums' }), arr(res, { title: 'res' })],
  });

  for (let i = 0; i < nums.length; i++) {
    res[i] = prefix;
    const before = prefix;
    prefix *= nums[i];
    r.step({
      at: ['res[i] = prefix;', 'prefix *= nums[i];'],
      explain: `res[${i}] = ${before}, the product of everything to the left of index ${i}. Then prefix becomes ${before} × ${nums[i]} = ${prefix}.`,
      vars: { i, prefix },
      visuals: [
        arr(nums, { title: 'nums', states: nums.map((_, k) => (k === i ? 'active' : k < i ? 'visited' : undefined)) }),
        arr(res, { title: 'res  (left products)', states: res.map((_, k) => (k === i ? 'success' : k < i ? 'window' : undefined)) }),
      ],
    });
  }

  let postfix = 1;
  r.step({
    at: 'int postfix = 1;',
    explain: 'Now sweep backwards, multiplying in the product of everything to the right.',
    visuals: [arr(nums, { title: 'nums' }), arr(res, { title: 'res  (left products)' })],
  });

  for (let i = nums.length - 1; i >= 0; i--) {
    const before = res[i];
    res[i] *= postfix;
    const beforePostfix = postfix;
    postfix *= nums[i];
    r.step({
      at: ['res[i] *= postfix;', 'postfix *= nums[i];'],
      explain: `res[${i}] = ${before} × ${beforePostfix} = ${res[i]}. Then postfix becomes ${beforePostfix} × ${nums[i]} = ${postfix}.`,
      vars: { i, postfix },
      visuals: [
        arr(nums, { title: 'nums', states: nums.map((_, k) => (k === i ? 'active' : k > i ? 'visited' : undefined)) }),
        arr(res, { title: 'res', states: res.map((_, k) => (k === i ? 'success' : k > i ? 'window' : undefined)) }),
      ],
    });
  }

  r.step({
    at: 'return res;',
    explain: 'Two linear passes, no division, O(1) extra space beyond the output.',
    visuals: [arr(nums, { title: 'nums' }), arr(res, { title: 'res', states: res.map(() => 'success') })],
    tone: 'success',
    result: `return ${list(res)}`,
  });
}

/* ── Registry ─────────────────────────────────────────────────────────────── */

export const miscTracers: Record<string, Tracer> = {
  'easy/math/HappyNumber': {
    examples: [
      { label: 'n = 19 (happy)', input: 'n = 19', run: (r) => isHappy(r, 19) },
      { label: 'n = 2 (not happy)', input: 'n = 2', run: (r) => isHappy(r, 2) },
    ],
  },
  'easy/various/LongestCommonPrefix': {
    examples: [
      { label: '["flower","flow","flight"]', input: 'strs = ["flower", "flow", "flight"]', run: (r) => longestCommonPrefix(r, ['flower', 'flow', 'flight']) },
      { label: 'no common prefix', input: 'strs = ["dog", "racecar", "car"]', run: (r) => longestCommonPrefix(r, ['dog', 'racecar', 'car']) },
      { label: 'first string is the prefix', input: 'strs = ["ab", "abc"]', run: (r) => longestCommonPrefix(r, ['ab', 'abc']) },
    ],
  },
  'easy/various/MajorityElement': {
    examples: [
      { label: 'nums = [2,2,1,1,1,2,2]', input: 'nums = [2, 2, 1, 1, 1, 2, 2]', run: (r) => majorityElement(r, [2, 2, 1, 1, 1, 2, 2]) },
      { label: 'nums = [3,3,4]', input: 'nums = [3, 3, 4]', run: (r) => majorityElement(r, [3, 3, 4]) },
      { label: 'majority arrives late', input: 'nums = [1, 2, 2, 3, 3, 3, 3]', run: (r) => majorityElement(r, [1, 2, 2, 3, 3, 3, 3]) },
    ],
  },
  'easy/various/RangeSumQueryImmutable': {
    examples: [
      {
        label: 'nums = [-2,0,3,-5,2,-1]',
        input: 'nums = [-2, 0, 3, -5, 2, -1], then sumRange(0,2), sumRange(2,5), sumRange(0,5)',
        run: (r) => rangeSumQuery(r, [-2, 0, 3, -5, 2, -1], [[0, 2], [2, 5], [0, 5]]),
      },
    ],
  },
  'medium/sorting/HIndex': {
    examples: [
      { label: 'citations = [3,0,6,1,5]', input: 'citations = [3, 0, 6, 1, 5]', run: (r) => hIndex(r, [3, 0, 6, 1, 5]) },
      { label: 'citations = [1,1]', input: 'citations = [1, 1]', run: (r) => hIndex(r, [1, 1]) },
    ],
  },
  'medium/sorting/SortColors': {
    examples: [
      { label: 'nums = [2,0,2,1,1,0]', input: 'nums = [2, 0, 2, 1, 1, 0]', run: (r) => sortColors(r, [2, 0, 2, 1, 1, 0]) },
      { label: 'nums = [2,0,1]', input: 'nums = [2, 0, 1]', run: (r) => sortColors(r, [2, 0, 1]) },
    ],
  },
  'medium/sorting/SortArray': {
    examples: [
      { label: 'nums = [5,2,3,1]', input: 'nums = [5, 2, 3, 1]', run: (r) => sortArray(r, [5, 2, 3, 1]) },
      { label: 'duplicates', input: 'nums = [5, 1, 1, 2, 0, 0]', run: (r) => sortArray(r, [5, 1, 1, 2, 0, 0]) },
      { label: 'eight elements', input: 'nums = [3, 8, 1, 9, 4, 7, 2, 6]', run: (r) => sortArray(r, [3, 8, 1, 9, 4, 7, 2, 6]) },
    ],
  },
  'medium/various/FindTheDuplicateNumber': {
    examples: [
      { label: 'nums = [1,3,4,2,2]', input: 'nums = [1, 3, 4, 2, 2]', run: (r) => findDuplicate(r, [1, 3, 4, 2, 2]) },
      { label: 'nums = [3,1,3,4,2]', input: 'nums = [3, 1, 3, 4, 2]', run: (r) => findDuplicate(r, [3, 1, 3, 4, 2]) },
    ],
  },
  'medium/various/ProductsOfArraysExceptSelf': {
    examples: [
      { label: 'nums = [1,2,4,6]', input: 'nums = [1, 2, 4, 6]', run: (r) => productExceptSelf(r, [1, 2, 4, 6]) },
      { label: 'with a zero', input: 'nums = [-1, 0, 1, 2, 3]', run: (r) => productExceptSelf(r, [-1, 0, 1, 2, 3]) },
    ],
  },
};

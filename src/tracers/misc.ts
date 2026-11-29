import type { Recorder } from '../trace/recorder';
import type { CellState, Pointer, Tracer, Visual } from '../types';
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
  let res = 0;
  let count = 0;

  const view = (i: number, state: CellState): Visual[] => [
    arr(nums, {
      title: 'nums',
      states: nums.map((_, k) => (k === i ? state : k < i ? (nums[k] === res ? 'success' : 'muted') : undefined)),
      pointers: [{ name: 'num', index: i }],
      note: `candidate = ${res}, count = ${count}`,
    }),
  ];

  r.step({
    at: 'int res = 0, count = 0;',
    explain:
      'Boyer-Moore voting: hold one candidate and a counter. Matching values vote for it, different ones vote against — the true majority survives every cancellation.',
    visuals: [arr(nums, { title: 'nums' })],
  });

  for (let i = 0; i < nums.length; i++) {
    const num = nums[i];
    if (count === 0) {
      res = num;
      r.step({
        at: ['if (count == 0) {', 'res = num;'],
        explain: `The counter hit 0, so every earlier vote cancelled out — adopt ${num} as the new candidate.`,
        vars: { num, res, count },
        visuals: view(i, 'active'),
        tone: 'warn',
      });
    }
    count += num === res ? 1 : -1;
    r.step({
      at: 'count += (num == res) ? 1 : -1;',
      explain: num === res ? `${num} matches the candidate — count rises to ${count}.` : `${num} differs from the candidate ${res} — the two cancel, count falls to ${count}.`,
      vars: { num, res, count },
      visuals: view(i, num === res ? 'success' : 'error'),
    });
  }

  r.step({
    at: 'return res;',
    explain: `A value appearing more than n/2 times cannot be cancelled away, so the surviving candidate ${res} is the majority element.`,
    vars: { res, count },
    visuals: [arr(nums, { title: 'nums', states: nums.map((v) => (v === res ? 'success' : 'muted')) })],
    tone: 'success',
    result: `return ${res}`,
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

/* ── Sort an Array (median-of-three quicksort) ────────────────────────────── */

function sortArray(r: Recorder, input: number[]) {
  const nums = input.slice();
  const placed = new Set<number>();
  const calls: string[] = [];

  const swap = (a: number, b: number) => {
    [nums[a], nums[b]] = [nums[b], nums[a]];
  };

  type V = { left?: number; right?: number; ptrs?: Pointer[]; hot?: number[]; hotState?: CellState };
  const view = (o: V = {}): Visual[] => [
    arr(nums, {
      title: 'nums',
      window:
        o.left !== undefined && o.right !== undefined && o.left <= o.right
          ? { from: o.left, to: o.right, label: `[${o.left}..${o.right}]` }
          : undefined,
      states: nums.map((_, k) => {
        if (o.hot?.includes(k)) return o.hotState ?? 'compare';
        if (placed.has(k)) return 'done';
        if (o.left !== undefined && o.right !== undefined && (k < o.left || k > o.right)) return 'muted';
        return undefined;
      }),
      pointers: o.ptrs,
    }),
    frames('call stack', calls.slice().reverse()),
  ];

  function partition(left: number, right: number): number {
    const mid = (left + right) >> 1;
    swap(mid, left + 1);
    r.step({
      at: ['int mid = (left + right) >> 1;', 'swap(nums, mid, left + 1);'],
      explain: `Move the middle element (index ${mid}) next to the left end. The pivot will be the median of nums[left], nums[left + 1] and nums[right], so already-sorted input still splits evenly instead of degrading to O(n²).`,
      vars: { left, right, mid },
      visuals: view({ left, right, hot: [mid, left + 1], hotState: 'active' }),
    });

    const order3 = (cond: string, sw: string, a: number, b: number) => {
      if (nums[a] > nums[b]) {
        const [x, y] = [nums[a], nums[b]];
        swap(a, b);
        r.step({
          at: [cond, sw],
          explain: `${x} > ${y}, so swap them. Three compare-and-swaps leave nums[left] ≤ nums[left + 1] ≤ nums[right].`,
          vars: { left, right },
          visuals: view({ left, right, hot: [a, b], hotState: 'compare' }),
        });
      }
    };
    order3('if (nums[left] > nums[right])', 'swap(nums, left, right);@1', left, right);
    order3('if (nums[left + 1] > nums[right])', 'swap(nums, left + 1, right);', left + 1, right);
    order3('if (nums[left] > nums[left + 1])', 'swap(nums, left, left + 1);', left, left + 1);

    const pivot = nums[left + 1];
    let i = left + 1;
    let j = right;
    r.step({
      at: ['int pivot = nums[left + 1];', 'int i = left + 1;', 'int j = right;'],
      explain: `pivot = ${pivot}, the median of the three. As a bonus, nums[left] ≤ pivot ≤ nums[right] act as sentinels: the scans below can never run off either end, so they need no bounds checks.`,
      vars: { pivot, i, j },
      visuals: view({
        left,
        right,
        hot: [left + 1],
        hotState: 'active',
        ptrs: [
          { name: 'i', index: i, tone: 1 },
          { name: 'j', index: j, tone: 2 },
        ],
      }),
    });

    for (;;) {
      while (nums[++i] < pivot);
      while (nums[--j] > pivot);
      const ptrs: Pointer[] = [
        { name: 'i', index: i, tone: 1 },
        { name: 'j', index: j, tone: 2 },
      ];
      if (i > j) {
        r.step({
          at: ['while (nums[++i] < pivot);', 'while (nums[--j] > pivot);', 'if (i > j) break;'],
          explain: `i stopped at ${i} and j at ${j}: the pointers have crossed, so everything left of i is ≤ ${pivot} and everything right of j is ≥ ${pivot}. Partitioning is done.`,
          vars: { pivot, i, j },
          visuals: view({ left, right, ptrs }),
        });
        break;
      }
      const [a, b] = [nums[i], nums[j]];
      swap(i, j);
      r.step({
        at: ['while (nums[++i] < pivot);', 'while (nums[--j] > pivot);', 'swap(nums, i, j);'],
        explain: `i stops at ${a} (not < ${pivot}) and j stops at ${b} (not > ${pivot}), so each is on the wrong side: swap them. Stopping on values equal to the pivot keeps duplicates spread across both halves.`,
        vars: { pivot, i, j },
        visuals: view({ left, right, ptrs, hot: [i, j], hotState: 'compare' }),
      });
    }

    nums[left + 1] = nums[j];
    nums[j] = pivot;
    placed.add(j);
    r.step({
      at: ['nums[left + 1] = nums[j];', 'nums[j] = pivot;', 'return j;'],
      explain: `Drop the pivot into slot ${j}, where j stopped. Everything to its left is ≤ ${pivot} and everything to its right is ≥ ${pivot}, so ${pivot} is in its final place.`,
      vars: { pivot, j },
      visuals: view({ left, right, hot: [j], hotState: 'success' }),
      tone: 'success',
    });
    return j;
  }

  function quickSort(left: number, right: number) {
    calls.push(`quickSort(${left}, ${right})`);
    if (right <= left + 1) {
      if (right === left + 1 && nums[right] < nums[left]) {
        const [a, b] = [nums[left], nums[right]];
        swap(left, right);
        placed.add(left).add(right);
        r.step({
          at: ['if (right <= left + 1) {', 'if (right == left + 1 && nums[right] < nums[left])', 'swap(nums, left, right);@2'],
          explain: `Only two elements, ${a} and ${b}, in the wrong order: one swap sorts them, no partition needed.`,
          vars: { left, right },
          visuals: view({ left, right, hot: [left, right], hotState: 'success' }),
          tone: 'success',
        });
      } else {
        for (let k = left; k <= right; k++) placed.add(k);
        r.step({
          at: ['if (right <= left + 1) {', 'return;'],
          explain:
            right < left
              ? `Empty range [${left}..${right}]: nothing to sort.`
              : right === left
                ? `A single element (${nums[left]}) is already sorted.`
                : `Two elements, ${nums[left]} and ${nums[right]}, already in order.`,
          vars: { left, right },
          visuals: view({ left, right }),
        });
      }
      calls.pop();
      return;
    }

    const j = partition(left, right);
    quickSort(left, j - 1);
    quickSort(j + 1, right);
    calls.pop();
  }

  r.step({
    at: 'quickSort(nums, 0, nums.length - 1);',
    explain:
      'Quicksort in place: partition around a pivot, then sort each side independently. Ranges of size ≤ 2 are finished directly, since partition needs at least three elements for its median-of-three.',
    visuals: view(),
  });

  quickSort(0, nums.length - 1);

  r.step({
    at: 'return nums;',
    explain:
      'Every element was either placed as a pivot or finished in a tiny range, so the array is sorted: O(n log n) on average, O(log n) extra space for the recursion.',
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
      { label: 'two levels of recursion', input: 'nums = [3, 8, 1, 9, 4, 7, 2, 6]', run: (r) => sortArray(r, [3, 8, 1, 9, 4, 7, 2, 6]) },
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

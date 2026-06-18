// Piecewise-linear interpolation over age anchors. Lets age-based values drift
// smoothly (continuously, recomputed from exact age) instead of stepping at
// 3-month bracket boundaries. Values are clamped below the first / above the
// last anchor.

export interface ScalarAnchor {
  age: number; // months
  value: number;
}

export interface ArrayAnchor {
  age: number; // months
  value: number[];
}

export function roundTo(n: number, step: number): number {
  return Math.round(n / step) * step;
}

/** Interpolate a scalar at `age` over sorted (age, value) anchors. */
export function interpAnchors(age: number, anchors: ScalarAnchor[]): number {
  if (anchors.length === 0) return 0;
  if (age <= anchors[0].age) return anchors[0].value;
  const last = anchors[anchors.length - 1];
  if (age >= last.age) return last.value;
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1];
    const b = anchors[i];
    if (age <= b.age) {
      const span = b.age - a.age;
      const t = span === 0 ? 0 : (age - a.age) / span;
      return a.value + t * (b.value - a.value);
    }
  }
  return last.value;
}

/** Element-wise interpolate an array at `age`; each anchor's `value` array must
 *  be the same length. Each element is rounded to the nearest `step`. */
export function interpArray(age: number, anchors: ArrayAnchor[], step = 5): number[] {
  if (anchors.length === 0) return [];
  const len = anchors[0].value.length;
  const out: number[] = [];
  for (let i = 0; i < len; i++) {
    const scalar = anchors.map((a) => ({ age: a.age, value: a.value[i] }));
    out.push(roundTo(interpAnchors(age, scalar), step));
  }
  return out;
}

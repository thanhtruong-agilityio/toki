// A count draws only when it is a finite number above 0 (R7).
export function isCount(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

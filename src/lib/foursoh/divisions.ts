export const DIVISION_IDS = ["mens", "womens", "junior", "singlespeed"] as const;

export type Division = (typeof DIVISION_IDS)[number];

export const DIVISION_LABEL: Record<Division, string> = {
  mens: "Men's",
  womens: "Women's",
  junior: "Junior",
  singlespeed: "Single Speed",
};

export const DIVISION_FILTERS = [
  { id: "all", label: "All" },
  { id: "mens", label: "Men's" },
  { id: "womens", label: "Women's" },
  { id: "junior", label: "Junior" },
  { id: "singlespeed", label: "Single Speed" },
] as const;

export type DivisionFilter = (typeof DIVISION_FILTERS)[number]["id"];

export function isDivision(value: unknown): value is Division {
  return typeof value === "string" && (DIVISION_IDS as readonly string[]).includes(value);
}

export function divisionLabel(value: string): string {
  return isDivision(value) ? DIVISION_LABEL[value] : value;
}

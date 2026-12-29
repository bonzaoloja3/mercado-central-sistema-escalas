export type Gender = "WOMAN" | "MAN";
export type EmployeeRole = "OPERATIONAL" | "CASHIER" | "BOTH";
export type WorkRegime = "SIX_BY_ONE" | "FIVE_BY_TWO";

export type EmployeeDateOffRuleType =
  | "MUST_OFF"
  | "CANNOT_OFF";

export interface EmployeeDateOffRule {
  date: string;
  type: EmployeeDateOffRuleType;
}

export type Weekday =
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY"
  | "SUNDAY";

export type ShiftPreference = "OPENING" | "CLOSING" | "VARIABLE";

export interface Employee {
  id: string;
  name: string;
  gender: Gender | null;
  role: EmployeeRole;
  active: boolean;
  scheduleUntil: string | null;
  workRegime: WorkRegime;
  daysNotOff: Weekday[];
  preferredDayOff: Weekday | null;
  fixedDayOff: Weekday | null;
  worksSunday: boolean;
  sundayAlternation: boolean;
  shiftPreference: ShiftPreference;
  covers: string[];
  cannotHaveDayOffWith: string[];
  lunchBreakMinutes: 60 | 90;
  dateOffRules: EmployeeDateOffRule[];
}

export type EmployeeInput = Omit<Employee, "id">;


import { apiRequest } from "./api";

export type StaffingKey =
  | "MONDAY_OPENING"
  | "MONDAY_CLOSING"
  | "TUESDAY_OPENING"
  | "TUESDAY_CLOSING"
  | "WEDNESDAY_OPENING"
  | "WEDNESDAY_CLOSING"
  | "THURSDAY_OPENING"
  | "THURSDAY_CLOSING"
  | "FRIDAY_OPENING"
  | "FRIDAY_CLOSING"
  | "SATURDAY_OPENING"
  | "SATURDAY_CLOSING"
  | "SUNDAY_UNIVERSAL";

export type StaffingValues = {
  cashiers: number;
  operational: number;
};

export type StaffingSettings = Record<
  StaffingKey,
  StaffingValues
>;

type StaffingSettingRow = {
  id: string;
  dayOfWeek: string;
  period: string;
  minimumCashiers: number;
  minimumOperational: number;
};

const keys: StaffingKey[] = [
  "MONDAY_OPENING",
  "MONDAY_CLOSING",
  "TUESDAY_OPENING",
  "TUESDAY_CLOSING",
  "WEDNESDAY_OPENING",
  "WEDNESDAY_CLOSING",
  "THURSDAY_OPENING",
  "THURSDAY_CLOSING",
  "FRIDAY_OPENING",
  "FRIDAY_CLOSING",
  "SATURDAY_OPENING",
  "SATURDAY_CLOSING",
  "SUNDAY_UNIVERSAL",
];

function createEmptySettings(): StaffingSettings {
  return Object.fromEntries(
    keys.map((key) => [
      key,
      {
        cashiers: 0,
        operational: 0,
      },
    ])
  ) as StaffingSettings;
}

export const staffingService = {
  async list(): Promise<StaffingSettings> {
    const rows = await apiRequest<StaffingSettingRow[]>(
      "/api/settings/staffing"
    );

    const settings = createEmptySettings();

    for (const row of rows) {
      const key =
        `${row.dayOfWeek}_${row.period}` as StaffingKey;

      if (!keys.includes(key)) {
        continue;
      }

      settings[key] = {
        cashiers: row.minimumCashiers,
        operational: row.minimumOperational,
      };
    }

    return settings;
  },

  async save(settings: StaffingSettings): Promise<void> {
    const payload = keys.map((key) => {
      const separator = key.lastIndexOf("_");

      const dayOfWeek = key.slice(0, separator);
      const period = key.slice(separator + 1);

      return {
        dayOfWeek,
        period,
        minimumCashiers: settings[key].cashiers,
        minimumOperational: settings[key].operational,
      };
    });

    await apiRequest<StaffingSettingRow[]>(
      "/api/settings/staffing",
      {
        method: "PUT",
        body: JSON.stringify(payload),
      }
    );
  },
};

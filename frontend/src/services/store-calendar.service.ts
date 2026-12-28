import { apiRequest } from "./api";

export type StoreCalendarType = "NO_OFF" | "HOLIDAY" | "ALL_OFF";

export type StoreCalendarSetting = {
  id: string;
  date: string;
  type: StoreCalendarType;
  openingMinute: number | null;
  closingMinute: number | null;
  additionalDaysOff: number | null;
  createdAt?: string;
  updatedAt?: string;
};

export type StoreCalendarInput =
  | {
      date: string;
      type: "NO_OFF";
    }
  | {
      date: string;
      type: "HOLIDAY";
      openingMinute?: number | null;
      closingMinute?: number | null;
    }
  | {
      date: string;
      type: "ALL_OFF";
      additionalDaysOff: 1 | 2;
    };

type StoreCalendarResponse = StoreCalendarSetting;

function normalizeDate(date: string): string {
  return date.slice(0, 10);
}

export const storeCalendarService = {
  async list(month: number, year: number): Promise<StoreCalendarSetting[]> {
    const rows = await apiRequest<StoreCalendarResponse[]>(
      `/api/settings/store-calendar?month=${month}&year=${year}`
    );

    return rows.map((row) => ({
      ...row,
      date: normalizeDate(row.date),
    }));
  },

  async create(data: StoreCalendarInput): Promise<StoreCalendarSetting> {
    const row = await apiRequest<StoreCalendarResponse>(
      "/api/settings/store-calendar",
      {
        method: "POST",
        body: JSON.stringify(data),
      }
    );

    return {
      ...row,
      date: normalizeDate(row.date),
    };
  },

  async update(
    id: string,
    data: StoreCalendarInput
  ): Promise<StoreCalendarSetting> {
    const row = await apiRequest<StoreCalendarResponse>(
      `/api/settings/store-calendar/${id}`,
      {
        method: "PUT",
        body: JSON.stringify(data),
      }
    );

    return {
      ...row,
      date: normalizeDate(row.date),
    };
  },

  async delete(id: string): Promise<void> {
    await apiRequest<void>(
      `/api/settings/store-calendar/${id}`,
      {
        method: "DELETE",
      }
    );
  },
};

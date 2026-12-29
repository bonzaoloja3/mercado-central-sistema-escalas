/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de consulta, persistência, edição e controle de escalas.
- As validações deste módulo se aplicam ao fluxo de edição/armazenamento e não devem ser confundidas automaticamente com regras usadas na geração inicial.
- Regras de edição podem revalidar folgas, domingos, cobertura, staffing e horários; observar se cada ocorrência gera erro, pendência ou bloqueio de confirmação.
*/


import {
  Prisma,
  ScheduleStatus,
} from "@prisma/client";

import { prisma } from "../../config/prisma.js";
import { getCurrentStoreId } from "../../shared/tenant-context.js";

function requireCurrentStoreId(): string {
  const storeId = getCurrentStoreId();
  if (!storeId) throw new Error("Loja não identificada na sessão.");
  return storeId;
}

// =====================================================
// TIPOS
// =====================================================

export type ScheduleShift =
  | "OPENING"
  | "CLOSING"
  | "SUNDAY"
  | null;

export interface CreateScheduleAssignmentInput {
  employeeId: string;
  date: string | Date;

  isWorking: boolean;
  shift?: ScheduleShift;

  startMinute?: number | null;
  endMinute?: number | null;

  breakStartMinute?: number | null;
  breakEndMinute?: number | null;

  lunchBreakMinutes?: number | null;

  isCoverage?: boolean;
}

export interface CreateSchedulePendingInput {
  employeeId?: string | null;
  date?: string | Date | null;

  code: string;
  message: string;
}

export interface CreateScheduleInput {
  periodStart: string | Date;
  periodEnd: string | Date;
  expiresAt: string | Date;

  status?: ScheduleStatus;

  generationSnapshot?: Prisma.InputJsonValue;

  assignments: CreateScheduleAssignmentInput[];
  pendings?: CreateSchedulePendingInput[];
}

export interface SundayHistoryRecord {
  employeeId: string;
  employeeName: string;
  date: string;
  isWorking: boolean;
  isCoverage: boolean;
  shift: string | null;
  scheduleId: string;
  scheduleVersion: number;
  scheduleStatus: ScheduleStatus;
}

export interface EmployeePreviousSundayRecord {
  employeeId: string;
  employeeName: string;
  date: string;
  isWorking: boolean;
  scheduleId: string;
  scheduleVersion: number;
}

// =====================================================
// AUXILIARES DE DATA
// =====================================================

function normalizeDate(value: string | Date): Date {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error("Data inválida.");
    }

    return new Date(
      Date.UTC(
        value.getUTCFullYear(),
        value.getUTCMonth(),
        value.getUTCDate(),
      ),
    );
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.slice(0, 10))) {
    throw new Error(`Data inválida: ${value}`);
  }

  const [year, month, day] = value
    .slice(0, 10)
    .split("-")
    .map(Number);

  const date = new Date(
    Date.UTC(year, month - 1, day),
  );

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`Data inválida: ${value}`);
  }

  return date;
}

function normalizeOptionalDate(
  value?: string | Date | null,
): Date | null {
  if (value === undefined || value === null) {
    return null;
  }

  return normalizeDate(value);
}

function formatDate(date: Date): string {
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function validatePeriod(
  periodStart: Date,
  periodEnd: Date,
): void {
  if (periodStart > periodEnd) {
    throw new Error(
      "A data inicial não pode ser posterior à data final.",
    );
  }
}

// =====================================================
// RESOLUÇÃO DAS VERSÕES
// =====================================================

type ScheduleWithAssignments = Prisma.ScheduleGetPayload<{
  include: {
    assignments: {
      include: {
        employee: {
          select: {
            id: true;
            name: true;
            gender: true;
            worksSunday: true;
          };
        };
      };
    };
  };
}>;

/**
 * Recebe escalas de períodos possivelmente repetidos.
 *
 * Para cada período exato, considera a maior versão
 * não arquivada.
 *
 * Não mistura atribuições de versões antigas.
 */
function selectLatestScheduleVersions(
  schedules: ScheduleWithAssignments[],
): ScheduleWithAssignments[] {
  const grouped = new Map<string, ScheduleWithAssignments[]>();

  for (const schedule of schedules) {
    const key = [
      formatDate(schedule.periodStart),
      formatDate(schedule.periodEnd),
    ].join(":");

    const current = grouped.get(key) ?? [];

    current.push(schedule);
    grouped.set(key, current);
  }

  const selected: ScheduleWithAssignments[] = [];

  for (const [period, versions] of grouped) {
    const sorted = [...versions].sort(
      (a, b) => b.version - a.version,
    );

    const latestVersion = sorted[0].version;

    const sameVersion = sorted.filter(
      (item) => item.version === latestVersion,
    );

    if (sameVersion.length > 1) {
      throw new Error(
        `Existem versões duplicadas para o período ${period}.`,
      );
    }

    selected.push(sorted[0]);
  }

  return selected.sort(
    (a, b) =>
      a.periodStart.getTime() -
      b.periodStart.getTime(),
  );
}

/**
 * Busca escalas não arquivadas que intersectam
 * o intervalo solicitado.
 */
async function findRelevantSchedules(
  start: Date,
  end: Date,
): Promise<ScheduleWithAssignments[]> {
  const storeId = requireCurrentStoreId();
  const schedules = await prisma.schedule.findMany({
    where: {
      storeId,
      status: {
        not: "ARCHIVED",
      },
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: new Date() } },
      ],

      periodStart: {
        lte: end,
      },

      periodEnd: {
        gte: start,
      },
    },

    include: {
      assignments: {
        include: {
          employee: {
            select: {
              id: true,
              name: true,
              gender: true,
              worksSunday: true,
            },
          },
        },
      },
    },

    orderBy: [
      { periodStart: "asc" },
      { version: "desc" },
    ],
  });

  return selectLatestScheduleVersions(schedules);
}

/**
 * Consolida atribuições de diferentes períodos.
 *
 * Se dois períodos diferentes possuírem atribuições
 * incompatíveis para o mesmo funcionário e data,
 * a operação é interrompida.
 */
function consolidateAssignments(
  schedules: ScheduleWithAssignments[],
  start: Date,
  end: Date,
) {
  const assignmentsByKey = new Map<
    string,
    {
      assignment: ScheduleWithAssignments["assignments"][number];
      schedule: ScheduleWithAssignments;
    }
  >();

  for (const schedule of schedules) {
    for (const assignment of schedule.assignments) {
      if (
        assignment.date < start ||
        assignment.date > end
      ) {
        continue;
      }

      const key = [
        assignment.employeeId,
        formatDate(assignment.date),
      ].join(":");

      const existing = assignmentsByKey.get(key);

      if (!existing) {
        assignmentsByKey.set(key, {
          assignment,
          schedule,
        });

        continue;
      }

      const previous = existing.assignment;

      const sameAssignment =
        previous.isWorking === assignment.isWorking &&
        previous.shift === assignment.shift &&
        previous.startMinute === assignment.startMinute &&
        previous.endMinute === assignment.endMinute &&
        previous.isCoverage === assignment.isCoverage;

      if (!sameAssignment) {
        throw new Error(
          `Conflito de histórico: ${assignment.employee.name} possui atribuições diferentes em ${formatDate(assignment.date)} nas escalas ${existing.schedule.id} e ${schedule.id}.`,
        );
      }

      if (schedule.version > existing.schedule.version) {
        assignmentsByKey.set(key, {
          assignment,
          schedule,
        });
      }
    }
  }

  return [...assignmentsByKey.values()];
}

// =====================================================
// CRIAR / SUBSTITUIR ESCALA
// =====================================================

export async function createSchedule(
  input: CreateScheduleInput,
) {
  const periodStart = normalizeDate(input.periodStart);
  const periodEnd = normalizeDate(input.periodEnd);
  const expiresAt = input.expiresAt instanceof Date
    ? input.expiresAt
    : new Date(input.expiresAt);

  if (Number.isNaN(expiresAt.getTime())) {
    throw new Error("Data de expiração inválida.");
  }

  validatePeriod(periodStart, periodEnd);

  if (input.assignments.length === 0) {
    throw new Error(
      "Não é possível salvar uma escala sem atribuições.",
    );
  }

  const assignments = input.assignments.map((item) => {
    const date = normalizeDate(item.date);

    if (date < periodStart || date > periodEnd) {
      throw new Error(
        `A atribuição de ${item.employeeId} está fora do período da escala.`,
      );
    }

    if (
      item.startMinute != null &&
      item.endMinute != null &&
      item.startMinute >= item.endMinute
    ) {
      throw new Error(
        `Horário inválido para o funcionário ${item.employeeId} em ${formatDate(date)}.`,
      );
    }

    return {
      employeeId: item.employeeId,
      date,

      isWorking: item.isWorking,
      shift: item.shift ?? null,

      startMinute: item.startMinute ?? null,
      endMinute: item.endMinute ?? null,

      breakStartMinute: item.breakStartMinute ?? null,
      breakEndMinute: item.breakEndMinute ?? null,

      lunchBreakMinutes: item.lunchBreakMinutes ?? null,

      isCoverage: item.isCoverage ?? false,
    };
  });

  const uniqueAssignments = new Set(
    assignments.map(
      (item) =>
        `${item.employeeId}:${formatDate(item.date)}`,
    ),
  );

  if (uniqueAssignments.size !== assignments.length) {
    throw new Error(
      "Existem atribuições duplicadas para o mesmo funcionário e data.",
    );
  }

  const pendings = (input.pendings ?? []).map((item) => ({
    employeeId: item.employeeId ?? null,
    date: normalizeOptionalDate(item.date),
    code: item.code,
    message: item.message,
  }));

  const status = input.status ?? "GENERATED";
  const storeId = getCurrentStoreId();
  if (!storeId) throw new Error("Loja não identificada na sessão.");

  return prisma.$transaction(
    async (tx) => {
      // 1. BUSCAR TODAS AS ESCALAS DO MESMO PERÍODO.

      const existingSchedules = await tx.schedule.findMany({
        where: {
          storeId,
          periodStart,
          periodEnd,
          OR: [
            { expiresAt: null },
            { expiresAt: { gt: new Date() } },
          ],
        },

        orderBy: {
          version: "desc",
        },

        select: {
          id: true,
          version: true,
          status: true,
        },
      });

      // 2. IMPEDIR SUBSTITUIÇÃO DE ESCALA PUBLICADA.

      const publishedSchedule = existingSchedules.find(
        (schedule) => schedule.status === "PUBLISHED",
      );

      if (publishedSchedule) {
        throw new Error(
          "Este período possui uma escala publicada. Ela não pode ser substituída.",
        );
      }

      // 3. SUBSTITUIR A ESCALA GERADA DO MESMO PERÍODO.
      //
      // A solicitação atual é substituir a escala do mês, não manter
      // versões antigas no banco. A exclusão ocorre na mesma transação
      // da criação; se a criação falhar, o rollback restaura a anterior.
      // Escalas publicadas são protegidas pela validação acima.

      await tx.schedule.deleteMany({
        where: {
          storeId,
          periodStart,
          periodEnd,
          status: { not: "PUBLISHED" },
        },
      });

      // Como a escala anterior foi removida, a nova começa em versão 1.
      const version = 1;

      // 4. CRIAR A NOVA ESCALA.

      return tx.schedule.create({
        data: {
          storeId,
          periodStart,
          periodEnd,
          expiresAt,
          version,

          status,

          generationSnapshot:
            input.generationSnapshot,

          assignments: {
            create: assignments,
          },

          pendings: {
            create: pendings,
          },
        },

        include: {
          assignments: {
            include: {
              employee: true,
            },

            orderBy: [
              { date: "asc" },
              { employee: { name: "asc" } },
            ],
          },

          pendings: true,
        },
      });
    },
    {
      timeout: 30000,
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}

// =====================================================
// BUSCAR ESCALA POR ID
// =====================================================

export async function findScheduleById(
  scheduleId: string,
) {
  const storeId = requireCurrentStoreId();
  return prisma.schedule.findFirst({
    where: {
      id: scheduleId,
      storeId,
    },

    include: {
      assignments: {
        include: {
          employee: true,
        },

        orderBy: [
          { date: "asc" },
          { employee: { name: "asc" } },
        ],
      },

      pendings: {
        include: {
          employee: true,
        },

        orderBy: {
          createdAt: "asc",
        },
      },
    },
  });
}

// =====================================================
// BUSCAR ESCALAS POR INTERVALO
// =====================================================

export async function findSchedulesByPeriod(
  periodStart: string | Date,
  periodEnd: string | Date,
) {
  const start = normalizeDate(periodStart);
  const end = normalizeDate(periodEnd);

  validatePeriod(start, end);

  const storeId = requireCurrentStoreId();
  return prisma.schedule.findMany({
    where: {
      storeId,
      periodStart: {
        lte: end,
      },

      periodEnd: {
        gte: start,
      },
    },

    include: {
      assignments: {
        include: {
          employee: true,
        },

        orderBy: [
          { date: "asc" },
          { employee: { name: "asc" } },
        ],
      },

      pendings: true,
    },

    orderBy: [
      { periodStart: "desc" },
      { version: "desc" },
    ],
  });
}

// =====================================================
// BUSCAR ESCALA POR MÊS E ANO DE REFERÊNCIA
// =====================================================

export async function findScheduleByMonthYear(
  month: number,
  year: number,
) {
  const storeId = requireCurrentStoreId();
  return prisma.schedule.findFirst({
    where: {
      storeId,
      status: {
        not: "ARCHIVED",
      },
      AND: [
        {
          generationSnapshot: {
            path: ["month"],
            equals: month,
          },
        },
        {
          generationSnapshot: {
            path: ["year"],
            equals: year,
          },
        },
        {
          OR: [
            { expiresAt: null },
            { expiresAt: { gt: new Date() } },
          ],
        },
      ],
    },
    orderBy: [
      { version: "desc" },
      { generatedAt: "desc" },
    ],
    include: {
      assignments: {
        include: {
          employee: true,
        },
        orderBy: {
          date: "asc",
        },
      },
      pendings: true,
    },
  });
}

// =====================================================
// BUSCAR ÚLTIMA ESCALA
// =====================================================

export async function findLatestSchedule() {
  const storeId = requireCurrentStoreId();
  return prisma.schedule.findFirst({
    where: {
      storeId,
      status: {
        not: "ARCHIVED",
      },
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: new Date() } },
      ],
    },

    orderBy: [
      { periodEnd: "desc" },
      { version: "desc" },
      { generatedAt: "desc" },
    ],

    include: {
      assignments: {
        include: {
          employee: true,
        },

        orderBy: {
          date: "asc",
        },
      },

      pendings: true,
    },
  });
}

// =====================================================
// BUSCAR ESCALA ANTERIOR
// =====================================================

export async function findPreviousSchedule(
  date: string | Date,
) {
  const referenceDate = normalizeDate(date);
  const storeId = requireCurrentStoreId();

  return prisma.schedule.findFirst({
    where: {
      storeId,
      periodEnd: {
        lt: referenceDate,
      },

      status: {
        not: "ARCHIVED",
      },
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: new Date() } },
      ],
    },

    orderBy: [
      { periodEnd: "desc" },
      { version: "desc" },
    ],

    include: {
      assignments: {
        include: {
          employee: true,
        },

        orderBy: {
          date: "desc",
        },
      },
    },
  });
}

// =====================================================
// BUSCAR ATRIBUIÇÕES DE UM FUNCIONÁRIO
// =====================================================

export async function findEmployeeAssignments(
  employeeId: string,
  periodStart: string | Date,
  periodEnd: string | Date,
) {
  const start = normalizeDate(periodStart);
  const end = normalizeDate(periodEnd);

  validatePeriod(start, end);

  const schedules = await findRelevantSchedules(
    start,
    end,
  );

  const consolidated = consolidateAssignments(
    schedules,
    start,
    end,
  );

  return consolidated
    .filter(
      (item) =>
        item.assignment.employeeId === employeeId,
    )
    .map((item) => ({
      ...item.assignment,
      schedule: {
        id: item.schedule.id,
        periodStart: item.schedule.periodStart,
        periodEnd: item.schedule.periodEnd,
        version: item.schedule.version,
        status: item.schedule.status,
        generatedAt: item.schedule.generatedAt,
        publishedAt: item.schedule.publishedAt,
      },
    }))
    .sort(
      (a, b) =>
        a.date.getTime() - b.date.getTime(),
    );
}

// =====================================================
// BUSCAR ATRIBUIÇÕES DE UM DIA
// =====================================================

export async function findAssignmentsByDate(
  date: string | Date,
) {
  const targetDate = normalizeDate(date);

  const schedules = await findRelevantSchedules(
    targetDate,
    targetDate,
  );

  const consolidated = consolidateAssignments(
    schedules,
    targetDate,
    targetDate,
  );

  return consolidated
    .map((item) => ({
      ...item.assignment,
      schedule: {
        id: item.schedule.id,
        periodStart: item.schedule.periodStart,
        periodEnd: item.schedule.periodEnd,
        version: item.schedule.version,
        status: item.schedule.status,
      },
    }))
    .sort(
      (a, b) =>
        a.employee.name.localeCompare(b.employee.name),
    );
}

// =====================================================
// BUSCAR HISTÓRICO DOMINICAL
// =====================================================

export async function findSundayHistory(
  periodStart: string | Date,
  periodEnd: string | Date,
): Promise<SundayHistoryRecord[]> {
  const start = normalizeDate(periodStart);
  const end = normalizeDate(periodEnd);

  validatePeriod(start, end);

  const schedules = await findRelevantSchedules(
    start,
    end,
  );

  const consolidated = consolidateAssignments(
    schedules,
    start,
    end,
  );

  return consolidated
    .filter(
      (item) =>
        item.assignment.date.getUTCDay() === 0,
    )
    .map((item) => ({
      employeeId: item.assignment.employeeId,
      employeeName: item.assignment.employee.name,
      date: formatDate(item.assignment.date),
      isWorking: item.assignment.isWorking,
      isCoverage: item.assignment.isCoverage,
      shift: item.assignment.shift,
      scheduleId: item.schedule.id,
      scheduleVersion: item.schedule.version,
      scheduleStatus: item.schedule.status,
    }))
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.employeeName.localeCompare(b.employeeName),
    );
}

// =====================================================
// BUSCAR DOMINGOS JÁ ARMAZENADOS
// =====================================================

export async function findStoredSundayAssignments(
  periodStart: string | Date,
  periodEnd: string | Date,
): Promise<SundayHistoryRecord[]> {
  return findSundayHistory(
    periodStart,
    periodEnd,
  );
}

// =====================================================
// BUSCAR ÚLTIMO DOMINGO ANTES DE UMA DATA
// =====================================================

export async function findLastSundayAssignmentsBefore(
  date: string | Date,
): Promise<EmployeePreviousSundayRecord[]> {
  const referenceDate = normalizeDate(date);

  const startDate = new Date(
    Date.UTC(2000, 0, 1),
  );

  const endDate = new Date(
    referenceDate.getTime() - 86400000,
  );

  if (endDate < startDate) {
    return [];
  }

  const schedules = await findRelevantSchedules(
    startDate,
    endDate,
  );

  const consolidated = consolidateAssignments(
    schedules,
    startDate,
    endDate,
  );

  const latestByEmployee = new Map<
    string,
    EmployeePreviousSundayRecord
  >();

  const sundays = consolidated
    .filter(
      (item) =>
        item.assignment.date.getUTCDay() === 0,
    )
    .sort(
      (a, b) =>
        b.assignment.date.getTime() -
        a.assignment.date.getTime(),
    );

  for (const item of sundays) {
    const employeeId = item.assignment.employeeId;

    if (latestByEmployee.has(employeeId)) {
      continue;
    }

    latestByEmployee.set(employeeId, {
      employeeId,
      employeeName: item.assignment.employee.name,
      date: formatDate(item.assignment.date),
      isWorking: item.assignment.isWorking,
      scheduleId: item.schedule.id,
      scheduleVersion: item.schedule.version,
    });
  }

  return [...latestByEmployee.values()];
}

// =====================================================
// ATUALIZAR STATUS
// =====================================================

export async function updateScheduleStatus(
  scheduleId: string,
  status: ScheduleStatus,
) {
  const storeId = requireCurrentStoreId();
  const result = await prisma.schedule.updateMany({
    where: { id: scheduleId, storeId },
    data: {
      status,
      publishedAt: status === "PUBLISHED" ? new Date() : undefined,
    },
  });

  if (result.count === 0) {
    throw new Error("Escala não encontrada para esta loja.");
  }

  return findScheduleById(scheduleId);
}

// =====================================================
// ARQUIVAR ESCALA
// =====================================================

export async function archiveSchedule(
  scheduleId: string,
) {
  const storeId = requireCurrentStoreId();
  const result = await prisma.schedule.updateMany({
    where: { id: scheduleId, storeId },
    data: { status: "ARCHIVED" },
  });

  if (result.count === 0) {
    throw new Error("Escala não encontrada para esta loja.");
  }

  return findScheduleById(scheduleId);
}

// =====================================================
// LISTAR PENDÊNCIAS
// =====================================================

export async function findSchedulePendings(
  scheduleId: string,
) {
  const storeId = requireCurrentStoreId();
  return prisma.schedulePending.findMany({
    where: {
      scheduleId,
      schedule: { storeId },
    },

    include: {
      employee: true,
    },

    orderBy: {
      createdAt: "asc",
    },
  });
}

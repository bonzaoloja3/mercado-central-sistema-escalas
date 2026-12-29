/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de consulta, persistência, edição e controle de escalas.
- As validações deste módulo se aplicam ao fluxo de edição/armazenamento e não devem ser confundidas automaticamente com regras usadas na geração inicial.
- Regras de edição podem revalidar folgas, domingos, cobertura, staffing e horários; observar se cada ocorrência gera erro, pendência ou bloqueio de confirmação.
*/


import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { getCurrentStoreId } from "../../shared/tenant-context.js";

export type EditableShift = "OPENING" | "CLOSING" | "SUNDAY";

export interface ScheduleAssignmentEdit {
  employeeId: string;
  date: string;
  isWorking: boolean;
  shift: EditableShift | null;
  startMinute: number | null;
  endMinute: number | null;
  breakStartMinute: number | null;
  breakEndMinute: number | null;
  lunchBreakMinutes: number | null;
  isCoverage: boolean;
}

export interface ScheduleEditPending {
  employeeId?: string | null;
  date?: string | Date | null;
  code: string;
  message: string;
}

export interface SaveScheduleEditsInput {
  scheduleId: string;
  assignments: ScheduleAssignmentEdit[];
  affectedDates: string[];
  pendings?: ScheduleEditPending[];
  generationSnapshot: Prisma.InputJsonValue;
}

// =====================================================
// NORMALIZAÇÃO DE DATAS
// =====================================================

function dateKey(value: string | Date): string {
  const date =
    value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Data inválida: ${value}.`);
  }

  return date.toISOString().slice(0, 10);
}

function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`Data inválida: ${value}.`);
  }

  const [year, month, day] = value.split("-").map(Number);

  const date = new Date(
    Date.UTC(year, month - 1, day),
  );

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`Data inválida: ${value}.`);
  }

  return date;
}

// =====================================================
// VALIDAÇÃO DAS ATRIBUIÇÕES
// =====================================================

function validateAssignment(
  item: ScheduleAssignmentEdit,
) {
  parseDate(item.date);

  if (!item.employeeId) {
    throw new Error("Funcionário não informado.");
  }

  if (!item.isWorking) {
    if (
      item.shift !== null ||
      item.startMinute !== null ||
      item.endMinute !== null ||
      item.breakStartMinute !== null ||
      item.breakEndMinute !== null ||
      item.lunchBreakMinutes !== null ||
      item.isCoverage
    ) {
      throw new Error(
        `A atribuição de folga de ${item.employeeId} em ${item.date} contém dados de trabalho.`,
      );
    }

    return;
  }

  if (
    !item.shift ||
    item.startMinute === null ||
    item.endMinute === null
  ) {
    throw new Error(
      `A atribuição de ${item.employeeId} em ${item.date} está incompleta.`,
    );
  }

  if (
    !Number.isInteger(item.startMinute) ||
    !Number.isInteger(item.endMinute) ||
    item.startMinute < 0 ||
    item.endMinute > 1439 ||
    item.startMinute >= item.endMinute
  ) {
    throw new Error(
      `Horário inválido para ${item.employeeId} em ${item.date}.`,
    );
  }

  for (const value of [
    item.breakStartMinute,
    item.breakEndMinute,
  ]) {
    if (
      value !== null &&
      (!Number.isInteger(value) ||
        value < 0 ||
        value > 1439)
    ) {
      throw new Error("Horário de intervalo inválido.");
    }
  }

  if (
    (item.breakStartMinute === null) !==
    (item.breakEndMinute === null)
  ) {
    throw new Error("Intervalo incompleto.");
  }

  if (
    item.breakStartMinute !== null &&
    item.breakEndMinute !== null &&
    item.breakStartMinute >= item.breakEndMinute
  ) {
    throw new Error("Intervalo com horários inválidos.");
  }
}

// =====================================================
// CONSULTA DA ESCALA PARA EDIÇÃO
// =====================================================

export async function findScheduleForEditing(
  scheduleId: string,
) {
  const storeId = getCurrentStoreId();
  if (!storeId) throw new Error("Loja não identificada na sessão.");
  const schedule = await prisma.schedule.findFirst({
    where: { id: scheduleId, storeId },
    include: {
      assignments: {
        include: {
          employee: {
            include: {
              dateOffRules: true,
              coveragesGiven: true,
              coveragesReceived: true,
              conflictsInitiated: true,
              conflictsReceived: true,
            },
          },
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
      },
    },
  });

  if (!schedule) {
    throw new Error("Escala não encontrada.");
  }

  if (schedule.status !== "GENERATED") {
    throw new Error(
      "Somente escalas geradas podem ser editadas.",
    );
  }

  if (!schedule.generationSnapshot) {
    throw new Error(
      "A escala não possui snapshot. Não é seguro realizar a edição.",
    );
  }

  return schedule;
}

// =====================================================
// GRAVAÇÃO ATÔMICA
// =====================================================

export async function saveScheduleEdits(
  input: SaveScheduleEditsInput,
) {
  if (!input.assignments.length) {
    throw new Error("Nenhuma alteração informada.");
  }

  if (!input.affectedDates.length) {
    throw new Error("Nenhuma data afetada informada.");
  }

  // Normaliza todas as datas para AAAA-MM-DD.
  const dates = [
    ...new Set(
      input.affectedDates.map((date) => dateKey(date)),
    ),
  ];

  const dateSet = new Set(dates);
  const assignmentKeys = new Set<string>();

  // ---------------------------------------------------
  // VALIDAR ATRIBUIÇÕES
  // ---------------------------------------------------

  for (const item of input.assignments) {
    validateAssignment(item);

    const normalizedDate = dateKey(item.date);

    if (!dateSet.has(normalizedDate)) {
      throw new Error(
        `A data ${normalizedDate} não foi declarada como afetada.`,
      );
    }

    const key = `${item.employeeId}:${normalizedDate}`;

    if (assignmentKeys.has(key)) {
      throw new Error(
        `Atribuição duplicada: ${key}.`,
      );
    }

    assignmentKeys.add(key);
  }

  // ---------------------------------------------------
  // VALIDAR PENDÊNCIAS
  // ---------------------------------------------------

  for (const pending of input.pendings ?? []) {
    if (!pending.code.startsWith("EDIT_")) {
      throw new Error(
        `Código de pendência inválido: ${pending.code}.`,
      );
    }

    if (pending.date !== null && pending.date !== undefined) {
      const normalizedPendingDate = dateKey(
        pending.date,
      );

      if (!dateSet.has(normalizedPendingDate)) {
        throw new Error(
          `Pendência fora das datas afetadas: ${normalizedPendingDate}.`,
        );
      }
    }
  }

  // ===================================================
  // TRANSAÇÃO ATÔMICA
  // ===================================================

  return prisma.$transaction(
    async (tx) => {
      const storeId = getCurrentStoreId();
      if (!storeId) throw new Error("Loja não identificada na sessão.");

      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM schedules
        WHERE id = ${input.scheduleId}::uuid
          AND store_id = ${storeId}::uuid
        FOR UPDATE
      `;

      if (lockedRows.length === 0) {
        throw new Error("Escala não encontrada para esta loja.");
      }

      const schedule = await tx.schedule.findUnique({
        where: { id: input.scheduleId },
        select: {
          id: true,
          status: true,
          periodStart: true,
          periodEnd: true,
        },
      });

      if (!schedule) {
        throw new Error("Escala não encontrada.");
      }

      if (schedule.status !== "GENERATED") {
        throw new Error(
          "A escala deixou de estar disponível para edição.",
        );
      }

      const start = dateKey(schedule.periodStart);
      const end = dateKey(schedule.periodEnd);

      for (const date of dates) {
        if (date < start || date > end) {
          throw new Error(
            `A data ${date} está fora do período da escala.`,
          );
        }
      }

      // -------------------------------------------------
      // VALIDAR FUNCIONÁRIOS
      // -------------------------------------------------

      const employees = await tx.employee.findMany({
        where: {
          storeId,
          id: {
            in: [
              ...new Set(
                input.assignments.map(
                  (assignment) => assignment.employeeId,
                ),
              ),
            ],
          },
        },
        select: {
          id: true,
        },
      });

      const employeeIds = new Set(
        employees.map((employee) => employee.id),
      );

      for (const item of input.assignments) {
        if (!employeeIds.has(item.employeeId)) {
          throw new Error(
            `Funcionário ${item.employeeId} não encontrado.`,
          );
        }
      }

      // -------------------------------------------------
      // ATUALIZAR ATRIBUIÇÕES MODIFICADAS
      // -------------------------------------------------

      let updatedAssignments = 0;

      for (const item of input.assignments) {
        await tx.scheduleAssignment.upsert({
          where: {
            scheduleId_employeeId_date: {
              scheduleId: input.scheduleId,
              employeeId: item.employeeId,
              date: parseDate(dateKey(item.date)),
            },
          },
          update: {
            isWorking: item.isWorking,
            shift: item.shift,
            startMinute: item.startMinute,
            endMinute: item.endMinute,
            breakStartMinute: item.breakStartMinute,
            breakEndMinute: item.breakEndMinute,
            lunchBreakMinutes: item.lunchBreakMinutes,
            isCoverage: item.isCoverage,
          },
          create: {
            scheduleId: input.scheduleId,
            employeeId: item.employeeId,
            date: parseDate(dateKey(item.date)),
            isWorking: item.isWorking,
            shift: item.shift,
            startMinute: item.startMinute,
            endMinute: item.endMinute,
            breakStartMinute: item.breakStartMinute,
            breakEndMinute: item.breakEndMinute,
            lunchBreakMinutes: item.lunchBreakMinutes,
            isCoverage: item.isCoverage,
          },
        });
        updatedAssignments += 1;
      }

      // -------------------------------------------------
      // REMOVER PENDÊNCIAS ANTIGAS DE EDIÇÃO
      // SOMENTE NAS DATAS AFETADAS
      // -------------------------------------------------

      await tx.schedulePending.deleteMany({
        where: {
          scheduleId: input.scheduleId,
          code: {
            startsWith: "EDIT_",
          },
          date: {
            in: dates.map(parseDate),
          },
        },
      });

      // -------------------------------------------------
      // CRIAR NOVAS PENDÊNCIAS
      // -------------------------------------------------

      const pendings = (
        input.pendings ?? []
      ).map((item) => ({
        scheduleId: input.scheduleId,
        employeeId: item.employeeId ?? null,

        date:
          item.date !== null &&
          item.date !== undefined
            ? parseDate(dateKey(item.date))
            : null,

        code: item.code,
        message: item.message,
      }));

      if (pendings.length > 0) {
        await tx.schedulePending.createMany({
          data: pendings,
        });
      }

      // -------------------------------------------------
      // ATUALIZAR SNAPSHOT
      // -------------------------------------------------

      await tx.schedule.update({
        where: {
          id: input.scheduleId,
        },
        data: {
          generationSnapshot:
            input.generationSnapshot,
        },
      });

      return {
        scheduleId: input.scheduleId,
        updatedAssignments,
        updatedPendings: pendings.length,
      };
    },
    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 10000,
      timeout: 30000,
    },
  );
}

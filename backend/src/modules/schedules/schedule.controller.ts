/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de consulta, persistência, edição e controle de escalas.
- As validações deste módulo se aplicam ao fluxo de edição/armazenamento e não devem ser confundidas automaticamente com regras usadas na geração inicial.
- Regras de edição podem revalidar folgas, domingos, cobertura, staffing e horários; observar se cada ocorrência gera erro, pendência ou bloqueio de confirmação.
*/


import type {
  Request,
  Response,
  NextFunction,
} from "express";

import {
  generateMonthlySchedule,
} from "../../rules-engine/schedule-generator.service.js";

import {
  findLatestSchedule,
  findScheduleByMonthYear,
} from "./schedule.repository.js";

import {
  previewScheduleEdit,
  confirmScheduleEdit,
} from "./schedule-edit.service.js";
import { addEmployeeToSchedule } from "./schedule-add-employee.service.js";

function sendStoredSchedule(
  res: Response,
  schedule: Awaited<ReturnType<typeof findLatestSchedule>>,
): boolean {
  if (!schedule) return false;

  const snapshot = schedule.generationSnapshot;

  if (
    !snapshot ||
    typeof snapshot !== "object" ||
    Array.isArray(snapshot)
  ) {
    res.status(422).json({
      success: false,
      saved: true,
      scheduleId: schedule.id,
      version: schedule.version,
      status: schedule.status,
      message:
        "A escala foi encontrada, mas não possui um snapshot válido para recuperação.",
    });
    return true;
  }

  const data = snapshot as {
    month?: number;
    year?: number;
    periodStart?: string;
    periodEnd?: string;
    weeks?: unknown[];
    monthlySundays?: Array<{
      month: number;
      year: number;
      sundayDates: string[];
      assignments: unknown[];
    }>;
    errors?: string[];
    pending?: string[];
  };

  const monthlySundays = data.monthlySundays ?? [];
  const selectedMonth = monthlySundays.find(
    (item) =>
      item.month === data.month &&
      item.year === data.year,
  );

  res.status(200).json({
    success: true,
    saved: true,
    scheduleId: schedule.id,
    version: schedule.version,
    status: schedule.status,
    month: data.month,
    year: data.year,
    periodStart: data.periodStart,
    periodEnd: data.periodEnd,
    generatedAt: schedule.generatedAt,
    publishedAt: schedule.publishedAt,
    sundayDates: selectedMonth?.sundayDates ?? [],
    sundays: selectedMonth?.assignments ?? [],
    monthlySundays,
    weeks: data.weeks ?? [],
    errors: data.errors ?? [],
    pending: data.pending ?? [],
  });

  return true;
}

// =====================================================
// GERAR ESCALA
// =====================================================

export async function generateSchedule(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const month = Number(req.body.month);
    const year = Number(req.body.year);

    if (
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12 ||
      !Number.isInteger(year) ||
      year < 2000
    ) {
      res.status(400).json({
        success: false,
        errors: [
          "Informe um mês e um ano válidos.",
        ],
      });

      return;
    }

    // Por padrão, uma chamada de geração recupera a escala existente.
    // A geração de uma nova versão só acontece quando o usuário solicita
    // explicitamente forceNewVersion=true.
    const forceNewVersion = req.body.forceNewVersion === true;

    if (!forceNewVersion) {
      const existingSchedule = await findScheduleByMonthYear(
        month,
        year,
      );

      if (sendStoredSchedule(res, existingSchedule)) {
        return;
      }
    }

    const result = await generateMonthlySchedule(
      month,
      year,
    );

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

// =====================================================
// BUSCAR ÚLTIMA ESCALA SALVA
// =====================================================

export async function getLatestSchedule(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const schedule = await findLatestSchedule();

    if (!sendStoredSchedule(res, schedule)) {
      res.status(404).json({
        success: false,
        saved: false,
        message: "Nenhuma escala salva foi encontrada.",
      });
    }
  } catch (error) {
    next(error);
  }
}

// =====================================================
// BUSCAR ESCALA POR MÊS E ANO
// =====================================================

export async function getScheduleByPeriod(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const month = Number(req.query.month);
    const year = Number(req.query.year);

    if (
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12 ||
      !Number.isInteger(year) ||
      year < 2000
    ) {
      res.status(400).json({
        success: false,
        saved: false,
        message: "Informe um mês e um ano válidos.",
      });
      return;
    }

    const schedule = await findScheduleByMonthYear(
      month,
      year,
    );

    if (!sendStoredSchedule(res, schedule)) {
      res.status(404).json({
        success: false,
        saved: false,
        message: "Não existe uma escala armazenada para esse mês.",
      });
    }
  } catch (error) {
    next(error);
  }
}

// =====================================================
// PRÉVIA DA EDIÇÃO DE FOLGA
// =====================================================

export async function previewEditSchedule(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const scheduleId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id;

    const {
      employeeId,
      date,
      mode,
      otherEmployeeId,
      otherDate,
      targetDate,
      manualShift,
      reorganizeShifts,
      ignoreRules,
    } = req.body;

    if (!scheduleId) {
      res.status(400).json({
        success: false,
        message: "ID da escala não informado.",
      });

      return;
    }

    if (!employeeId || !date || !mode) {
      res.status(400).json({
        success: false,
        message:
          "Informe o funcionário, a data e o tipo de alteração.",
      });

      return;
    }

    const validModes = [
      "SWAP_EMPLOYEES",
      "MOVE_OWN_DAY_OFF",
      "SWAP_MONTHLY_SUNDAYS",
      "CHANGE_SHIFT",
    ];

    if (!validModes.includes(mode)) {
      res.status(400).json({
        success: false,
        message: "Tipo de alteração inválido.",
      });

      return;
    }

    if (
      mode === "CHANGE_SHIFT" &&
      manualShift !== "OPENING" &&
      manualShift !== "CLOSING"
    ) {
      res.status(400).json({
        success: false,
        message: "Selecione o turno de abertura ou fechamento.",
      });
      return;
    }

    if (
      mode === "SWAP_EMPLOYEES" &&
      (!otherEmployeeId || !otherDate)
    ) {
      res.status(400).json({
        success: false,
        message:
          "Selecione o funcionário e a folga que deseja trocar.",
      });

      return;
    }

    const result = await previewScheduleEdit({
      scheduleId,
      employeeId,
      date,
      mode,
      otherEmployeeId,
      otherDate,
      targetDate,
      manualShift,
      reorganizeShifts:
        reorganizeShifts === true,
      ignoreRules: ignoreRules === true,
    });

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    next(error);
  }
}

// =====================================================
// CONFIRMAR E SALVAR EDIÇÃO
// =====================================================

export async function confirmEditSchedule(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const scheduleId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id;

    const {
      employeeId,
      date,
      mode,
      otherEmployeeId,
      otherDate,
      targetDate,
      manualShift,
      reorganizeShifts,
      ignoreRules,
    } = req.body;

    if (!scheduleId) {
      res.status(400).json({
        success: false,
        message: "ID da escala não informado.",
      });

      return;
    }

    if (!employeeId || !date || !mode) {
      res.status(400).json({
        success: false,
        message:
          "Informe o funcionário, a data e o tipo de alteração.",
      });

      return;
    }

    const validModes = [
      "SWAP_EMPLOYEES",
      "MOVE_OWN_DAY_OFF",
      "SWAP_MONTHLY_SUNDAYS",
      "CHANGE_SHIFT",
    ];

    if (!validModes.includes(mode)) {
      res.status(400).json({
        success: false,
        message: "Tipo de alteração inválido.",
      });

      return;
    }

    if (
      mode === "CHANGE_SHIFT" &&
      manualShift !== "OPENING" &&
      manualShift !== "CLOSING"
    ) {
      res.status(400).json({
        success: false,
        message: "Selecione o turno de abertura ou fechamento.",
      });
      return;
    }

    if (
      mode === "SWAP_EMPLOYEES" &&
      (!otherEmployeeId || !otherDate)
    ) {
      res.status(400).json({
        success: false,
        saved: false,
        message:
          "Selecione o funcionário e a folga que deseja trocar.",
      });

      return;
    }

    const result = await confirmScheduleEdit({
      scheduleId,
      employeeId,
      date,
      mode,
      otherEmployeeId,
      otherDate,
      targetDate,
      manualShift,
      reorganizeShifts:
        reorganizeShifts === true,
      ignoreRules: ignoreRules === true,
    });

    if (!result.saved) {
      res.status(409).json({
        success: false,
        saved: false,
        requiresConfirmation: true,
        message:
          "A alteração possui regras não atendidas. Confirme se deseja continuar mesmo assim.",
        issues: result.issues,
      });

      return;
    }

    res.status(200).json({
      success: true,
      saved: true,
      message:
        "Alteração de folga salva com sucesso.",
      affectedDates: result.affectedDates,
      issues: result.issues,
    });
  } catch (error) {
    next(error);
  }
}


// =====================================================
// INCLUIR FUNCIONÁRIO EM ESCALA JÁ GERADA
// =====================================================

export async function addEmployeeToExistingSchedule(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const scheduleId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const { employeeId, startDate } = req.body;
    if (!scheduleId || !employeeId || !startDate) {
      res.status(400).json({
        saved: false,
        message: "Informe a escala, o funcionário e a data de entrada.",
      });
      return;
    }
    const result = await addEmployeeToSchedule({ scheduleId, employeeId, startDate });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Carrega funcionários e relações do banco e encaminha os dados ao gerador mensal de domingos.
- As condições de domingo são aplicadas pelo monthly-sundays.generator.ts; este serviço faz a preparação dos dados.
*/


import { employeeRepository } from "../../modules/employees/employee.repository.js";

import {
  generateMonthlySundays,
  type MonthlySundayEmployee,
  type MonthlySundayCoverageRelation,
} from "./monthly-sundays.generator.js";

export async function generateMonthlySundaysFromDatabase(
  month: number,
  year: number,
) {
  if (
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12 ||
    !Number.isInteger(year) ||
    year < 2000
  ) {
    return {
      success: false,
      assignments: [],
      errors: ["Informe um mês e um ano válidos."],
      sundayDates: [],
    };
  }

  // Identifica os domingos do mês.
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const sundayDates: string[] = [];

  for (let day = 1; day <= lastDay; day++) {
    const date = new Date(Date.UTC(year, month - 1, day));

    if (date.getUTCDay() === 0) {
      sundayDates.push(
        `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      );
    }
  }

  // Consulta os funcionários e suas relações de cobertura.
  const registeredEmployees = await employeeRepository.list();

  const activeEmployees = registeredEmployees.filter(
    (employee) => employee.active,
  );

  const employees: MonthlySundayEmployee[] = activeEmployees.map(
    (employee) => ({
      employeeId: employee.id,
      employeeName: employee.name,
      gender:
        employee.gender === "MAN" || employee.gender === "WOMAN"
          ? employee.gender
          : null,
      worksSunday: employee.worksSunday,
    }),
  );

  if (employees.length === 0) {
    return {
      success: false,
      assignments: [],
      errors: ["Não existem funcionários ativos cadastrados."],
      sundayDates,
    };
  }

  // Monta as relações de cobertura cadastradas.
  // coveringEmployeeId = quem cobre.
  // coveredEmployeeId = quem recebe a cobertura.
  const activeEmployeeIds = new Set(
    activeEmployees.map((employee) => employee.id),
  );

  const coverageRelations: MonthlySundayCoverageRelation[] =
    activeEmployees.flatMap((employee) =>
      employee.coveragesGiven
        .filter((coverage) =>
          activeEmployeeIds.has(coverage.coveredEmployeeId),
        )
        .map((coverage) => ({
          coveringEmployeeId: employee.id,
          coveredEmployeeId: coverage.coveredEmployeeId,
        })),
    );

  // Gera a distribuição mensal com os dados reais.
  const result = generateMonthlySundays(
    employees,
    sundayDates.length,
    coverageRelations,
  );

  return {
    ...result,
    sundayDates,
  };
}

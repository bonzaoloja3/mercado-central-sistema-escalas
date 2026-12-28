/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Valida relações de cobertura entre funcionários e compatibilidade das folgas.
- CONDICIONAL: só se aplica aos pares cadastrados como cobertura.
- O resultado é uma validação; a geração semanal/mensal decide se a violação vira penalidade, pendência ou falha.
*/


import type { Weekday } from "../days-off/weekly-days-off.rules.js";

export interface EmployeeCoverageAssignment {
  employeeId: string;
  employeeName: string;
  day: Weekday;
  isOff: boolean;
}

export interface EmployeeCoverageRelation {
  coveringEmployeeId: string;
  coveredEmployeeId: string;
}

export interface CoverageValidationResult {
  valid: boolean;
  ruleCode: string;
  message: string;
  preferredCoverEmployeeId?: string;
}

export function validateEmployeeCoverage(
  assignments: EmployeeCoverageAssignment[],
  coverageRelations: EmployeeCoverageRelation[],
): CoverageValidationResult[] {
  const results: CoverageValidationResult[] = [];

  const days = [...new Set(assignments.map((item) => item.day))];

  for (const day of days) {
    const dailyAssignments = assignments.filter(
      (item) => item.day === day,
    );

    const employeesOff = dailyAssignments.filter(
      (item) => item.isOff,
    );

    for (const employee of employeesOff) {
      const possibleCoverages = coverageRelations.filter(
        (relation) =>
          relation.coveredEmployeeId === employee.employeeId,
      );

      // Não possuir substituto cadastrado não invalida a escala.
      if (possibleCoverages.length === 0) {
        results.push({
          valid: true,
          ruleCode: `COVERAGE-${employee.employeeId}-${day}`,
          message: `${employee.employeeName}: nenhum substituto cadastrado. Sem restrição de cobertura.`,
        });

        continue;
      }

      const availableCover = possibleCoverages.find((relation) => {
        const coveringEmployee = dailyAssignments.find(
          (assignment) =>
            assignment.employeeId === relation.coveringEmployeeId,
        );

        return coveringEmployee && !coveringEmployee.isOff;
      });

      if (!availableCover) {
        results.push({
          valid: true,
          ruleCode: `COVERAGE-${employee.employeeId}-${day}`,
          message: `${employee.employeeName}: possui substituto cadastrado, mas nenhum está disponível em ${day}.`,
        });

        continue;
      }

      const coverEmployee = dailyAssignments.find(
        (assignment) =>
          assignment.employeeId === availableCover.coveringEmployeeId,
      );

      results.push({
        valid: true,
        ruleCode: `COVERAGE-${employee.employeeId}-${day}`,
        message: `${employee.employeeName}: substituto disponível: ${coverEmployee?.employeeName}.`,
        preferredCoverEmployeeId: availableCover.coveringEmployeeId,
      });
    }
  }

  return results;
}

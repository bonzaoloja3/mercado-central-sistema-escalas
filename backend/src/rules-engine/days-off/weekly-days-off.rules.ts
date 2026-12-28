/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Valida a quantidade de folgas semanais de acordo com o regime SIX_BY_ONE ou FIVE_BY_TWO e considera se o funcionário trabalha no domingo.
- É uma função de validação; não realiza a distribuição nem decide sozinha se a geração será salva.
- A consequência de valid=false depende do chamador, que pode converter o resultado em erro ou pendência.
*/


export type Weekday =
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY"
  | "SUNDAY";

export type EmployeeWorkRegime = "SIX_BY_ONE" | "FIVE_BY_TWO";

export interface WeeklyDaysOffInput {
  worksSunday: boolean;
  workRegime: EmployeeWorkRegime;
  daysOff: Weekday[];
}

export interface WeeklyDaysOffResult {
  valid: boolean;
  expectedDaysOff: number;
  actualDaysOff: number;
  message: string;
}

export function validateWeeklyDaysOff({
  worksSunday,
  workRegime,
  daysOff,
}: WeeklyDaysOffInput): WeeklyDaysOffResult {
  const uniqueDaysOff = [...new Set(daysOff)];

  const expectedDaysOff = workRegime === "SIX_BY_ONE" ? 1 : 2;

  if (uniqueDaysOff.length !== daysOff.length) {
    return {
      valid: false,
      expectedDaysOff,
      actualDaysOff: uniqueDaysOff.length,
      message: "Existem dias de folga duplicados na semana.",
    };
  }

  if (uniqueDaysOff.length !== expectedDaysOff) {
    return {
      valid: false,
      expectedDaysOff,
      actualDaysOff: uniqueDaysOff.length,
      message: `O regime ${workRegime} exige ${expectedDaysOff} folga(s) por semana.`,
    };
  }

  const hasSundayOff = uniqueDaysOff.includes("SUNDAY");

  if (worksSunday && hasSundayOff) {
    return {
      valid: false,
      expectedDaysOff,
      actualDaysOff: uniqueDaysOff.length,
      message: "O funcionário está marcado para trabalhar no domingo, mas também está de folga nesse dia.",
    };
  }

  if (!worksSunday && !hasSundayOff) {
    return {
      valid: false,
      expectedDaysOff,
      actualDaysOff: uniqueDaysOff.length,
      message: "O funcionário não trabalha no domingo, portanto esse dia deve constar como folga.",
    };
  }

  return {
    valid: true,
    expectedDaysOff,
    actualDaysOff: uniqueDaysOff.length,
    message: `Regime ${workRegime}: quantidade de folgas semanais cumprida.`,
  };
}

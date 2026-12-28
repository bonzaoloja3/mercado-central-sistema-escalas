/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Valida a regra mensal de domingos por funcionário.
- CONDICIONAL: quem não trabalha aos domingos deve ter zero domingos escalados; homens que trabalham aos domingos devem folgar exatamente um domingo; mulheres devem alternar trabalho/folga, inclusive em relação ao histórico anterior quando informado.
- É validação pura; não define por si só se o resultado vira erro ou pendência na geração.
*/


export type SundayGender = "MAN" | "WOMAN";

export interface MonthlySundayInput {
  employeeName: string;
  gender: SundayGender;
  worksSunday: boolean;
  // true = trabalha; false = folga.
  sundaySchedule: boolean[];

  // Último domingo aberto anterior ao período.
  // undefined = não existe histórico.
  previousSundayWork?: boolean;
}

export interface MonthlySundayResult {
  valid: boolean;
  message: string;
  sundaysWorked: number;
  sundaysOff: number;
}

export function validateMonthlySundays({
  employeeName,
  gender,
  worksSunday,
  sundaySchedule,
  previousSundayWork,
}: MonthlySundayInput): MonthlySundayResult {
  const sundaysWorked = sundaySchedule.filter(Boolean).length;
  const sundaysOff = sundaySchedule.length - sundaysWorked;

  if (!worksSunday) {
    const valid = sundaysWorked === 0;

    return {
      valid,
      sundaysWorked,
      sundaysOff,
      message: valid
        ? `${employeeName}: funcionário não trabalha aos domingos.`
        : `${employeeName}: funcionário cadastrado para não trabalhar aos domingos, mas foi escalado.`,
    };
  }

  if (sundaySchedule.length === 0) {
    return {
      valid: false,
      sundaysWorked: 0,
      sundaysOff: 0,
      message: `${employeeName}: nenhum domingo foi informado para o mês.`,
    };
  }

  if (gender === "MAN") {
    const valid = sundaysOff === 1;

    return {
      valid,
      sundaysWorked,
      sundaysOff,
      message: valid
        ? `${employeeName}: regra mensal de domingo cumprida.`
        : `${employeeName}: deve folgar exatamente um domingo no mês.`,
    };
  }

  let previous = previousSundayWork;

  for (const works of sundaySchedule) {
    if (previous !== undefined && works === previous) {
      return {
        valid: false,
        sundaysWorked,
        sundaysOff,
        message:
          `${employeeName}: os domingos precisam ser alternados entre trabalho e folga, inclusive em relação ao histórico anterior.`,
      };
    }

    previous = works;
  }

  return {
    valid: true,
    sundaysWorked,
    sundaysOff,
    message: `${employeeName}: alternância de domingos cumprida.`,
  };
}

import { useEffect, useMemo, useState } from "react";
import { jsPDF } from "jspdf";
import { employeesService } from "../services/employees.service";
import type { Employee } from "../types/employee";


import {
  scheduleService,
  type MonthlySchedule,
  type ScheduleWeek,
  type DailyShift,
  type Weekday,
  type ScheduleEditMode,
  type ScheduleEditRequest,
  type ScheduleEditPreview,
} from "../services/schedule.service";

async function sharePdf(
  pdf: jsPDF,
  filename: string,
  title: string,
  message: string,
) {
  const blob = pdf.output("blob");
  const file = new File([blob], filename, { type: "application/pdf" });

  try {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({
        files: [file],
        title,
        text: message,
      });
      return;
    }

    pdf.save(filename);
    window.alert(
      "Este navegador não permite compartilhar arquivos diretamente. O PDF foi baixado para você anexar no WhatsApp.",
    );
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return;
    }

    pdf.save(filename);
    window.alert(
      "Não foi possível abrir o compartilhamento. O PDF foi baixado para você anexar no WhatsApp.",
    );
  }
}

// =====================================================
// CONSTANTES
// =====================================================

const WEEKDAYS: { key: Weekday; label: string }[] = [
  { key: "MONDAY", label: "Segunda-feira" },
  { key: "TUESDAY", label: "Terça-feira" },
  { key: "WEDNESDAY", label: "Quarta-feira" },
  { key: "THURSDAY", label: "Quinta-feira" },
  { key: "FRIDAY", label: "Sexta-feira" },
  { key: "SATURDAY", label: "Sábado" },
  { key: "SUNDAY", label: "Domingo" },
];

const SHORT_WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

const MONTHS = [
  "Janeiro", "Fevereiro", "Março", "Abril",
  "Maio", "Junho", "Julho", "Agosto",
  "Setembro", "Outubro", "Novembro", "Dezembro",
];

const SHORT_MONTHS = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
];

type EmployeeRole = "CASHIER" | "OPERATIONAL" | "BOTH";

interface EditSelection {
  employeeId: string;
  employeeName: string;
  date: string;
  weekday: Weekday;
  week: ScheduleWeek;
  role: EmployeeRole | null;
}

interface EditEmployeeOption {
  employeeId: string;
  employeeName: string;
  role: EmployeeRole;
}

interface SelectedEmployee {
  employeeId: string;
  employeeName: string;
}

interface EditPreviewState extends ScheduleEditPreview {
  changes?: Array<{
    employeeId: string;
    date: string;
    isWorking: boolean;
    shift: string | null;
    startMinute: number | null;
    endMinute: number | null;
  }>;
}

interface MonthlyCalendarDay {
  date: string;
  dayNumber: number;
  weekday: Weekday;
  weekdayIndex: number;
  weekdayLabel: string;
  week: ScheduleWeek | undefined;
  status:
    | { type: "shift"; shift: DailyShift }
    | { type: "off" }
    | { type: "empty" };
}

// =====================================================
// FORMATAÇÃO
// =====================================================

function formatDate(date: string) {
  if (!date) return "-";

  const [year, month, day] = date.slice(0, 10).split("-");

  if (!year || !month || !day) return date;

  return `${day}/${month}/${year}`;
}

function formatCalendarDate(date: string) {
  if (!date) return "-";

  const day = date.slice(8, 10);
  const month = Number(date.slice(5, 7));

  return `${day} ${SHORT_MONTHS[month - 1]}`;
}

function formatMinutes(minutes: number) {
  const safeMinutes = Math.abs(minutes);
  const hours = Math.floor(safeMinutes / 60);
  const remainingMinutes = safeMinutes % 60;

  return `${hours}h${String(remainingMinutes).padStart(2, "0")}`;
}

function formatBreak(minutes: number) {
  if (!minutes) return "Sem intervalo";
  if (minutes < 60) return `${minutes} min`;

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  return remainingMinutes
    ? `${hours}h${remainingMinutes}min`
    : `${hours}h`;
}

function getMinutesFromTime(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function formatDateFromWeek(
  week: ScheduleWeek,
  weekday: Weekday,
): string {
  const start = new Date(
    `${week.weekStart.slice(0, 10)}T00:00:00.000Z`,
  );

  const targetIndex = WEEKDAYS.findIndex(
    (item) => item.key === weekday,
  );

  const startIndex =
    start.getUTCDay() === 0
      ? 6
      : start.getUTCDay() - 1;

  const difference = targetIndex - startIndex;

  start.setUTCDate(start.getUTCDate() + difference);

  return start.toISOString().slice(0, 10);
}

function getWeekdayFromDate(date: string): Weekday {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  const index = (parsed.getUTCDay() + 6) % 7;

  return WEEKDAYS[index].key;
}

function getWeekdayIndex(date: string) {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return (parsed.getUTCDay() + 6) % 7;
}

function getDateRange(schedule: MonthlySchedule) {
  const dates = schedule.weeks.flatMap((week) =>
    WEEKDAYS.map((day) => formatDateFromWeek(week, day.key)),
  );

  const sortedDates = dates.sort();

  const start = schedule.periodStart
    ? schedule.periodStart.slice(0, 10)
    : sortedDates[0];

  const end = schedule.periodEnd
    ? schedule.periodEnd.slice(0, 10)
    : sortedDates[sortedDates.length - 1];

  return { start, end };
}


// =====================================================
// TURNOS
// =====================================================

function getShiftLabel(shift: DailyShift) {
  if (shift.shift === "OPENING") return "Abertura";
  if (shift.shift === "CLOSING") return "Fechamento";

  return "Domingo";
}

function getShiftColor(shift: DailyShift) {
  if (shift.shift === "OPENING") {
    return "bg-sky-50 text-sky-700 border-sky-200";
  }

  if (shift.shift === "CLOSING") {
    return "bg-violet-50 text-violet-700 border-violet-200";
  }

  return "bg-amber-50 text-amber-700 border-amber-200";
}

function getWeekTitle(index: number) {
  return `${index + 1}ª semana`;
}

// =====================================================
// STATUS DO FUNCIONÁRIO
// =====================================================

function getEmployeeDayStatus(
  week: ScheduleWeek,
  employeeId: string,
  day: Weekday,
) {
  const employeeSchedule = week.employeeSchedules.find(
    (item) => item.employeeId === employeeId,
  );

  const shift = employeeSchedule?.dailyShifts.find(
    (item) => item.day === day,
  );

  if (shift) {
    return { type: "shift" as const, shift };
  }

  const dayOff = week.assignments.find(
    (item) => item.employeeId === employeeId,
  );

  if (dayOff?.daysOff.includes(day)) {
    return { type: "off" as const };
  }

  return { type: "empty" as const };
}

// =====================================================
// CÉLULA DE HORÁRIO DA TABELA SEMANAL ORIGINAL
// =====================================================

function ShiftCell({
  week,
  employeeId,
  day,
  onEdit,
}: {
  week: ScheduleWeek;
  employeeId: string;
  day: Weekday;
  onEdit: () => void;
}) {
  const status = getEmployeeDayStatus(week, employeeId, day);

  if (status.type === "off") {
    return (
      <button
        type="button"
        onClick={onEdit}
        title="Clique para editar esta folga"
        className="flex min-h-[76px] w-full flex-col items-center justify-center gap-1 rounded-lg transition hover:bg-rose-50"
      >
        <span className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
          Folga
        </span>

        <span className="text-[10px] font-medium text-gray-400">
          Editar
        </span>
      </button>
    );
  }

  if (status.type === "empty") {
    return (
      <div className="flex min-h-[76px] items-center justify-center text-sm text-gray-300">
        —
      </div>
    );
  }

  const shift = status.shift;

  return (
    <button
      type="button"
      onClick={onEdit}
      title="Clique para editar esta data"
      className="flex min-h-[76px] w-full flex-col items-center justify-center gap-1 rounded-lg transition hover:bg-gray-50"
    >
      <span
        className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${getShiftColor(
          shift,
        )}`}
      >
        {getShiftLabel(shift)}
      </span>

      <span className="whitespace-nowrap text-xs font-bold text-gray-800">
        {shift.start} – {shift.end}
      </span>

      <span className="text-[10px] text-gray-500">
        Intervalo: {formatBreak(shift.breakMinutes)}
      </span>

      <span className="text-[10px] font-medium text-gray-400">
        Editar
      </span>
    </button>
  );
}

// =====================================================
// TABELA SEMANAL ORIGINAL
// =====================================================

function WeeklyScheduleTable({
  week,
  onEdit,
  onSelectEmployee,
}: {
  week: ScheduleWeek;
  onEdit: (
    employeeId: string,
    employeeName: string,
    day: Weekday,
  ) => void;
  onSelectEmployee: (
    employeeId: string,
    employeeName: string,
  ) => void;
}) {
  const employees = useMemo(() => {
    return [...week.employeeSchedules].sort((a, b) =>
      a.employeeName.localeCompare(b.employeeName, "pt-BR"),
    );
  }, [week.employeeSchedules]);

  function createWeeklyPdf() {
    const pdf = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 10;
    const contentWidth = pageWidth - margin * 2;
    const headerHeight = 27;
    const footerY = pageHeight - 6;
    const nameWidth = 43;
    const totalWidth = 24;
    const dayWidth = (contentWidth - nameWidth - totalWidth) / 7;
    const rowHeight = 18;
    const tableHeaderHeight = 9;
    const rowsPerPage = Math.max(
      1,
      Math.floor((pageHeight - 27 - tableHeaderHeight - 17) / rowHeight),
    );

    const drawPageHeader = (pageNumber: number, totalPages: number) => {
      pdf.setFillColor(16, 185, 129);
      pdf.rect(0, 0, pageWidth, headerHeight, "F");

      pdf.setTextColor(255, 255, 255);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(16);
      pdf.text("MERCADO CENTRAL", margin, 11);

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      pdf.text("Escala semanal de trabalho", margin, 18);

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(12);
      pdf.text(
        `${formatDate(week.weekStart)} até ${formatDate(week.weekEnd)}`,
        pageWidth - margin,
        13,
        { align: "right" },
      );

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.text(
        `Página ${pageNumber} de ${totalPages}`,
        pageWidth - margin,
        20,
        { align: "right" },
      );
    };

    const drawTableHeader = (y: number) => {
      let x = margin;
      const headers = [
        { label: "Funcionário", width: nameWidth, align: "left" as const },
        ...SHORT_WEEKDAYS.map((label, index) => {
          const date = formatDateFromWeek(week, WEEKDAYS[index].key);
          return {
            label: `${label} ${date.slice(8, 10)}/${date.slice(5, 7)}`,
            width: dayWidth,
            align: "center" as const,
          };
        }),
        { label: "Total", width: totalWidth, align: "center" as const },
      ];

      headers.forEach((header) => {
        pdf.setFillColor(241, 245, 249);
        pdf.setDrawColor(226, 232, 240);
        pdf.rect(x, y, header.width, tableHeaderHeight, "FD");
        pdf.setTextColor(71, 85, 105);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(7.5);
        pdf.text(
          header.label,
          header.align === "left" ? x + 2 : x + header.width / 2,
          y + 5.8,
          { align: header.align },
        );
        x += header.width;
      });
    };

    const totalPages = Math.max(1, Math.ceil(employees.length / rowsPerPage));

    for (let page = 0; page < totalPages; page++) {
      if (page > 0) pdf.addPage();

      drawPageHeader(page + 1, totalPages);
      let y = 33;
      drawTableHeader(y);
      y += tableHeaderHeight;

      const pageEmployees = employees.slice(
        page * rowsPerPage,
        (page + 1) * rowsPerPage,
      );

      pageEmployees.forEach((employee) => {
        let x = margin;
        const actual = employee.actualWeeklyMinutes;
        const expected = employee.expectedWeeklyMinutes;
        const difference = employee.differenceMinutes;

        // Nome e meta semanal
        pdf.setFillColor(255, 255, 255);
        pdf.setDrawColor(226, 232, 240);
        pdf.rect(x, y, nameWidth, rowHeight, "FD");
        pdf.setTextColor(31, 41, 55);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(8);
        const nameLines = pdf.splitTextToSize(employee.employeeName, nameWidth - 4);
        pdf.text(nameLines.slice(0, 2), x + 2, y + 6);
        pdf.setTextColor(100, 116, 139);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(6.5);
        pdf.text(`Meta: ${formatMinutes(expected)}`, x + 2, y + 14.5);
        x += nameWidth;

        WEEKDAYS.forEach((day) => {
          const status = getEmployeeDayStatus(week, employee.employeeId, day.key);
          pdf.setDrawColor(226, 232, 240);

          if (status.type === "off") {
            pdf.setFillColor(255, 241, 242);
          } else if (status.type === "shift") {
            pdf.setFillColor(236, 253, 245);
          } else {
            pdf.setFillColor(255, 255, 255);
          }

          pdf.rect(x, y, dayWidth, rowHeight, "FD");

          if (status.type === "off") {
            pdf.setTextColor(225, 29, 72);
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(8);
            pdf.text("FOLGA", x + dayWidth / 2, y + 10, { align: "center" });
          } else if (status.type === "shift") {
            const shift = status.shift;
            pdf.setTextColor(5, 150, 105);
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(6.5);
            pdf.text(getShiftLabel(shift), x + dayWidth / 2, y + 5, {
              align: "center",
            });
            pdf.setTextColor(31, 41, 55);
            pdf.setFontSize(7.5);
            pdf.text(`${shift.start} - ${shift.end}`, x + dayWidth / 2, y + 10, {
              align: "center",
            });
            pdf.setTextColor(100, 116, 139);
            pdf.setFont("helvetica", "normal");
            pdf.setFontSize(5.8);
            pdf.text(
              `Int.: ${formatBreak(shift.breakMinutes)}`,
              x + dayWidth / 2,
              y + 15,
              { align: "center" },
            );
          } else {
            pdf.setTextColor(148, 163, 184);
            pdf.setFont("helvetica", "normal");
            pdf.setFontSize(8);
            pdf.text("—", x + dayWidth / 2, y + 10, { align: "center" });
          }

          x += dayWidth;
        });

        pdf.setFillColor(248, 250, 252);
        pdf.setDrawColor(226, 232, 240);
        pdf.rect(x, y, totalWidth, rowHeight, "FD");
        pdf.setTextColor(difference === 0 ? 5 : 225, difference === 0 ? 150 : 29, difference === 0 ? 105 : 72);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(8);
        pdf.text(formatMinutes(actual), x + totalWidth / 2, y + 7, {
          align: "center",
        });
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(6.5);
        pdf.text(
          difference === 0
            ? "Jornada OK"
            : `${difference > 0 ? "+" : "-"}${formatMinutes(difference)}`,
          x + totalWidth / 2,
          y + 13,
          { align: "center" },
        );

        y += rowHeight;
      });

      pdf.setTextColor(148, 163, 184);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7);
      pdf.text(
        "Mercado Central - Escala semanal",
        pageWidth / 2,
        footerY,
        { align: "center" },
      );
    }

    return pdf;
  }

  function handleDownloadPdf() {
    const pdf = createWeeklyPdf();
    const filename = `escala-semanal-${week.weekStart.slice(0, 10)}.pdf`;
    pdf.save(filename);
  }

  async function handleSharePdf() {
    const pdf = createWeeklyPdf();
    const filename = `escala-semanal-${week.weekStart.slice(0, 10)}.pdf`;
    await sharePdf(
      pdf,
      filename,
      "Escala semanal - Mercado Central",
      `Escala de ${formatDate(week.weekStart)} até ${formatDate(week.weekEnd)}.`,
    );
  }

  if (employees.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
        Nenhum horário foi encontrado nesta semana.
      </div>
    );
  }

  return (
    <div id="weekly-schedule-print" className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-500">
          Clique no nome de um funcionário para visualizar a escala individual.
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-gray-700"
          >
            ↓ Baixar PDF
          </button>
          <button
            type="button"
            onClick={handleSharePdf}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            ↗ Compartilhar PDF
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200">
        <p className="border-b border-gray-100 bg-gray-50 px-3 py-2 text-[11px] text-gray-500 md:hidden">
          Deslize para os lados para visualizar todos os dias da semana.
        </p>
        <table className="mobile-weekly-table w-full min-w-[900px] border-collapse text-left md:min-w-[1150px]">
          <thead>
            <tr className="bg-gray-50">
              <th className="sticky left-0 z-20 min-w-[132px] border-b border-r border-gray-200 bg-gray-50 px-2 py-3 text-[10px] font-bold uppercase tracking-wide text-gray-500 sm:min-w-[190px] sm:px-4 sm:py-4 sm:text-xs">
                Funcionário
              </th>

              {WEEKDAYS.map((day, index) => (
                <th
                  key={day.key}
                  className="min-w-[92px] border-b border-gray-200 px-1 py-3 text-center text-[10px] font-bold uppercase tracking-wide text-gray-500 sm:min-w-[120px] sm:px-2 sm:py-4 sm:text-xs"
                >
                  {SHORT_WEEKDAYS[index]} {(() => {
                    const date = formatDateFromWeek(week, day.key);
                    return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
                  })()}
                </th>
              ))}

              <th className="min-w-[76px] border-b border-l border-gray-200 px-1 py-3 text-center text-[10px] font-bold uppercase tracking-wide text-gray-500 sm:min-w-[105px] sm:px-3 sm:py-4 sm:text-xs">
                Total
              </th>
            </tr>
          </thead>

          <tbody>
            {employees.map((employee) => {
              const actual = employee.actualWeeklyMinutes;
              const expected = employee.expectedWeeklyMinutes;
              const difference = employee.differenceMinutes;
              const isValid = difference === 0;

              return (
                <tr
                  key={employee.employeeId}
                  className="border-b border-gray-100 last:border-0 hover:bg-gray-50/70"
                >
                  <td className="sticky left-0 z-10 border-r border-gray-100 bg-white px-4 py-3">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectEmployee(employee.employeeId, employee.employeeName)
                      }
                      title="Visualizar escala individual completa"
                      className="text-left font-semibold text-gray-800 transition hover:text-emerald-600 hover:underline"
                    >
                      {employee.employeeName}
                    </button>
                    <div className="mt-1 text-[11px] text-gray-400">
                      Meta: {formatMinutes(expected)}
                    </div>
                  </td>

                  {WEEKDAYS.map((day) => (
                    <td
                      key={day.key}
                      className="border-r border-gray-100 px-1 py-2 text-center last:border-r-0"
                    >
                      <ShiftCell
                        week={week}
                        employeeId={employee.employeeId}
                        day={day.key}
                        onEdit={() =>
                          onEdit(employee.employeeId, employee.employeeName, day.key)
                        }
                      />
                    </td>
                  ))}

                  <td className="border-l border-gray-100 px-3 py-3 text-center">
                    <div
                      className={`font-bold ${
                        isValid ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {formatMinutes(actual)}
                    </div>
                    <div
                      className={`mt-1 text-[10px] font-medium ${
                        isValid ? "text-emerald-600" : "text-rose-500"
                      }`}
                    >
                      {isValid
                        ? "Jornada OK"
                        : `${difference > 0 ? "+" : "-"}${formatMinutes(difference)}`}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// =====================================================
// RESUMO DA SEMANA
// =====================================================

function WeekCard({ week }: { week: ScheduleWeek }) {
  const validEmployees = week.employeeSchedules.filter(
    (employee) => employee.differenceMinutes === 0,
  ).length;

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <p className="text-xs font-medium text-gray-500">Período</p>
        <p className="mt-1 font-bold text-gray-800">
          {formatDate(week.weekStart)} – {formatDate(week.weekEnd)}
        </p>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <p className="text-xs font-medium text-gray-500">
          Jornadas dentro da meta
        </p>
        <p className="mt-1 font-bold text-gray-800">
          {validEmployees} de {week.employeeSchedules.length}
        </p>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <p className="text-xs font-medium text-gray-500">
          Validação da semana
        </p>
        <p
          className={`mt-1 font-bold ${
            week.success ? "text-emerald-600" : "text-rose-600"
          }`}
        >
          {week.success ? "Semana válida" : "Requer atenção"}
        </p>
      </div>
    </div>
  );
}

// =====================================================
// MODAL DE EDIÇÃO
// =====================================================

function ScheduleEditModal({
  selection,
  employees,
  scheduleId,
  onClose,
  onSaved,
}: {
  selection: EditSelection;
  employees: EditEmployeeOption[];
  scheduleId: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const isSunday = selection.weekday === "SUNDAY";

  const [mode, setMode] = useState<ScheduleEditMode>(
    isSunday ? "SWAP_MONTHLY_SUNDAYS" : "SWAP_EMPLOYEES",
  );

  const [otherEmployeeId, setOtherEmployeeId] = useState("");
  const [otherDate, setOtherDate] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [manualShift, setManualShift] = useState<"OPENING" | "CLOSING">("OPENING");
  const [reorganizeShifts, setReorganizeShifts] = useState(false);

  const [preview, setPreview] =
    useState<EditPreviewState | null>(null);

  const [loadingPreview, setLoadingPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const availableEmployees = useMemo(
    () =>
      employees.filter(
        (item) =>
          item.employeeId !== selection.employeeId &&
          (!selection.role || selection.role === "BOTH" || item.role === selection.role || item.role === "BOTH"),
      ),
    [employees, selection.employeeId, selection.role],
  );

  const weekDates = useMemo(
    () =>
      WEEKDAYS.map((item) => ({
        ...item,
        date: formatDateFromWeek(selection.week, item.key),
      })),
    [selection.week],
  );

  const otherEmployeeOffDates = useMemo(() => {
    if (!otherEmployeeId) return [];

    const assignment = selection.week.assignments.find(
      (item) => item.employeeId === otherEmployeeId,
    );

    if (!assignment) return [];

    return weekDates.filter((item) =>
      assignment.daysOff.includes(item.key),
    );
  }, [selection.week, otherEmployeeId, weekDates]);

  const selectedDayStatus = getEmployeeDayStatus(
    selection.week,
    selection.employeeId,
    selection.weekday,
  );

  const canUseMoveMode =
    !isSunday && selectedDayStatus.type === "off";

  const canUseChangeShift =
    !isSunday && selectedDayStatus.type === "shift";

  useEffect(() => {
    setOtherEmployeeId(availableEmployees[0]?.employeeId ?? "");
  }, [availableEmployees]);

  useEffect(() => {
    if (mode === "CHANGE_SHIFT" && selectedDayStatus.type === "shift") {
      setManualShift(
        selectedDayStatus.shift.shift === "OPENING"
          ? "CLOSING"
          : "OPENING",
      );
    }
  }, [mode, selection.employeeId, selection.date]);

  useEffect(() => {
    setOtherDate(otherEmployeeOffDates[0]?.date ?? "");
  }, [otherEmployeeOffDates]);

  useEffect(() => {
    setPreview(null);
    setError("");
  }, [mode, otherEmployeeId, otherDate, targetDate, reorganizeShifts]);

  function getRequest(): ScheduleEditRequest {
    return {
      employeeId: selection.employeeId,
      date: selection.date,
      mode,

      ...(
        mode !== "MOVE_OWN_DAY_OFF" && mode !== "CHANGE_SHIFT"
          ? { otherEmployeeId }
          : {}
      ),
      ...(mode === "SWAP_EMPLOYEES" ? { otherDate } : {}),
      ...(
        mode === "MOVE_OWN_DAY_OFF"
          ? { targetDate, manualShift }
          : mode === "CHANGE_SHIFT"
            ? { manualShift }
            : {}
      ),

      reorganizeShifts: mode === "CHANGE_SHIFT" ? false : reorganizeShifts,
    };
  }

  async function handlePreview() {
    if (!selection.role) {
      setError(
        "Não foi possível identificar a função deste funcionário na escala.",
      );
      return;
    }

    if (
      mode !== "MOVE_OWN_DAY_OFF" &&
      mode !== "CHANGE_SHIFT" &&
      !otherEmployeeId
    ) {
      setError("Selecione o outro funcionário.");
      return;
    }

    if (mode === "SWAP_EMPLOYEES" && !otherDate) {
      setError("Selecione qual folga do outro funcionário deseja trocar.");
      return;
    }

    if (mode === "MOVE_OWN_DAY_OFF" && !targetDate) {
      setError("Selecione o dia para o qual deseja transferir a folga.");
      return;
    }

    setLoadingPreview(true);
    setError("");
    setPreview(null);

    try {
      const result = await scheduleService.previewEdit(
        scheduleId,
        getRequest(),
      );

      setPreview(result as EditPreviewState);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível calcular a prévia da alteração.",
      );
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleConfirm(ignoreRules: boolean) {
    setSaving(true);
    setError("");

    try {
      const result = await scheduleService.confirmEdit(scheduleId, {
        ...getRequest(),
        ignoreRules,
      });

      if (!result.saved) {
        setError(
          result.issues?.map((item) => item.message).join("\n") ||
            "A alteração não foi salva. Verifique as regras apresentadas.",
        );
        return;
      }

      await onSaved();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar a alteração.",
      );
    } finally {
      setSaving(false);
    }
  }

  const issues = preview?.issues ?? [];
  const hasIssues = issues.length > 0;

  const canPreview =
    mode === "MOVE_OWN_DAY_OFF"
      ? Boolean(targetDate)
      : mode === "CHANGE_SHIFT"
        ? canUseChangeShift
        : mode === "SWAP_EMPLOYEES"
          ? Boolean(otherEmployeeId && otherDate)
          : Boolean(otherEmployeeId);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-2 sm:items-center sm:p-6">
      <div className="my-auto w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-gray-100 p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">
              Edição da escala
            </p>

            <h2 className="mt-1 text-xl font-bold text-gray-900">
              {selection.employeeName}
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              {WEEKDAYS.find((item) => item.key === selection.weekday)?.label}
              {" · "}
              {formatDate(selection.date)}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-2 text-xl text-gray-400 hover:bg-gray-100 hover:text-gray-700"
            aria-label="Fechar"
          >
            ×
          </button>
        </div>

        <div className="space-y-5 p-5">
          <div>
            <label className="mb-2 block text-sm font-semibold text-gray-700">
              Tipo de alteração
            </label>

            {isSunday ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="font-semibold text-amber-900">
                  Troca mensal de domingos
                </p>
                <p className="mt-1 text-sm text-amber-800">
                  Todos os domingos do mês serão invertidos entre os dois
                  funcionários selecionados.
                </p>
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setMode("SWAP_EMPLOYEES")}
                  className={`rounded-xl border p-4 text-left transition ${
                    mode === "SWAP_EMPLOYEES"
                      ? "border-emerald-500 bg-emerald-50"
                      : "border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  <span className="block text-sm font-bold text-gray-800">
                    Trocar com funcionário
                  </span>
                  <span className="mt-1 block text-xs text-gray-500">
                    Escolha uma folga de cada funcionário para trocar.
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!canUseChangeShift}
                  onClick={() => setMode("CHANGE_SHIFT")}
                  className={`rounded-xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    mode === "CHANGE_SHIFT"
                      ? "border-emerald-500 bg-emerald-50"
                      : "border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  <span className="block text-sm font-bold text-gray-800">
                    Trocar somente o turno
                  </span>
                  <span className="mt-1 block text-xs text-gray-500">
                    Mantém o dia de trabalho e altera apenas abertura ou fechamento.
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!canUseMoveMode}
                  onClick={() => setMode("MOVE_OWN_DAY_OFF")}
                  className={`rounded-xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    mode === "MOVE_OWN_DAY_OFF"
                      ? "border-emerald-500 bg-emerald-50"
                      : "border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  <span className="block text-sm font-bold text-gray-800">
                    Mover minha folga
                  </span>
                  <span className="mt-1 block text-xs text-gray-500">
                    Transfere esta folga para outro dia da mesma semana.
                  </span>
                </button>
              </div>
            )}
          </div>

          {mode !== "MOVE_OWN_DAY_OFF" && mode !== "CHANGE_SHIFT" && (
            <div>
              <label className="mb-2 block text-sm font-semibold text-gray-700">
                Funcionário para realizar a troca
              </label>

              <select
                value={otherEmployeeId}
                onChange={(event) => setOtherEmployeeId(event.target.value)}
                className="h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm outline-none focus:border-emerald-500"
              >
                <option value="">Selecione um funcionário</option>

                {availableEmployees.map((item) => (
                  <option key={item.employeeId} value={item.employeeId}>
                    {item.employeeName}
                  </option>
                ))}
              </select>

              {selection.role && (
                <p className="mt-1 text-xs text-gray-500">
                  Apenas funcionários da mesma função são exibidos.
                </p>
              )}

              {availableEmployees.length === 0 && (
                <p className="mt-2 text-sm text-rose-600">
                  Não foram encontrados outros funcionários da mesma função
                  na escala.
                </p>
              )}
            </div>
          )}

          {mode === "SWAP_EMPLOYEES" && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
              <label className="mb-2 block text-sm font-semibold text-gray-800">
                Qual folga do outro funcionário deseja trocar?
              </label>

              <select
                value={otherDate}
                onChange={(event) => setOtherDate(event.target.value)}
                disabled={!otherEmployeeId || otherEmployeeOffDates.length === 0}
                className="h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm outline-none focus:border-emerald-500 disabled:cursor-not-allowed disabled:bg-gray-100"
              >
                <option value="">Selecione a folga</option>

                {otherEmployeeOffDates.map((item) => (
                  <option key={item.date} value={item.date}>
                    {item.label} — {formatDate(item.date)}
                  </option>
                ))}
              </select>

              {otherEmployeeId && otherEmployeeOffDates.length === 0 && (
                <p className="mt-2 text-sm text-rose-600">
                  Esse funcionário não possui folga disponível de segunda a
                  sábado nesta semana.
                </p>
              )}

              {otherEmployeeOffDates.length > 0 && (
                <p className="mt-2 text-xs leading-5 text-gray-600">
                  Selecione uma das folgas dele. O sistema trocará os dois dias
                  entre os funcionários, mantendo a quantidade semanal de
                  folgas de cada um.
                </p>
              )}

              <div className="mt-3 grid gap-2 rounded-lg bg-white p-3 text-xs text-gray-600 sm:grid-cols-2">
                <div>
                  <span className="block font-semibold text-gray-800">
                    {selection.employeeName}
                  </span>
                  <span>Folga atual: {formatDate(selection.date)}</span>
                </div>

                <div>
                  <span className="block font-semibold text-gray-800">
                    {availableEmployees.find(
                      (item) => item.employeeId === otherEmployeeId,
                    )?.employeeName ?? "Outro funcionário"}
                  </span>
                  <span>
                    Folga selecionada:{" "}
                    {otherDate ? formatDate(otherDate) : "Não selecionada"}
                  </span>
                </div>
              </div>
            </div>
          )}

          {mode === "CHANGE_SHIFT" && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4">
              <label className="mb-2 block text-sm font-semibold text-gray-800">
                Novo turno
              </label>
              <select
                value={manualShift}
                onChange={(event) => setManualShift(event.target.value as "OPENING" | "CLOSING")}
                className="h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm"
              >
                <option value="OPENING">Abertura</option>
                <option value="CLOSING">Fechamento</option>
              </select>
              <p className="mt-2 text-xs text-gray-600">
                Somente o turno e os horários dessa data serão alterados. Os demais dias do funcionário não serão reorganizados.
              </p>
            </div>
          )}

          {mode === "MOVE_OWN_DAY_OFF" && (
            <div>
              <label className="mb-2 block text-sm font-semibold text-gray-700">
                Novo dia da folga
              </label>

              <select
                value={targetDate}
                onChange={(event) => setTargetDate(event.target.value)}
                className="h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm outline-none focus:border-emerald-500"
              >
                <option value="">Selecione um dia</option>

                {weekDates
                  .filter((item) => {
                    const status = getEmployeeDayStatus(
                      selection.week,
                      selection.employeeId,
                      item.key,
                    );
                    return status.type === "shift";
                  })
                  .map((item) => (
                    <option key={item.date} value={item.date}>
                      {item.label} — {formatDate(item.date)}
                    </option>
                  ))}
              </select>
              {targetDate && getWeekdayFromDate(targetDate) === "SUNDAY" && (
                <div className="mt-3">
                  <label className="mb-1 block text-xs font-semibold text-gray-600">
                    Turno no dia que passará a trabalhar
                  </label>
                  <select
                    value={manualShift}
                    onChange={(event) => setManualShift(event.target.value as "OPENING" | "CLOSING")}
                    className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm"
                  >
                    <option value="OPENING">Abertura</option>
                    <option value="CLOSING">Fechamento</option>
                  </select>
                  <p className="mt-1 text-xs text-gray-500">
                    O sistema utilizará outro turno de referência do próprio funcionário no mês ou calculará o horário pelas regras de jornada.
                  </p>
                </div>
              )}
            </div>
          )}

          {mode !== "CHANGE_SHIFT" && (
          <div className="rounded-xl border border-gray-200 p-4">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={reorganizeShifts}
                onChange={(event) => setReorganizeShifts(event.target.checked)}
                className="mt-1 h-4 w-4 accent-emerald-600"
              />

              <span>
                <span className="block text-sm font-semibold text-gray-800">
                  Reorganizar turnos e horários
                </span>
                <span className="mt-1 block text-xs leading-5 text-gray-500">
                  Redistribui abertura, fechamento e horários nas semanas
                  afetadas. Se desmarcado, os turnos existentes são mantidos
                  sempre que possível.
                </span>
              </span>
            </label>
          </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              <span className="whitespace-pre-line">{error}</span>
            </div>
          )}

          {preview && (
            <div className="space-y-3 rounded-xl border border-gray-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-gray-900">
                  Resultado da prévia
                </h3>

                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    preview.valid
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {preview.valid ? "Regras atendidas" : "Requer confirmação"}
                </span>
              </div>

              <p className="text-sm text-gray-600">
                {preview.changes?.length ?? 0} atribuições serão consideradas
                na alteração.
              </p>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase text-gray-500">
                  Datas afetadas
                </p>

                <div className="flex flex-wrap gap-2">
                  {(preview.affectedDates ?? []).map((date) => (
                    <span
                      key={date}
                      className="rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-700"
                    >
                      {formatDate(date)}
                    </span>
                  ))}
                </div>
              </div>

              {hasIssues ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <p className="mb-2 text-sm font-bold text-amber-900">
                    Regras não atendidas
                  </p>

                  <ul className="space-y-2 text-sm text-amber-800">
                    {issues.map((issue, index) => (
                      <li key={`${issue.code ?? "issue"}-${index}`}>
                        {issue.date && (
                          <span className="mr-1 font-semibold">
                            {formatDate(issue.date)}:
                          </span>
                        )}
                        {issue.message}
                      </li>
                    ))}
                  </ul>

                  <p className="mt-3 text-xs leading-5 text-amber-800">
                    Você poderá confirmar mesmo assim. Confira as pendências
                    antes de prosseguir.
                  </p>
                </div>
              ) : (
                <p className="text-sm text-emerald-700">
                  Nenhuma regra foi apontada como violada nesta prévia.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-gray-100 p-5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={saving || loadingPreview}
            className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancelar
          </button>

          {!preview ? (
            <button
              type="button"
              onClick={handlePreview}
              disabled={
                loadingPreview ||
                saving ||
                !canPreview ||
                (
                  mode !== "MOVE_OWN_DAY_OFF" &&
                  mode !== "CHANGE_SHIFT" &&
                  availableEmployees.length === 0
                )
              }
              className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loadingPreview ? "Calculando..." : "Ver prévia"}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handlePreview}
                disabled={loadingPreview || saving}
                className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Atualizar prévia
              </button>

              <button
                type="button"
                onClick={() => handleConfirm(hasIssues)}
                disabled={saving || loadingPreview}
                className={`rounded-lg px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${
                  hasIssues
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
                }`}
              >
                {saving
                  ? "Salvando..."
                  : hasIssues
                    ? "Confirmar mesmo assim"
                    : "Confirmar e salvar"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// =====================================================
// CALENDÁRIO INDIVIDUAL — PERÍODO COMPLETO DA ESCALA
// =====================================================

function EmployeeMonthlyModal({
  employee,
  schedule,
  onClose,
  onEdit,
}: {
  employee: SelectedEmployee;
  schedule: MonthlySchedule;
  onClose: () => void;
  onEdit: (
    week: ScheduleWeek,
    employeeId: string,
    employeeName: string,
    weekday: Weekday,
  ) => void;
}) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const dateRange = useMemo(
    () => getDateRange(schedule),
    [schedule],
  );

  const monthlyDays = useMemo<MonthlyCalendarDay[]>(() => {
    if (!dateRange.start || !dateRange.end) return [];

    const start = new Date(`${dateRange.start}T00:00:00.000Z`);
    const end = new Date(`${dateRange.end}T00:00:00.000Z`);

    const days: MonthlyCalendarDay[] = [];

    for (
      const current = new Date(start);
      current <= end;
      current.setUTCDate(current.getUTCDate() + 1)
    ) {
      const dateString = current.toISOString().slice(0, 10);
      const weekdayIndex = getWeekdayIndex(dateString);
      const weekday = WEEKDAYS[weekdayIndex].key;

      const week = schedule.weeks.find(
        (item) => formatDateFromWeek(item, weekday) === dateString,
      );

      const status = week
        ? getEmployeeDayStatus(
            week,
            employee.employeeId,
            weekday,
          )
        : { type: "empty" as const };

      days.push({
        date: dateString,
        dayNumber: current.getUTCDate(),
        weekday,
        weekdayIndex,
        weekdayLabel: WEEKDAYS[weekdayIndex].label,
        week,
        status,
      });
    }

    return days;
  }, [dateRange, schedule.weeks, employee.employeeId]);

  // Organiza todos os dias em uma única sequência semanal contínua.
  const calendarWeeks = useMemo(() => {
    if (monthlyDays.length === 0) return [];

    const cells: Array<MonthlyCalendarDay | null> = [];

    const firstOffset = getWeekdayIndex(monthlyDays[0].date);

    for (let index = 0; index < firstOffset; index++) {
      cells.push(null);
    }

    cells.push(...monthlyDays);

    while (cells.length % 7 !== 0) {
      cells.push(null);
    }

    const weeks: Array<Array<MonthlyCalendarDay | null>> = [];

    for (let index = 0; index < cells.length; index += 7) {
      weeks.push(cells.slice(index, index + 7));
    }

    return weeks;
  }, [monthlyDays]);

  const summary = useMemo(() => {
    let workedDays = 0;
    let daysOff = 0;
    let sundaysWorked = 0;
    let sundaysOff = 0;
    let totalMinutes = 0;

    for (const day of monthlyDays) {
      if (day.status.type === "off") {
        daysOff++;

        if (day.weekday === "SUNDAY") {
          sundaysOff++;
        }
      }

      if (day.status.type === "shift") {
        workedDays++;

        const shift = day.status.shift;

        let duration =
          getMinutesFromTime(shift.end) -
          getMinutesFromTime(shift.start);

        if (duration < 0) duration += 1440;

        totalMinutes += Math.max(
          0,
          duration - shift.breakMinutes,
        );

        if (day.weekday === "SUNDAY") {
          sundaysWorked++;
        }
      }
    }

    return {
      workedDays,
      daysOff,
      sundaysWorked,
      sundaysOff,
      totalMinutes,
    };
  }, [monthlyDays]);

  const selectedDay = monthlyDays.find(
    (day) => day.date === selectedDate,
  );

  function handleEditSelectedDay() {
    if (!selectedDay?.week || selectedDay.status.type === "empty") {
      return;
    }

    onEdit(
      selectedDay.week,
      employee.employeeId,
      employee.employeeName,
      selectedDay.weekday,
    );
  }

  // =====================================================
  // EXPORTAÇÃO DIRETA PARA PDF
  // =====================================================

  function createEmployeePdf() {
    const pdf = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();

    const margin = 10;
    const contentWidth = pageWidth - margin * 2;

    // Cabeçalho
    pdf.setFillColor(16, 185, 129);
    pdf.rect(0, 0, pageWidth, 31, "F");

    pdf.setTextColor(255, 255, 255);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(17);
    pdf.text("MERCADO CENTRAL", margin, 12);

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    pdf.text("Escala individual de trabalho", margin, 19);

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(13);
    pdf.text(employee.employeeName, pageWidth - margin, 13, {
      align: "right",
    });

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    pdf.text(
      `${formatDate(dateRange.start)} ate ${formatDate(dateRange.end)}`,
      pageWidth - margin,
      20,
      { align: "right" },
    );

    // Resumo
    const summaryY = 38;
    const cardGap = 4;
    const cardWidth = (contentWidth - cardGap * 3) / 4;
    const cardHeight = 18;

    const summaryCards = [
      {
        label: "Horas trabalhadas",
        value: formatMinutes(summary.totalMinutes),
      },
      {
        label: "Dias trabalhados",
        value: String(summary.workedDays),
      },
      {
        label: "Folgas",
        value: String(summary.daysOff),
      },
      {
        label: "Domingos trabalhados",
        value: `${summary.sundaysWorked} / ${
          summary.sundaysWorked + summary.sundaysOff
        }`,
      },
    ];

    summaryCards.forEach((card, index) => {
      const x = margin + index * (cardWidth + cardGap);

      pdf.setDrawColor(220, 226, 232);
      pdf.setFillColor(248, 250, 252);
      pdf.roundedRect(x, summaryY, cardWidth, cardHeight, 2, 2, "FD");

      pdf.setTextColor(100, 116, 139);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.text(card.label, x + 3, summaryY + 6);

      pdf.setTextColor(31, 41, 55);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(12);
      pdf.text(card.value, x + 3, summaryY + 13.5);
    });

    // Título do calendário
    let y = summaryY + cardHeight + 9;

    pdf.setTextColor(31, 41, 55);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    pdf.text("Calendario completo", margin, y);

    y += 5;

    // Cabeçalho dos dias da semana
    const columnWidth = contentWidth / 7;
    const headerHeight = 7;

    SHORT_WEEKDAYS.forEach((weekday, index) => {
      const x = margin + index * columnWidth;

      pdf.setFillColor(241, 245, 249);
      pdf.rect(x, y, columnWidth, headerHeight, "F");

      pdf.setTextColor(71, 85, 105);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8);
      pdf.text(
        weekday,
        x + columnWidth / 2,
        y + 4.7,
        { align: "center" },
      );
    });

    y += headerHeight;

    const availableHeight = pageHeight - y - 17;
    const rowHeight = Math.min(
      22,
      availableHeight / Math.max(calendarWeeks.length, 1),
    );

    calendarWeeks.forEach((week, weekIndex) => {
      week.forEach((day, dayIndex) => {
        const x = margin + dayIndex * columnWidth;
        const cellY = y + weekIndex * rowHeight;

        pdf.setDrawColor(226, 232, 240);
        pdf.setFillColor(255, 255, 255);
        pdf.rect(x, cellY, columnWidth, rowHeight, "FD");

        if (!day) return;

        const isSunday = day.weekday === "SUNDAY";
        const isOff = day.status.type === "off";
        const isShift = day.status.type === "shift";

        if (isSunday) {
          pdf.setFillColor(255, 251, 235);
          pdf.rect(x + 0.2, cellY + 0.2, columnWidth - 0.4, rowHeight - 0.4, "F");
        } else if (isOff) {
          pdf.setFillColor(255, 241, 242);
          pdf.rect(x + 0.2, cellY + 0.2, columnWidth - 0.4, rowHeight - 0.4, "F");
        } else if (isShift) {
          pdf.setFillColor(236, 253, 245);
          pdf.rect(x + 0.2, cellY + 0.2, columnWidth - 0.4, rowHeight - 0.4, "F");
        }

        pdf.setTextColor(31, 41, 55);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(8);
        pdf.text(
          formatCalendarDate(day.date),
          x + 2,
          cellY + 5,
        );

        if (day.status.type === "shift") {
          const shift = day.status.shift;

          pdf.setTextColor(5, 150, 105);
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(7);
          pdf.text(
            getShiftLabel(shift),
            x + 2,
            cellY + 10,
          );

          pdf.setTextColor(31, 41, 55);
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(8);
          pdf.text(
            `${shift.start} - ${shift.end}`,
            x + 2,
            cellY + 15,
          );

          pdf.setTextColor(100, 116, 139);
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(6.5);
          pdf.text(
            `Intervalo: ${formatBreak(shift.breakMinutes)}`,
            x + 2,
            cellY + 19,
          );
        } else if (day.status.type === "off") {
          pdf.setTextColor(225, 29, 72);
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(8);
          pdf.text("FOLGA", x + 2, cellY + 12);
        } else {
          pdf.setTextColor(148, 163, 184);
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(7);
          pdf.text("Sem registro", x + 2, cellY + 12);
        }
      });
    });

    // Legenda
    const legendY = y + calendarWeeks.length * rowHeight + 7;

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);

    pdf.setFillColor(16, 185, 129);
    pdf.rect(margin, legendY - 2.5, 3, 3, "F");
    pdf.setTextColor(71, 85, 105);
    pdf.text("Trabalha", margin + 5, legendY);

    pdf.setFillColor(244, 63, 94);
    pdf.rect(margin + 35, legendY - 2.5, 3, 3, "F");
    pdf.text("Folga", margin + 40, legendY);

    pdf.setFillColor(245, 158, 11);
    pdf.rect(margin + 65, legendY - 2.5, 3, 3, "F");
    pdf.text("Domingo", margin + 70, legendY);

    // Rodapé
    pdf.setTextColor(148, 163, 184);
    pdf.setFontSize(7);
    pdf.text(
      `Mercado Central - Escala individual - ${employee.employeeName}`,
      pageWidth / 2,
      pageHeight - 5,
      { align: "center" },
    );

    const safeName = employee.employeeName
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase();

    return {
      pdf,
      filename: `escala-${safeName || "funcionario"}.pdf`,
    };
  }

  function handleDownloadPdf() {
    const { pdf, filename } = createEmployeePdf();
    pdf.save(filename);
  }

  async function handleShareEmployeePdf() {
    const { pdf, filename } = createEmployeePdf();
    await sharePdf(
      pdf,
      filename,
      `Escala individual - ${employee.employeeName}`,
      `Escala de trabalho de ${employee.employeeName}, de ${formatDate(dateRange.start)} até ${formatDate(dateRange.end)}.`,
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/50 p-2 sm:items-center sm:p-6">
      <div
        id="employee-schedule-print"
        className="my-auto flex max-h-[95vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        {/* CABEÇALHO */}

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">
              Mercado Central · Escala individual
            </p>

            <h2 className="mt-1 text-xl font-bold text-gray-900">
              {employee.employeeName}
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              Período: {formatDate(dateRange.start)} até{" "}
              {formatDate(dateRange.end)}
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-gray-700"
            >
              ↓ Baixar PDF
            </button>

            <button
              type="button"
              onClick={handleShareEmployeePdf}
              className="rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              ↗ Compartilhar PDF
            </button>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3 py-2 text-2xl text-gray-400 hover:bg-gray-100 hover:text-gray-700"
              aria-label="Fechar"
            >
              ×
            </button>
          </div>
        </div>

        {/* RESUMO DO PERÍODO */}

        <div className="grid grid-cols-2 gap-3 border-b border-gray-100 bg-gray-50/70 p-4 sm:grid-cols-4">
          <div className="rounded-xl border border-gray-200 bg-white p-3">
            <p className="text-xs text-gray-500">Horas trabalhadas</p>
            <p className="mt-1 text-xl font-bold text-gray-900">
              {formatMinutes(summary.totalMinutes)}
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-3">
            <p className="text-xs text-gray-500">Dias trabalhados</p>
            <p className="mt-1 text-xl font-bold text-emerald-600">
              {summary.workedDays}
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-3">
            <p className="text-xs text-gray-500">Folgas</p>
            <p className="mt-1 text-xl font-bold text-rose-600">
              {summary.daysOff}
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-3">
            <p className="text-xs text-gray-500">Domingos trabalhados</p>
            <p className="mt-1 text-xl font-bold text-amber-600">
              {summary.sundaysWorked}
              <span className="ml-1 text-xs font-medium text-gray-400">
                / {summary.sundaysWorked + summary.sundaysOff}
              </span>
            </p>
          </div>
        </div>

        {/* CALENDÁRIO CONTÍNUO */}

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          <div className="mb-4">
            <h3 className="font-bold text-gray-900">
              Calendário da escala
            </h3>

            <p className="mt-1 text-xs text-gray-500">
              Período completo: {formatDate(dateRange.start)} até{" "}
              {formatDate(dateRange.end)}. Os dias estão organizados em semanas
              contínuas, sem separação entre os meses.
            </p>
          </div>

          <div className="mb-2 grid grid-cols-7 gap-1 sm:gap-2">
            {SHORT_WEEKDAYS.map((day) => (
              <div
                key={day}
                className="py-2 text-center text-xs font-bold uppercase text-gray-500"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="space-y-1 sm:space-y-2">
            {calendarWeeks.map((week, weekIndex) => (
              <div
                key={`calendar-week-${weekIndex}`}
                className="print-calendar grid grid-cols-7 gap-1 sm:gap-2"
              >
                {week.map((day, dayIndex) => {
                  if (!day) {
                    return (
                      <div
                        key={`empty-${weekIndex}-${dayIndex}`}
                        className="min-h-[85px] rounded-lg bg-gray-50/50 sm:min-h-[110px]"
                      />
                    );
                  }

                  const shift =
                    day.status.type === "shift"
                      ? day.status.shift
                      : null;

                  const isOff = day.status.type === "off";
                  const isSunday = day.weekday === "SUNDAY";

                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setSelectedDate(day.date)}
                      className={`print-day min-w-0 min-h-[85px] rounded-lg border p-1.5 text-left transition sm:min-h-[110px] sm:p-2 ${
                        selectedDate === day.date
                          ? "border-emerald-500 ring-2 ring-emerald-100"
                          : isSunday
                            ? "border-amber-200"
                            : "border-gray-200"
                      } ${
                        shift
                          ? "bg-emerald-50/60 hover:bg-emerald-100"
                          : isOff
                            ? "bg-rose-50 hover:bg-rose-100"
                            : "bg-gray-50 hover:bg-gray-100"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-gray-800 sm:text-sm">
                          {formatCalendarDate(day.date)}
                        </span>

                        {isSunday && (
                          <span className="text-[9px] font-bold text-amber-700">
                            DOM
                          </span>
                        )}
                      </div>

                      {shift ? (
                        <div className="mt-2 space-y-1">
                          <span
                            className={`block truncate rounded border px-1 py-1 text-center text-[9px] font-bold sm:text-[10px] ${getShiftColor(
                              shift,
                            )}`}
                          >
                            {getShiftLabel(shift)}
                          </span>

                          <p className="truncate text-center text-[10px] font-bold text-gray-800 sm:text-xs">
                            {shift.start} – {shift.end}
                          </p>

                          <p className="hidden truncate text-center text-[10px] text-gray-500 sm:block">
                            Intervalo: {formatBreak(shift.breakMinutes)}
                          </p>
                        </div>
                      ) : isOff ? (
                        <div className="mt-3 text-center">
                          <span className="inline-block rounded-md border border-rose-200 bg-white px-1.5 py-1 text-[9px] font-bold text-rose-600 sm:text-[10px]">
                            Folga
                          </span>
                        </div>
                      ) : (
                        <div className="mt-3 text-center text-[10px] text-gray-400">
                          —
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* DETALHES DO DIA */}

          {selectedDay && (
            <div className="no-print mt-5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase text-emerald-700">
                    Detalhes do dia
                  </p>

                  <h4 className="mt-1 font-bold text-gray-900">
                    {selectedDay.weekdayLabel},{" "}
                    {formatDate(selectedDay.date)}
                  </h4>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedDate(null)}
                  className="rounded-lg px-2 py-1 text-sm text-gray-400 hover:bg-white"
                >
                  ×
                </button>
              </div>

              {selectedDay.status.type === "shift" && (
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-gray-500">Turno</p>
                    <p className="mt-1 text-sm font-bold text-gray-800">
                      {getShiftLabel(selectedDay.status.shift)}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-500">Horário</p>
                    <p className="mt-1 text-sm font-bold text-gray-800">
                      {selectedDay.status.shift.start} –{" "}
                      {selectedDay.status.shift.end}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-500">Intervalo</p>
                    <p className="mt-1 text-sm font-bold text-gray-800">
                      {formatBreak(
                        selectedDay.status.shift.breakMinutes,
                      )}
                    </p>
                  </div>
                </div>
              )}

              {selectedDay.status.type === "off" && (
                <p className="mt-3 text-sm font-semibold text-rose-600">
                  Funcionário de folga neste dia.
                </p>
              )}

              {selectedDay.status.type === "empty" && (
                <p className="mt-3 text-sm text-gray-500">
                  Não existe registro para este dia na escala.
                </p>
              )}

              {selectedDay.week &&
                selectedDay.status.type !== "empty" && (
                  <button
                    type="button"
                    onClick={handleEditSelectedDay}
                    className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    Editar este dia
                  </button>
                )}
            </div>
          )}

          {/* LEGENDA */}

          <div className="mt-4 flex flex-wrap gap-4 text-xs text-gray-500">
            <span className="flex items-center gap-2">
              <span className="h-3 w-3 rounded bg-emerald-300" />
              Trabalha
            </span>

            <span className="flex items-center gap-2">
              <span className="h-3 w-3 rounded bg-rose-300" />
              Folga
            </span>

            <span className="flex items-center gap-2">
              <span className="h-3 w-3 rounded bg-amber-300" />
              Domingo
            </span>
          </div>

          <p className="mt-3 hidden text-[10px] text-gray-400 print:block">
            Mercado Central · Escala individual · {employee.employeeName}
          </p>
        </div>

        <div className="no-print flex justify-end border-t border-gray-100 p-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-600 transition hover:bg-gray-50"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

// =====================================================
// PÁGINA PRINCIPAL
// =====================================================

export default function SchedulePage() {
  const today = new Date();

  const [month, setMonth] = useState(today.getMonth() + 1);
  const [year, setYear] = useState(today.getFullYear());

  const [schedule, setSchedule] =
    useState<MonthlySchedule | null>(null);

  const [selectedWeek, setSelectedWeek] = useState(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [editSelection, setEditSelection] =
    useState<EditSelection | null>(null);

  const [selectedEmployee, setSelectedEmployee] =
    useState<SelectedEmployee | null>(null);

  const [addingEmployee, setAddingEmployee] = useState(false);
  const [availableEmployees, setAvailableEmployees] = useState<Employee[]>([]);
  const [addEmployeeId, setAddEmployeeId] = useState("");
  const [addEmployeeStartDate, setAddEmployeeStartDate] = useState("");
  const [savingEmployee, setSavingEmployee] = useState(false);

  const scheduleId = schedule?.scheduleId ?? "";
  const schedulePeriodStart = schedule?.periodStart ?? `${year}-${String(month).padStart(2, "0")}-01`;
  const schedulePeriodEnd = schedule?.periodEnd ?? `${year}-${String(month).padStart(2, "0")}-${String(new Date(year, month, 0).getDate()).padStart(2, "0")}`;

  // =====================================================
  // CARREGAR ÚLTIMA ESCALA
  // =====================================================

  useEffect(() => {
    let active = true;

    async function loadLatestSchedule() {
      setLoading(true);
      setError("");

      try {
        const result = await scheduleService.getLatest();

        if (!active) return;

        if (
          result.success &&
          result.saved &&
          result.weeks &&
          result.weeks.length > 0
        ) {
          setSchedule(result);

          if (result.month && result.year) {
            setMonth(result.month);
            setYear(result.year);
          }

          setSelectedWeek(0);
        } else {
          setSchedule(null);
        }
      } catch (err) {
        if (!active) return;

        console.warn(
          "Não foi possível recuperar a última escala:",
          err,
        );

        setSchedule(null);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadLatestSchedule();

    return () => {
      active = false;
    };
  }, []);

  // =====================================================
  // RECARREGAR ESCALA
  // =====================================================

  async function refreshSchedule() {
    const result = await scheduleService.getLatest();

    if (
      result.success &&
      result.saved &&
      result.weeks &&
      result.weeks.length > 0
    ) {
      setSchedule(result);

      setSelectedWeek((current) =>
        Math.min(current, result.weeks!.length - 1),
      );
    } else {
      throw new Error(
        "Não foi possível recuperar a escala atualizada.",
      );
    }
  }

  // =====================================================
  // GERAR ESCALA
  // =====================================================

  async function handleGenerate(forceNewVersion = false) {
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      setError("Selecione um mês válido.");
      return;
    }

    if (!Number.isInteger(year) || year < 2000) {
      setError("Informe um ano válido.");
      return;
    }

    setLoading(true);
    setError("");
    setSelectedWeek(0);
    setSelectedEmployee(null);

    try {
      const result = await scheduleService.generate(month, year, forceNewVersion);

      if (!result.success || !result.saved) {
        setError(
          result.errors?.join("\n") ||
            "A escala não foi validada ou salva no banco de dados.",
        );
        return;
      }

      if (!result.weeks || result.weeks.length === 0) {
        setError("A geração não retornou semanas para o período.");
        return;
      }

      setSchedule(result);
    } catch (err) {
      console.error("Erro ao gerar escala:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível gerar a escala. Verifique a conexão com o servidor.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleRegenerate() {
    const confirmed = window.confirm(
      "Gerar novamente esta escala? A versão atual será preservada no histórico e uma nova versão será criada com os funcionários e regras atuais."
    );
    if (!confirmed) return;
    await handleGenerate(true);
  }

  // =====================================================
  // IDENTIFICAR FUNÇÕES DOS FUNCIONÁRIOS
  // =====================================================

  const employeeOptions = useMemo<EditEmployeeOption[]>(() => {
    if (!schedule) return [];

    const employees = new Map<string, EditEmployeeOption>();

    for (const week of schedule.weeks) {
      for (const assignment of week.shiftAssignments) {
        if (
          assignment.role !== "CASHIER" &&
          assignment.role !== "OPERATIONAL" &&
          assignment.role !== "BOTH"
        ) {
          continue;
        }

        if (!employees.has(assignment.employeeId)) {
          const employee = week.employeeSchedules.find(
            (item) => item.employeeId === assignment.employeeId,
          );

          employees.set(assignment.employeeId, {
            employeeId: assignment.employeeId,
            employeeName:
              employee?.employeeName ?? assignment.employeeName,
            role: assignment.role,
          });
        }
      }
    }

    return [...employees.values()].sort((a, b) =>
      a.employeeName.localeCompare(b.employeeName, "pt-BR"),
    );
  }, [schedule]);

  const roleByEmployee = useMemo(() => {
    return new Map(
      employeeOptions.map((item) => [
        item.employeeId,
        item.role,
      ]),
    );
  }, [employeeOptions]);

  // =====================================================
  // ABRIR EDIÇÃO
  // =====================================================

  function handleOpenEdit(
    week: ScheduleWeek,
    employeeId: string,
    employeeName: string,
    weekday: Weekday,
  ) {
    if (!scheduleId) {
      setError("Não foi possível identificar a escala salva.");
      return;
    }

    if (schedule?.status !== "GENERATED") {
      setError(
        "Somente escalas com status GERADA podem ser editadas.",
      );
      return;
    }

    const status = getEmployeeDayStatus(
      week,
      employeeId,
      weekday,
    );

    if (status.type === "empty") return;

    setEditSelection({
      employeeId,
      employeeName,
      date: formatDateFromWeek(week, weekday),
      weekday,
      week,
      role: roleByEmployee.get(employeeId) ?? null,
    });
  }

  // =====================================================
  // INDICADORES
  // =====================================================

  const currentWeek = schedule?.weeks[selectedWeek];

  const totalEmployees = useMemo(() => {
    if (!schedule) return 0;

    const ids = new Set(
      schedule.weeks.flatMap((week) =>
        week.employeeSchedules.map(
          (employee) => employee.employeeId,
        ),
      ),
    );

    return ids.size;
  }, [schedule]);

  const validWeeks =
    schedule?.weeks.filter((week) => week.success).length ?? 0;

  const totalErrors =
    (schedule?.errors.length ?? 0) +
    (schedule?.weeks.reduce(
      (total, week) => total + week.errors.length,
      0,
    ) ?? 0);

  const sundayAssignments = schedule?.sundays ?? [];

  async function openAddEmployee() {
    if (!schedule || schedule.status === "PUBLISHED") return;
    setError("");
    setLoading(true);
    try {
      const list = await employeesService.list();
      const includedIds = new Set(
        schedule.weeks.flatMap((week) => week.assignments.map((item) => item.employeeId)),
      );
      const available = list.filter((employee) => employee.active && !includedIds.has(employee.id));
      setAvailableEmployees(available);
      setAddEmployeeId(available[0]?.id ?? "");
      const firstOfMonth = `${schedule.year}-${String(schedule.month).padStart(2, "0")}-01`;
      setAddEmployeeStartDate(firstOfMonth < schedulePeriodStart ? schedulePeriodStart : firstOfMonth);
      setAddingEmployee(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar os funcionários disponíveis.");
    } finally {
      setLoading(false);
    }
  }

  async function confirmAddEmployee() {
    if (!schedule || !addEmployeeId || !addEmployeeStartDate) return;
    setSavingEmployee(true);
    setError("");
    try {
      const result = await scheduleService.addEmployee(scheduleId, addEmployeeId, addEmployeeStartDate);
      const updated = await scheduleService.getByPeriod(schedule.month, schedule.year);
      if (!updated.success || !updated.saved || !updated.weeks?.length) {
        throw new Error("O funcionário foi incluído, mas não foi possível recarregar a escala atualizada.");
      }
      setSchedule(updated);
      setAddingEmployee(false);
      if (result.pendings?.length) {
        window.alert(`Funcionário incluído. Confira os avisos da escala:

${result.pendings.join("\n")}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível incluir o funcionário na escala.");
    } finally {
      setSavingEmployee(false);
    }
  }

  // =====================================================
  // RENDERIZAÇÃO
  // =====================================================

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <p className="text-sm font-medium text-emerald-600">
            Gestão de funcionários
          </p>

          <h1 className="mt-1 text-2xl font-bold text-gray-900">
            Escala de trabalho
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Gere e consulte os horários, folgas e jornadas da equipe.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-500">
              Mês
            </label>

            <select
              value={month}
              onChange={(event) => setMonth(Number(event.target.value))}
              className="h-11 min-w-[145px] rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 outline-none focus:border-emerald-500"
            >
              {MONTHS.map((name, index) => (
                <option key={name} value={index + 1}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-500">
              Ano
            </label>

            <input
              type="number"
              min={2000}
              max={2100}
              value={year}
              onChange={(event) => setYear(Number(event.target.value))}
              className="h-11 w-24 rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 outline-none focus:border-emerald-500"
            />
          </div>

          <button
            type="button"
            onClick={() => void handleGenerate(false)}
            disabled={loading}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Carregando..." : "Gerar escala"}
          </button>
          {schedule && schedule.month === month && schedule.year === year && schedule.status === "GENERATED" && (
            <button
              type="button"
              onClick={() => void openAddEmployee()}
              disabled={loading}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-sky-300 bg-sky-50 px-4 text-sm font-semibold text-sky-800 transition hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              + Incluir funcionário
            </button>
          )}
          {schedule && schedule.month === month && schedule.year === year && (
            <button
              type="button"
              onClick={() => void handleRegenerate()}
              disabled={loading || schedule.status === "PUBLISHED"}
              title={schedule.status === "PUBLISHED" ? "Escalas publicadas não podem ser substituídas." : "Valida as regras e cria uma nova versão da escala."}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 text-sm font-semibold text-amber-800 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              ↻ Gerar novamente
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <strong className="block">
            Não foi possível concluir a operação.
          </strong>

          <span className="mt-1 block whitespace-pre-line break-words">
            {error}
          </span>

          <button
            type="button"
            onClick={() => setError("")}
            className="mt-2 text-xs font-semibold underline"
          >
            Fechar aviso
          </button>
        </div>
      )}

      {!schedule && !loading && !error && (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-16 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-2xl">
            📅
          </div>

          <h2 className="mt-4 text-lg font-bold text-gray-800">
            Sua escala aparecerá aqui
          </h2>

          <p className="mx-auto mt-2 max-w-md text-sm text-gray-500">
            Escolha o mês e o ano e clique em "Gerar escala" para consultar
            os horários e as folgas dos funcionários.
          </p>
        </div>
      )}

      {loading && (
        <div className="rounded-2xl border border-gray-200 bg-white p-12 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-600" />

          <p className="mt-4 text-sm font-medium text-gray-600">
            {schedule
              ? "Gerando nova escala..."
              : "Recuperando escala salva..."}
          </p>
        </div>
      )}

      {schedule && !loading && (
        <>
          {schedule.scheduleId && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3">
              <div>
                <p className="text-xs font-medium text-gray-500">
                  Escala armazenada no banco de dados
                </p>

                <p className="mt-1 text-sm font-bold text-gray-800">
                  Versão {schedule.version ?? 1}
                </p>

                {schedule.periodStart && schedule.periodEnd && (
                  <p className="mt-1 text-xs text-gray-500">
                    Período: {formatDate(schedule.periodStart)} até{" "}
                    {formatDate(schedule.periodEnd)}
                  </p>
                )}
              </div>

              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  schedule.status === "PUBLISHED"
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-sky-50 text-sky-700"
                }`}
              >
                {schedule.status === "PUBLISHED"
                  ? "Publicada"
                  : "Gerada e salva"}
              </span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-gray-200 bg-white p-5">
              <p className="text-sm text-gray-500">Funcionários</p>
              <p className="mt-2 text-2xl font-bold text-gray-900">
                {totalEmployees}
              </p>
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-5">
              <p className="text-sm text-gray-500">Semanas válidas</p>
              <p className="mt-2 text-2xl font-bold text-emerald-600">
                {validWeeks}
                <span className="ml-1 text-sm font-medium text-gray-400">
                  / {schedule.weeks.length}
                </span>
              </p>
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-5">
              <p className="text-sm text-gray-500">Pendências</p>
              <p
                className={`mt-2 text-2xl font-bold ${
                  totalErrors === 0 ? "text-emerald-600" : "text-rose-600"
                }`}
              >
                {totalErrors}
              </p>
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-5">
              <p className="text-sm text-gray-500">Resultado geral</p>
              <p
                className={`mt-2 text-lg font-bold ${
                  schedule.success ? "text-emerald-600" : "text-rose-600"
                }`}
              >
                {schedule.success ? "Escala válida" : "Com restrições"}
              </p>
            </div>
          </div>

          <section className="rounded-2xl border border-gray-200 bg-white p-3 sm:p-5">
            <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-bold text-gray-900">
                  Distribuição semanal
                </h2>

                <p className="mt-1 text-sm text-gray-500">
                  {MONTHS[schedule.month - 1]} de {schedule.year}
                </p>
              </div>

              <span
                className={`w-fit rounded-full px-3 py-1 text-xs font-semibold ${
                  schedule.success
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-700"
                }`}
              >
                {schedule.success ? "Validada" : "Verificar pendências"}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {schedule.weeks.map((week, index) => (
                <button
                  key={`${week.weekStart}-${week.weekEnd}`}
                  type="button"
                  onClick={() => setSelectedWeek(index)}
                  className={`rounded-lg border px-4 py-2 text-sm font-semibold transition ${
                    selectedWeek === index
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-gray-200 bg-white text-gray-600 hover:border-emerald-300 hover:text-emerald-700"
                  }`}
                >
                  {getWeekTitle(index)}
                </button>
              ))}
            </div>
          </section>

          {currentWeek && (
            <>
              <WeekCard week={currentWeek} />

              <section className="rounded-2xl border border-gray-200 bg-white p-3 sm:p-5">
                <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="font-bold text-gray-900">
                      {getWeekTitle(selectedWeek)}
                    </h2>

                    <p className="mt-1 text-sm text-gray-500">
                      {formatDate(currentWeek.weekStart)} até{" "}
                      {formatDate(currentWeek.weekEnd)}
                    </p>
                  </div>

                  <div className="no-print flex gap-2">
                    <button
                      type="button"
                      disabled={selectedWeek === 0}
                      onClick={() =>
                        setSelectedWeek((current) => current - 1)
                      }
                      className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      ← Anterior
                    </button>

                    <button
                      type="button"
                      disabled={selectedWeek >= schedule.weeks.length - 1}
                      onClick={() =>
                        setSelectedWeek((current) => current + 1)
                      }
                      className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Próxima →
                    </button>
                  </div>
                </div>

                <div className="no-print mb-4 rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-800">
                  Clique no nome de um funcionário para visualizar o calendário
                  individual de todo o período gerado. Clique em uma folga ou
                  horário para editar.
                </div>

                <WeeklyScheduleTable
                  week={currentWeek}
                  onEdit={(employeeId, employeeName, weekday) =>
                    handleOpenEdit(
                      currentWeek,
                      employeeId,
                      employeeName,
                      weekday,
                    )
                  }
                  onSelectEmployee={(employeeId, employeeName) =>
                    setSelectedEmployee({
                      employeeId,
                      employeeName,
                    })
                  }
                />

                <div className="mt-4 flex flex-wrap gap-4 text-xs text-gray-500">
                  <span className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded bg-sky-200" />
                    Abertura
                  </span>

                  <span className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded bg-violet-200" />
                    Fechamento
                  </span>

                  <span className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded bg-amber-200" />
                    Domingo
                  </span>

                  <span className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded bg-rose-200" />
                    Folga
                  </span>
                </div>
              </section>

              {(currentWeek.errors.length > 0 ||
                currentWeek.employeeSchedules.some(
                  (employee) => employee.errors.length > 0,
                )) && (
                <section className="rounded-xl border border-rose-200 bg-rose-50 p-5">
                  <h3 className="font-bold text-rose-800">
                    Atenção: validações da semana
                  </h3>

                  <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-rose-700">
                    {currentWeek.errors.map((message, index) => (
                      <li key={`week-error-${index}`}>{message}</li>
                    ))}

                    {currentWeek.employeeSchedules.flatMap((employee) =>
                      employee.errors.map((message, index) => (
                        <li key={`${employee.employeeId}-${index}`}>
                          {employee.employeeName}: {message}
                        </li>
                      )),
                    )}
                  </ul>
                </section>
              )}
            </>
          )}

          <section className="rounded-2xl border border-gray-200 bg-white p-3 sm:p-5">
            <div className="mb-4">
              <h2 className="font-bold text-gray-900">
                Escala dos domingos
              </h2>

              <p className="mt-1 text-sm text-gray-500">
                Distribuição de trabalho e folgas aos domingos no mês.
              </p>
            </div>

            {sundayAssignments.length === 0 ? (
              <p className="text-sm text-gray-500">
                Não há informações de domingos no resultado.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[650px] text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 text-left text-xs uppercase text-gray-400">
                      <th className="px-3 py-3">Funcionário</th>
                      <th className="px-3 py-3 text-center">Trabalha</th>
                      <th className="px-3 py-3 text-center">Folga</th>
                      <th className="px-3 py-3 text-center">
                        Total de domingos
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {sundayAssignments.map((employee) => (
                      <tr
                        key={employee.employeeId}
                        className="border-b border-gray-50 last:border-0"
                      >
                        <td className="px-3 py-3 font-semibold text-gray-800">
                          {employee.employeeName}
                        </td>

                        <td className="px-3 py-3 text-center text-emerald-700">
                          {employee.sundaysWorked}
                        </td>

                        <td className="px-3 py-3 text-center text-rose-600">
                          {employee.sundaysOff}
                        </td>

                        <td className="px-3 py-3 text-center font-semibold text-gray-700">
                          {employee.sundaysWorked + employee.sundaysOff}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {schedule.weeks.some((week) => week.errors.length > 0 || (week.pending?.length ?? 0) > 0) && (
            <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
              <h3 className="font-bold text-amber-900">Validações por semana</h3>
              <div className="mt-3 space-y-3">
                {schedule.weeks.map((week, index) => {
                  const messages = [...week.errors, ...(week.pending ?? [])];
                  if (messages.length === 0) return null;
                  return (
                    <div key={`week-validation-${index}`}>
                      <p className="text-sm font-semibold text-amber-900">{getWeekTitle(index)}</p>
                      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-amber-900">
                        {messages.map((message, messageIndex) => (
                          <li key={`${index}-${messageIndex}`}>{message}</li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {(schedule.pending?.length ?? 0) > 0 && (
            <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
              <h3 className="font-bold text-amber-900">Regras que precisam de atenção</h3>
              <p className="mt-1 text-xs text-amber-800">A escala foi gerada, mas estes pontos não foram atendidos integralmente.</p>
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-900">
                {schedule.pending?.map((message, index) => (
                  <li key={`pending-${index}`}>{message}</li>
                ))}
              </ul>
            </section>
          )}

          {schedule.errors.length > 0 && (
            <section className="rounded-xl border border-rose-200 bg-rose-50 p-5">
              <h3 className="font-bold text-rose-800">
                Pendências gerais da escala
              </h3>

              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-rose-700">
                {schedule.errors.map((message, index) => (
                  <li key={`general-error-${index}`}>{message}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {/* MODAL DO CALENDÁRIO INDIVIDUAL */}

      {selectedEmployee && schedule && (
        <EmployeeMonthlyModal
          key={`${selectedEmployee.employeeId}-${schedule.scheduleId}`}
          employee={selectedEmployee}
          schedule={schedule}
          onClose={() => setSelectedEmployee(null)}
          onEdit={(week, employeeId, employeeName, weekday) => {
            setSelectedEmployee(null);

            handleOpenEdit(
              week,
              employeeId,
              employeeName,
              weekday,
            );
          }}
        />
      )}

      {/* MODAL DE EDIÇÃO ORIGINAL */}

      {editSelection && scheduleId && (
        <ScheduleEditModal
          key={`${editSelection.employeeId}-${editSelection.date}`}
          selection={editSelection}
          employees={employeeOptions}
          scheduleId={scheduleId}
          onClose={() => setEditSelection(null)}
          onSaved={async () => {
            setEditSelection(null);
            setLoading(true);
            setError("");

            try {
              await refreshSchedule();
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : "A alteração foi salva, mas não foi possível atualizar a tela.",
              );
            } finally {
              setLoading(false);
            }
          }}
        />
      )}

      {addingEmployee && schedule && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-3">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Incluir funcionário na escala</h2>
                <p className="mt-1 text-sm text-slate-500">Os funcionários já escalados não terão seus turnos alterados.</p>
              </div>
              <button type="button" onClick={() => setAddingEmployee(false)} className="rounded-lg border px-3 py-1.5 text-sm">Fechar</button>
            </div>

            {availableEmployees.length === 0 ? (
              <p className="mt-5 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Não há funcionários ativos disponíveis para incluir nesta escala.</p>
            ) : (
              <div className="mt-5 space-y-4">
                <label className="block text-sm font-medium text-slate-700">
                  Funcionário
                  <select className="input mt-1" value={addEmployeeId} onChange={(event) => setAddEmployeeId(event.target.value)}>
                    {availableEmployees.map((employee) => (
                      <option key={employee.id} value={employee.id}>{employee.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Primeiro dia na escala
                  <input className="input mt-1" type="date" min={schedulePeriodStart} max={schedulePeriodEnd} value={addEmployeeStartDate} onChange={(event) => setAddEmployeeStartDate(event.target.value)} />
                </label>
                <p className="text-xs text-slate-500">A escala será criada somente a partir desta data. Os horários e folgas do restante da equipe serão preservados; as necessidades de cobertura serão revalidadas e avisadas.</p>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setAddingEmployee(false)} className="rounded-lg border px-4 py-2 text-sm">Cancelar</button>
                  <button type="button" onClick={() => void confirmAddEmployee()} disabled={!addEmployeeId || !addEmployeeStartDate || savingEmployee} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{savingEmployee ? "Incluindo..." : "Incluir na escala"}</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

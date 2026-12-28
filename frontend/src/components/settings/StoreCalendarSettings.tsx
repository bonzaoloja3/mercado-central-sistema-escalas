
import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  CalendarDays,
  Trash2,
  Pencil,
  X,
  Save,
} from "lucide-react";

import {
  storeCalendarService,
  type StoreCalendarSetting,
  type StoreCalendarInput,
  type StoreCalendarType,
} from "../../services/store-calendar.service";

const monthNames = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const weekDays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

type FormState = {
  date: string;
  type: StoreCalendarType;
  additionalDaysOff: 1 | 2;
  openingTime: string;
  closingTime: string;
};

function getLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function minuteToTime(value: number | null): string {
  if (value === null) return "";

  const hours = Math.floor(value / 60);
  const minutes = value % 60;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function timeToMinute(value: string): number | null {
  if (!value) return null;

  const [hours, minutes] = value.split(":").map(Number);

  return hours * 60 + minutes;
}

function createEmptyForm(date = ""): FormState {
  return {
    date,
    type: "NO_OFF",
    additionalDaysOff: 1,
    openingTime: "",
    closingTime: "",
  };
}

function getTypeLabel(type: StoreCalendarType): string {
  switch (type) {
    case "NO_OFF":
      return "Ninguém pode folgar";
    case "HOLIDAY":
      return "Funcionamento especial";
    case "ALL_OFF":
      return "Folga para todos";
  }
}

function getTypeClass(type: StoreCalendarType): string {
  switch (type) {
    case "NO_OFF":
      return "bg-red-50 text-red-700 border-red-200";
    case "HOLIDAY":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "ALL_OFF":
      return "bg-amber-50 text-amber-700 border-amber-200";
  }
}

export default function StoreCalendarSettings() {
  const today = new Date();

  const [currentMonth, setCurrentMonth] = useState(today.getMonth());
  const [currentYear, setCurrentYear] = useState(today.getFullYear());

  const [settings, setSettings] = useState<StoreCalendarSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StoreCalendarSetting | null>(null);
  const [form, setForm] = useState<FormState>(createEmptyForm());

  async function loadSettings() {
    setLoading(true);

    try {
      const data = await storeCalendarService.list(
        currentMonth + 1,
        currentYear
      );

      setSettings(data);
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : "Não foi possível carregar o calendário."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSettings();
  }, [currentMonth, currentYear]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(currentYear, currentMonth, 1);
    const lastDay = new Date(currentYear, currentMonth + 1, 0);

    // Ajusta para a semana começar na segunda-feira.
    const offset = (firstDay.getDay() + 6) % 7;

    const days: Array<Date | null> = [];

    for (let i = 0; i < offset; i++) {
      days.push(null);
    }

    for (let day = 1; day <= lastDay.getDate(); day++) {
      days.push(new Date(currentYear, currentMonth, day));
    }

    while (days.length % 7 !== 0) {
      days.push(null);
    }

    return days;
  }, [currentMonth, currentYear]);

  function changeMonth(direction: number) {
    const date = new Date(currentYear, currentMonth + direction, 1);

    setCurrentMonth(date.getMonth());
    setCurrentYear(date.getFullYear());
  }

  function openNew(date?: string) {
    setEditing(null);
    setForm(createEmptyForm(date ?? getLocalDate(today)));
    setModalOpen(true);
  }

  function openEdit(setting: StoreCalendarSetting) {
    setEditing(setting);

    setForm({
      date: setting.date,
      type: setting.type,
      additionalDaysOff:
        setting.additionalDaysOff === 2 ? 2 : 1,
      openingTime: minuteToTime(setting.openingMinute),
      closingTime: minuteToTime(setting.closingMinute),
    });

    setModalOpen(true);
  }

  function updateForm<K extends keyof FormState>(
    field: K,
    value: FormState[K]
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function handleSave() {
    if (!form.date) {
      alert("Selecione uma data.");
      return;
    }

    let payload: StoreCalendarInput;

    if (form.type === "NO_OFF") {
      payload = {
        date: form.date,
        type: "NO_OFF",
      };
    } else if (form.type === "ALL_OFF") {
      payload = {
        date: form.date,
        type: "ALL_OFF",
        additionalDaysOff: form.additionalDaysOff,
      };
    } else {
      const openingMinute = timeToMinute(form.openingTime);
      const closingMinute = timeToMinute(form.closingTime);

      if (
        (openingMinute === null) !==
        (closingMinute === null)
      ) {
        alert("Informe os horários de abertura e fechamento.");
        return;
      }

      if (
        openingMinute !== null &&
        closingMinute !== null &&
        closingMinute - openingMinute <= 594
      ) {
        alert(
          "Os horários especiais só são necessários quando o expediente ultrapassa 9h54. Para expedientes menores, deixe os horários em branco."
        );
        return;
      }

      payload = {
        date: form.date,
        type: "HOLIDAY",
        openingMinute,
        closingMinute,
      };
    }

    setSaving(true);

    try {
      if (editing) {
        await storeCalendarService.update(editing.id, payload);
      } else {
        await storeCalendarService.create(payload);
      }

      setModalOpen(false);
      setEditing(null);

      await loadSettings();

      alert("Configuração salva com sucesso!");
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar a configuração."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(setting: StoreCalendarSetting) {
    const confirmed = window.confirm(
      `Deseja realmente excluir a configuração do dia ${setting.date.split("-").reverse().join("/")}?`
    );

    if (!confirmed) return;

    try {
      await storeCalendarService.delete(setting.id);
      await loadSettings();
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : "Não foi possível excluir a configuração."
      );
    }
  }

  function getSettingForDate(date: Date) {
    const formatted = getLocalDate(date);

    return settings.find((item) => item.date === formatted);
  }

  const specialCount = settings.length;

  return (
    <div>
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="mb-1 text-sm font-medium text-emerald-700">
            Calendário da loja
          </p>

          <h2 className="text-xl font-bold text-slate-900">
            Datas especiais
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Configure feriados, folgas coletivas e dias em que ninguém poderá folgar.
          </p>
        </div>

        <button
          onClick={() => openNew()}
          className="flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800"
        >
          <Plus size={18} />
          Nova configuração
        </button>
      </div>

      <div className="mb-5 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-500">
            Configurações neste mês
          </p>

          <p className="mt-2 text-3xl font-bold text-slate-900">
            {specialCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-500">
            Mês selecionado
          </p>

          <p className="mt-2 text-xl font-bold text-slate-900">
            {monthNames[currentMonth]} de {currentYear}
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-slate-900">
              {monthNames[currentMonth]} de {currentYear}
            </h3>

            <p className="mt-1 text-xs text-slate-500">
              Selecione um dia para cadastrar uma configuração.
            </p>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => changeMonth(-1)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
              aria-label="Mês anterior"
            >
              <ChevronLeft size={19} />
            </button>

            <button
              onClick={() => changeMonth(1)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
              aria-label="Próximo mês"
            >
              <ChevronRight size={19} />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-slate-500">
            Carregando calendário...
          </div>
        ) : (
          <>
            <div className="grid grid-cols-7 gap-2">
              {weekDays.map((day) => (
                <div
                  key={day}
                  className="py-2 text-center text-xs font-semibold text-slate-400"
                >
                  {day}
                </div>
              ))}

              {calendarDays.map((date, index) => {
                if (!date) {
                  return <div key={`empty-${index}`} />;
                }

                const setting = getSettingForDate(date);
                const isToday =
                  getLocalDate(date) === getLocalDate(today);

                return (
                  <button
                    key={getLocalDate(date)}
                    onClick={() =>
                      setting ? openEdit(setting) : openNew(getLocalDate(date))
                    }
                    className={`group min-h-24 rounded-xl border p-2 text-left transition hover:border-emerald-400 hover:bg-emerald-50/50 sm:min-h-28 ${
                      setting
                        ? getTypeClass(setting.type)
                        : "border-slate-100 bg-white"
                    } ${
                      isToday ? "ring-2 ring-emerald-500 ring-offset-1" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">
                        {date.getDate()}
                      </span>

                      {setting && (
                        <span className="text-[10px] font-bold">
                          <CalendarDays size={13} />
                        </span>
                      )}
                    </div>

                    {setting && (
                      <p className="mt-2 text-[10px] font-semibold leading-tight sm:text-xs">
                        {getTypeLabel(setting.type)}
                      </p>
                    )}

                    {setting?.type === "ALL_OFF" && (
                      <p className="mt-1 text-[10px]">
                        +{setting.additionalDaysOff} folga(s)
                      </p>
                    )}

                    {setting?.type === "HOLIDAY" &&
                      setting.openingMinute !== null &&
                      setting.closingMinute !== null && (
                        <p className="mt-1 text-[10px]">
                          {minuteToTime(setting.openingMinute)} –{" "}
                          {minuteToTime(setting.closingMinute)}
                        </p>
                      )}
                  </button>
                );
              })}
            </div>

            <div className="mt-6 flex flex-wrap gap-4 border-t border-slate-100 pt-4">
              <Legend color="bg-red-500" label="Ninguém pode folgar" />
              <Legend color="bg-blue-500" label="Funcionamento especial" />
              <Legend color="bg-amber-500" label="Folga para todos" />
            </div>
          </>
        )}
      </div>

      {settings.length > 0 && (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="mb-4 font-semibold text-slate-900">
            Configurações cadastradas
          </h3>

          <div className="space-y-3">
            {settings.map((setting) => (
              <div
                key={setting.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-100 p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <p className="font-semibold text-slate-800">
                    {setting.date.split("-").reverse().join("/")}
                  </p>

                  <span
                    className={`mt-1 inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${getTypeClass(setting.type)}`}
                  >
                    {getTypeLabel(setting.type)}
                  </span>

                  {setting.type === "ALL_OFF" && (
                    <p className="mt-1 text-xs text-slate-500">
                      {setting.additionalDaysOff} folga(s) adicional(is) na semana
                    </p>
                  )}

                  {setting.type === "HOLIDAY" &&
                    setting.openingMinute !== null &&
                    setting.closingMinute !== null && (
                      <p className="mt-1 text-xs text-slate-500">
                        {minuteToTime(setting.openingMinute)} às{" "}
                        {minuteToTime(setting.closingMinute)}
                      </p>
                    )}
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => openEdit(setting)}
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                    title="Editar"
                  >
                    <Pencil size={17} />
                  </button>

                  <button
                    onClick={() => handleDelete(setting)}
                    className="rounded-lg border border-red-200 p-2 text-red-600 hover:bg-red-50"
                    title="Excluir"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/50 p-2 sm:items-center sm:p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 p-5">
              <div>
                <h3 className="font-bold text-slate-900">
                  {editing ? "Editar configuração" : "Nova configuração"}
                </h3>

                <p className="mt-1 text-xs text-slate-500">
                  Defina como a loja funcionará nesta data.
                </p>
              </div>

              <button
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
              >
                <X size={19} />
              </button>
            </div>

            <div className="space-y-5 p-5">
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-700">
                  Data
                </span>

                <input
                  type="date"
                  value={form.date}
                  onChange={(e) => updateForm("date", e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none focus:border-emerald-600"
                />
              </label>

              <div>
                <span className="mb-3 block text-sm font-medium text-slate-700">
                  Comportamento da loja
                </span>

                <div className="space-y-2">
                  <TypeOption
                    selected={form.type === "ALL_OFF"}
                    onClick={() => updateForm("type", "ALL_OFF")}
                    title="Folga para todos"
                    description="A loja ficará fechada e todos terão folga coletiva."
                    color="amber"
                  />

                  <TypeOption
                    selected={form.type === "NO_OFF"}
                    onClick={() => updateForm("type", "NO_OFF")}
                    title="Ninguém poderá folgar"
                    description="Todos os funcionários deverão trabalhar nesta data, respeitando as demais regras."
                    color="red"
                  />

                  <TypeOption
                    selected={form.type === "HOLIDAY"}
                    onClick={() => updateForm("type", "HOLIDAY")}
                    title="Funcionamento com horário especial"
                    description="A loja funcionará em um feriado ou data especial."
                    color="blue"
                  />
                </div>
              </div>

              {form.type === "ALL_OFF" && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <label className="block text-sm font-semibold text-amber-900">
                    Folgas adicionais na semana
                  </label>

                  <p className="mb-3 mt-1 text-xs text-amber-800">
                    Informe quantas folgas extras serão consideradas por causa do fechamento.
                  </p>

                  <select
                    value={form.additionalDaysOff}
                    onChange={(e) =>
                      updateForm(
                        "additionalDaysOff",
                        Number(e.target.value) as 1 | 2
                      )
                    }
                    className="w-full rounded-lg border border-amber-200 bg-white px-3 py-3 text-sm outline-none"
                  >
                    <option value={1}>1 folga adicional</option>
                    <option value={2}>2 folgas adicionais</option>
                  </select>
                </div>
              )}

              {form.type === "HOLIDAY" && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                  <h4 className="font-semibold text-blue-900">
                    Horário de funcionamento
                  </h4>

                  <p className="mb-4 mt-1 text-xs leading-relaxed text-blue-800">
                    Se o expediente ultrapassar 9h54, informe os horários especiais de abertura e fechamento. Para expedientes de até 9h54, deixe os campos vazios e o sistema utilizará a distribuição normal.
                  </p>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label>
                      <span className="mb-2 block text-xs font-medium text-blue-900">
                        Abertura
                      </span>

                      <input
                        type="time"
                        value={form.openingTime}
                        onChange={(e) =>
                          updateForm("openingTime", e.target.value)
                        }
                        className="w-full rounded-lg border border-blue-200 bg-white px-3 py-3 text-sm outline-none"
                      />
                    </label>

                    <label>
                      <span className="mb-2 block text-xs font-medium text-blue-900">
                        Fechamento
                      </span>

                      <input
                        type="time"
                        value={form.closingTime}
                        onChange={(e) =>
                          updateForm("closingTime", e.target.value)
                        }
                        className="w-full rounded-lg border border-blue-200 bg-white px-3 py-3 text-sm outline-none"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-100 p-5">
              <button
                onClick={() => setModalOpen(false)}
                disabled={saving}
                className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>

              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                <Save size={17} />
                {saving ? "Salvando..." : "Salvar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Legend({
  color,
  label,
}: {
  color: string;
  label: string;
}) {
  return (
    <div className="flex items-center gap-2 text-xs text-slate-500">
      <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
      {label}
    </div>
  );
}

function TypeOption({
  selected,
  onClick,
  title,
  description,
  color,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  description: string;
  color: "amber" | "red" | "blue";
}) {
  const colors = {
    amber: selected
      ? "border-amber-400 bg-amber-50"
      : "border-slate-200 hover:border-amber-300",
    red: selected
      ? "border-red-400 bg-red-50"
      : "border-slate-200 hover:border-red-300",
    blue: selected
      ? "border-blue-400 bg-blue-50"
      : "border-slate-200 hover:border-blue-300",
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full rounded-xl border p-3 text-left transition ${colors[color]}`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`mt-1 h-4 w-4 shrink-0 rounded-full border-2 ${
            selected
              ? "border-emerald-600 bg-emerald-600 shadow-[inset_0_0_0_3px_white]"
              : "border-slate-300"
          }`}
        />

        <span>
          <span className="block text-sm font-semibold text-slate-800">
            {title}
          </span>

          <span className="mt-1 block text-xs leading-relaxed text-slate-500">
            {description}
          </span>
        </span>
      </div>
    </button>
  );
}

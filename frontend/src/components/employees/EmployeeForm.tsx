import { useEffect, useState } from "react";
import type {
  Employee,
  EmployeeInput,
  Gender,
  EmployeeRole,
  WorkRegime,
  Weekday,
  ShiftPreference,
  EmployeeDateOffRule,
  EmployeeDateOffRuleType
} from "../../types/employee";

const days: { value: Weekday; label: string }[] = [
  { value: "MONDAY", label: "Segunda" },
  { value: "TUESDAY", label: "Terça" },
  { value: "WEDNESDAY", label: "Quarta" },
  { value: "THURSDAY", label: "Quinta" },
  { value: "FRIDAY", label: "Sexta" },
  { value: "SATURDAY", label: "Sábado" },
  { value: "SUNDAY", label: "Domingo" }
];

const empty: EmployeeInput = {
  name: "",
  gender: null,
  role: "OPERATIONAL",
  active: true,
  scheduleUntil: null,
  workRegime: "SIX_BY_ONE",
  daysNotOff: [],
  preferredDayOff: null,
  fixedDayOff: null,
  worksSunday: true,
  sundayAlternation: false,
  shiftPreference: "VARIABLE",
  covers: [],
  cannotHaveDayOffWith: [],
  lunchBreakMinutes: 90,
  dateOffRules: []
};

export default function EmployeeForm({
  employee,
  employees,
  onSave,
  onClose
}: {
  employee: Employee | null;
  employees: Employee[];
  onSave: (data: EmployeeInput) => Promise<void>;
  onClose: () => void;
}) {
  const [form, setForm] = useState<EmployeeInput>(empty);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [cannotOffDate, setCannotOffDate] = useState("");
  const [mustOffDate, setMustOffDate] = useState("");
  const [dateRuleError, setDateRuleError] = useState("");

  useEffect(() => {
    setForm(
      employee
        ? {
            name: employee.name,
            gender: employee.gender,
            role: employee.role,
            active: employee.active,
            scheduleUntil: employee.scheduleUntil ?? null,
            workRegime: employee.workRegime,
            daysNotOff: employee.daysNotOff,
            preferredDayOff: employee.preferredDayOff,
            fixedDayOff: employee.fixedDayOff,
            worksSunday: employee.worksSunday,
            sundayAlternation: employee.sundayAlternation,
            shiftPreference: employee.shiftPreference,
            covers: employee.covers ?? [],
            cannotHaveDayOffWith:
              employee.cannotHaveDayOffWith ?? [],
            lunchBreakMinutes: employee.lunchBreakMinutes ?? 90,
            dateOffRules: (employee.dateOffRules ?? []).map(rule => ({
              date: String(rule.date).slice(0, 10),
              type: rule.type
            }))
          }
        : { ...empty, dateOffRules: [] }
    );

    setCannotOffDate("");
    setMustOffDate("");
    setDateRuleError("");
    setError("");
  }, [employee]);

  function update<K extends keyof EmployeeInput>(
    key: K,
    value: EmployeeInput[K]
  ) {
    setForm(old => ({ ...old, [key]: value }));
  }

  function toggleDay(day: Weekday) {
    update(
      "daysNotOff",
      form.daysNotOff.includes(day)
        ? form.daysNotOff.filter(x => x !== day)
        : [...form.daysNotOff, day]
    );
  }

  function toggleEmployee(
    field: "covers" | "cannotHaveDayOffWith",
    employeeId: string,
    checked: boolean
  ) {
    const current = form[field];

    update(
      field,
      checked
        ? [...current, employeeId]
        : current.filter(id => id !== employeeId)
    );
  }

  function addDateRule(
    date: string,
    type: EmployeeDateOffRuleType
  ) {
    setDateRuleError("");

    if (!date) {
      setDateRuleError("Selecione uma data.");
      return;
    }

    const alreadyExists = form.dateOffRules.some(
      rule => rule.date === date
    );

    if (alreadyExists) {
      setDateRuleError(
        "Essa data já está cadastrada em uma das regras."
      );
      return;
    }

    const newRule: EmployeeDateOffRule = {
      date,
      type
    };

    update("dateOffRules", [
      ...form.dateOffRules,
      newRule
    ]);

    if (type === "CANNOT_OFF") {
      setCannotOffDate("");
    } else {
      setMustOffDate("");
    }
  }

  function removeDateRule(date: string) {
    update(
      "dateOffRules",
      form.dateOffRules.filter(rule => rule.date !== date)
    );
    setDateRuleError("");
  }

  function formatDate(date: string) {
    const [year, month, day] = date.split("-");
    return `${day}/${month}/${year}`;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");

    if (!form.name.trim()) {
      setError("Informe o nome.");
      return;
    }

    setSaving(true);

    try {
      await onSave({
        ...form,
        name: form.name.trim()
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  const availableEmployees = employees.filter(
    e => e.id !== employee?.id && e.active
  );

  const cannotOffRules = form.dateOffRules
    .filter(rule => rule.type === "CANNOT_OFF")
    .sort((a, b) => a.date.localeCompare(b.date));

  const mustOffRules = form.dateOffRules
    .filter(rule => rule.type === "MUST_OFF")
    .sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto overscroll-contain bg-slate-950/50 p-2 py-2 sm:items-center sm:p-3 sm:py-8">
      <form
        onSubmit={submit}
        className="my-auto flex max-h-[calc(100dvh-1rem)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl sm:max-h-[calc(100dvh-4rem)]"
      >
        <header className="flex shrink-0 justify-between gap-3 border-b bg-white p-4 sm:p-6">
          <div>
            <p className="text-xs font-bold uppercase text-emerald-700">
              Cadastro da equipe
            </p>
            <h2 className="mt-1 text-xl font-bold">
              {employee ? "Editar funcionário" : "Novo funcionário"}
            </h2>
          </div>

          <button type="button" onClick={onClose}>
            Fechar
          </button>
        </header>

        <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto overscroll-contain p-4 pb-8 sm:gap-6 sm:p-6 md:grid-cols-2" style={{ WebkitOverflowScrolling: "touch" }}>
          <section className="space-y-4">
            <h3 className="section-title">Dados básicos</h3>

            <Field label="Nome">
              <input
                className="input"
                value={form.name}
                onChange={e => update("name", e.target.value)}
              />
            </Field>

            <Field label="Sexo">
              <select
                className="input"
                value={form.gender ?? ""}
                onChange={e =>
                  update("gender", (e.target.value || null) as Gender | null)
                }
              >
                <option value="">Não informado</option>
                <option value="WOMAN">Mulher</option>
                <option value="MAN">Homem</option>
              </select>
            </Field>

            <Field label="Cargo">
              <select
                className="input"
                value={form.role}
                onChange={e =>
                  update("role", e.target.value as EmployeeRole)
                }
              >
                <option value="OPERATIONAL">Operacional</option>
                <option value="CASHIER">Caixa</option>
                <option value="BOTH">Caixa + Operacional</option>
              </select>
            </Field>

            <Field label="Regime">
              <select
                className="input"
                value={form.workRegime}
                onChange={e =>
                  update("workRegime", e.target.value as WorkRegime)
                }
              >
                <option value="SIX_BY_ONE">6x1</option>
                <option value="FIVE_BY_TWO">5x2</option>
              </select>
            </Field>

            <Field label="Preferência de turno">
              <select
                className="input"
                value={form.shiftPreference}
                onChange={e =>
                  update("shiftPreference", e.target.value as ShiftPreference)
                }
              >
                <option value="VARIABLE">Variável</option>
                <option value="OPENING">Abertura</option>
                <option value="CLOSING">Fechamento</option>
              </select>
            </Field>

            <Field label="Último dia na escala (opcional)">
              <input
                className="input"
                type="date"
                value={form.scheduleUntil ?? ""}
                onChange={e => update("scheduleUntil", e.target.value || null)}
              />
              <p className="mt-1 text-xs text-slate-500">
                Depois dessa data, o funcionário não receberá novos turnos na geração mensal. Útil para férias ou aviso prévio.
              </p>
            </Field>

            <Field label="Intervalo de almoço">
              <select
                className="input"
                value={form.lunchBreakMinutes}
                onChange={e =>
                  update("lunchBreakMinutes", Number(e.target.value) as 60 | 90)
                }
              >
                <option value={60}>1 hora</option>
                <option value={90}>1 hora e 30 minutos</option>
              </select>

              <p className="mt-1 text-xs text-slate-500">
                O gerador utilizará essa configuração para ajustar os horários
                de entrada ou saída, preservando a jornada prevista.
              </p>
            </Field>

            <label className="flex items-center justify-between rounded-xl border p-3 text-sm">
              Funcionário ativo
              <input
                type="checkbox"
                checked={form.active}
                onChange={e => update("active", e.target.checked)}
              />
            </label>
          </section>

          <section className="space-y-4">
            <h3 className="section-title">Folgas e disponibilidade</h3>

            <Field label="Dias em que não deve folgar">
              <p className="mb-2 text-xs text-slate-500">
                Dias da semana que o gerador deve evitar selecionar como folga.
              </p>

              <div className="grid grid-cols-2 gap-2">
                {days.map(day => (
                  <label
                    key={day.value}
                    className="flex items-center gap-2 rounded-lg border p-2 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={form.daysNotOff.includes(day.value)}
                      onChange={() => toggleDay(day.value)}
                    />
                    {day.label}
                  </label>
                ))}
              </div>
            </Field>

            <Field label="Folga preferencial">
              <select
                className="input"
                value={form.preferredDayOff ?? ""}
                onChange={e =>
                  update(
                    "preferredDayOff",
                    (e.target.value || null) as Weekday | null
                  )
                }
              >
                <option value="">Sem preferência</option>
                {days.map(d => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Folga fixa">
              <select
                className="input"
                value={form.fixedDayOff ?? ""}
                onChange={e =>
                  update(
                    "fixedDayOff",
                    (e.target.value || null) as Weekday | null
                  )
                }
              >
                <option value="">Não possui</option>
                {days.map(d => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </Field>

            <div className="rounded-xl border p-3">
              <label className="flex items-center justify-between text-sm">
                Trabalha aos domingos?
                <input
                  type="checkbox"
                  checked={form.worksSunday}
                  onChange={e => {
                    update("worksSunday", e.target.checked);

                    if (!e.target.checked) {
                      update("sundayAlternation", false);
                    }
                  }}
                />
              </label>

              {form.worksSunday && (
                <label className="mt-4 flex items-center justify-between border-t pt-3 text-sm">
                  Domingos alternados
                  <input
                    type="checkbox"
                    checked={form.sundayAlternation}
                    onChange={e =>
                      update("sundayAlternation", e.target.checked)
                    }
                  />
                </label>
              )}
            </div>
          </section>

          {/* CALENDÁRIOS INDIVIDUAIS */}

          <section className="space-y-4 md:col-span-2">
            <div>
              <h3 className="section-title">
                Calendário individual de datas
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Configure exceções para datas específicas. As regras ficam
                vinculadas à data completa, incluindo mês e ano.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {/* NÃO PODE FOLGAR */}

              <div className="rounded-xl border border-red-200 bg-red-50/40 p-4">
                <div className="mb-3">
                  <h4 className="font-semibold text-red-800">
                    Não pode folgar
                  </h4>
                  <p className="mt-1 text-xs text-slate-600">
                    O funcionário deverá trabalhar nessas datas.
                  </p>
                </div>

                <div className="flex gap-2">
                  <input
                    type="date"
                    className="input min-w-0 flex-1 bg-white"
                    value={cannotOffDate}
                    onChange={e => {
                      setCannotOffDate(e.target.value);
                      setDateRuleError("");
                    }}
                  />

                  <button
                    type="button"
                    onClick={() =>
                      addDateRule(cannotOffDate, "CANNOT_OFF")
                    }
                    className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white hover:bg-red-800"
                  >
                    Adicionar
                  </button>
                </div>

                <div className="mt-4 space-y-2">
                  {cannotOffRules.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-red-200 bg-white p-3 text-center text-xs text-slate-500">
                      Nenhuma data cadastrada.
                    </p>
                  ) : (
                    cannotOffRules.map(rule => (
                      <div
                        key={rule.date}
                        className="flex items-center justify-between rounded-lg border border-red-100 bg-white p-3"
                      >
                        <span className="text-sm font-medium text-slate-700">
                          {formatDate(rule.date)}
                        </span>

                        <button
                          type="button"
                          onClick={() => removeDateRule(rule.date)}
                          className="text-xs font-semibold text-red-700 hover:text-red-900"
                        >
                          Remover
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <p className="mt-3 text-xs text-slate-500">
                  {cannotOffRules.length} data(s) cadastrada(s).
                </p>
              </div>

              {/* FOLGA OBRIGATÓRIA */}

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                <div className="mb-3">
                  <h4 className="font-semibold text-emerald-800">
                    Folga obrigatória
                  </h4>
                  <p className="mt-1 text-xs text-slate-600">
                    O funcionário deverá estar de folga nessas datas.
                  </p>
                </div>

                <div className="flex gap-2">
                  <input
                    type="date"
                    className="input min-w-0 flex-1 bg-white"
                    value={mustOffDate}
                    onChange={e => {
                      setMustOffDate(e.target.value);
                      setDateRuleError("");
                    }}
                  />

                  <button
                    type="button"
                    onClick={() =>
                      addDateRule(mustOffDate, "MUST_OFF")
                    }
                    className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    Adicionar
                  </button>
                </div>

                <div className="mt-4 space-y-2">
                  {mustOffRules.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-emerald-200 bg-white p-3 text-center text-xs text-slate-500">
                      Nenhuma data cadastrada.
                    </p>
                  ) : (
                    mustOffRules.map(rule => (
                      <div
                        key={rule.date}
                        className="flex items-center justify-between rounded-lg border border-emerald-100 bg-white p-3"
                      >
                        <span className="text-sm font-medium text-slate-700">
                          {formatDate(rule.date)}
                        </span>

                        <button
                          type="button"
                          onClick={() => removeDateRule(rule.date)}
                          className="text-xs font-semibold text-red-700 hover:text-red-900"
                        >
                          Remover
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <p className="mt-3 text-xs text-slate-500">
                  {mustOffRules.length} data(s) cadastrada(s).
                </p>
              </div>
            </div>

            {dateRuleError && (
              <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                {dateRuleError}
              </p>
            )}

            <p className="text-xs text-slate-500">
              Uma mesma data não pode ser cadastrada nos dois calendários.
            </p>
          </section>

          <section className="md:col-span-2">
            <h3 className="section-title">Cobertura de funcionários</h3>

            <p className="my-2 text-xs text-slate-500">
              Selecione quem este funcionário pode cobrir.
            </p>

            <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
              {availableEmployees.map(e => (
                <label
                  key={e.id}
                  className="flex items-center gap-2 rounded-lg border p-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={form.covers.includes(e.id)}
                    onChange={event =>
                      toggleEmployee("covers", e.id, event.target.checked)
                    }
                  />

                  {e.name}

                  <small className="ml-auto text-slate-400">
                    {e.role === "BOTH" ? "Caixa + Operacional" : e.role === "CASHIER" ? "Caixa" : "Operacional"}
                  </small>
                </label>
              ))}
            </div>
          </section>

          <section className="md:col-span-2">
            <h3 className="section-title">
              Incompatibilidade de folgas
            </h3>

            <p className="my-2 text-xs text-slate-500">
              Selecione os funcionários que não podem ter folga no mesmo dia
              que este funcionário. Essa regra é independente da cobertura.
            </p>

            {availableEmployees.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-slate-500">
                Não há outros funcionários ativos cadastrados.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                {availableEmployees.map(e => (
                  <label
                    key={e.id}
                    className="flex items-center gap-2 rounded-lg border p-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={form.cannotHaveDayOffWith.includes(e.id)}
                      onChange={event =>
                        toggleEmployee(
                          "cannotHaveDayOffWith",
                          e.id,
                          event.target.checked
                        )
                      }
                    />

                    {e.name}

                    <small className="ml-auto text-slate-400">
                      {e.role === "BOTH" ? "Caixa + Operacional" : e.role === "CASHIER" ? "Caixa" : "Operacional"}
                    </small>
                  </label>
                ))}
              </div>
            )}

            {form.cannotHaveDayOffWith.length > 0 && (
              <p className="mt-2 text-xs text-emerald-700">
                {form.cannotHaveDayOffWith.length} incompatibilidade(s)
                selecionada(s).
              </p>
            )}
          </section>
        </div>

        {error && (
          <p className="mx-6 mb-3 rounded bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <footer className="sticky bottom-0 z-10 flex shrink-0 justify-end gap-2 border-t bg-slate-50 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:p-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border bg-white px-4 py-2 text-sm"
          >
            Cancelar
          </button>

          <button
            disabled={saving}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white"
          >
            {saving ? "Salvando..." : "Salvar funcionário"}
          </button>
        </footer>
      </form>
    </div>
  );
}

function Field({
  label,
  children
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-slate-600">
        {label}
      </span>
      {children}
    </label>
  );
}

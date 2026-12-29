
import { useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  Plus,
  Search,
  Users,
  CalendarDays,
  Settings,
  UserRound,
  Store,
  Save,
  LogOut,
  LockKeyhole,
} from "lucide-react";

import EmployeeForm from "./components/employees/EmployeeForm";
import EmployeeList from "./components/employees/EmployeeList";
import SchedulePage from "./pages/SchedulePage";
import StoreCalendarSettings from "./components/settings/StoreCalendarSettings";

import { employeesService } from "./services/employees.service";
import { staffingService } from "./services/staffing.service";
import { clearAuthSession, getAuthSession, login, saveAuthSession } from "./services/api";
import type { AuthSession } from "./services/api";

import type {
  Employee,
  EmployeeInput,
  EmployeeRole,
} from "./types/employee";

type Page = "employees" | "settings" | "schedule";

type StaffingValues = {
  cashiers: number;
  operational: number;
};

type StaffingKey =
  | "MONDAY_OPENING"
  | "MONDAY_CLOSING"
  | "TUESDAY_OPENING"
  | "TUESDAY_CLOSING"
  | "WEDNESDAY_OPENING"
  | "WEDNESDAY_CLOSING"
  | "THURSDAY_OPENING"
  | "THURSDAY_CLOSING"
  | "FRIDAY_OPENING"
  | "FRIDAY_CLOSING"
  | "SATURDAY_OPENING"
  | "SATURDAY_CLOSING"
  | "SUNDAY_UNIVERSAL";

type StaffingSettings = Record<StaffingKey, StaffingValues>;

const zeroStaffing: StaffingValues = {
  cashiers: 0,
  operational: 0,
};

const initialStaffingSettings: StaffingSettings = {
  MONDAY_OPENING: { ...zeroStaffing },
  MONDAY_CLOSING: { ...zeroStaffing },
  TUESDAY_OPENING: { ...zeroStaffing },
  TUESDAY_CLOSING: { ...zeroStaffing },
  WEDNESDAY_OPENING: { ...zeroStaffing },
  WEDNESDAY_CLOSING: { ...zeroStaffing },
  THURSDAY_OPENING: { ...zeroStaffing },
  THURSDAY_CLOSING: { ...zeroStaffing },
  FRIDAY_OPENING: { ...zeroStaffing },
  FRIDAY_CLOSING: { ...zeroStaffing },
  SATURDAY_OPENING: { ...zeroStaffing },
  SATURDAY_CLOSING: { ...zeroStaffing },
  SUNDAY_UNIVERSAL: { ...zeroStaffing },
};

const days = [
  { label: "Segunda-feira", key: "MONDAY" },
  { label: "Terça-feira", key: "TUESDAY" },
  { label: "Quarta-feira", key: "WEDNESDAY" },
  { label: "Quinta-feira", key: "THURSDAY" },
  { label: "Sexta-feira", key: "FRIDAY" },
  { label: "Sábado", key: "SATURDAY" },
] as const;

function Dashboard({ session, onLogout }: { session: AuthSession; onLogout: () => void }) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"ALL" | EmployeeRole>("ALL");

  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);

  const [page, setPage] = useState<Page>("employees");

  const [staffingSettings, setStaffingSettings] =
    useState<StaffingSettings>(initialStaffingSettings);

  const [loadingSettings, setLoadingSettings] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  async function load() {
    setLoading(true);
    setError("");

    try {
      setEmployees(await employeesService.list());
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Falha ao conectar com a API."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(
    () =>
      employees.filter(
        (employee) =>
          (filter === "ALL" || employee.role === filter || employee.role === "BOTH") &&
          employee.name
            .toLocaleLowerCase("pt-BR")
            .includes(search.toLocaleLowerCase("pt-BR"))
      ),
    [employees, filter, search]
  );

  async function saveEmployee(data: EmployeeInput) {
    if (editing) {
      await employeesService.update(editing.id, data);
    } else {
      await employeesService.create(data);
    }

    setModal(false);
    setEditing(null);

    await load();
  }

  async function toggleEmployee(employee: Employee) {
    await employeesService.setActive(employee.id, !employee.active);
    await load();
  }

  async function deleteEmployee(employee: Employee) {
    const confirmed = window.confirm(
      `Excluir ${employee.name} do cadastro?\n\nO funcionário será arquivado e deixará de participar das próximas gerações. As escalas antigas serão preservadas.`
    );
    if (!confirmed) return;

    try {
      await employeesService.remove(employee.id);
      await load();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Não foi possível excluir o funcionário.");
    }
  }

  function openNewEmployee() {
    setEditing(null);
    setModal(true);
  }

  function openEditEmployee(employee: Employee) {
    setEditing(employee);
    setModal(true);
  }

  async function openSettings() {
    setPage("settings");
    setLoadingSettings(true);

    try {
      const settings = await staffingService.list();
      setStaffingSettings(settings);
    } catch (error) {
      console.error("Erro ao carregar configurações:", error);

      alert(
        error instanceof Error
          ? error.message
          : "Não foi possível carregar as configurações."
      );
    } finally {
      setLoadingSettings(false);
    }
  }

  const active = employees.filter((employee) => employee.active);

  const countRole = (role: EmployeeRole) =>
    active.filter((employee) => employee.role === role || employee.role === "BOTH").length;

  function updateStaffing(
    key: StaffingKey,
    field: keyof StaffingValues,
    value: number
  ) {
    setStaffingSettings((current) => ({
      ...current,
      [key]: {
        ...current[key],
        [field]: Math.max(0, Math.min(99, Math.floor(value))),
      },
    }));
  }

  async function handleSaveSettings() {
    setSavingSettings(true);

    try {
      await staffingService.save(staffingSettings);
      alert("Configurações salvas com sucesso!");
    } catch (error) {
      console.error("Erro ao salvar configurações:", error);

      alert(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar as configurações."
      );
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 border-r border-slate-200 bg-white p-6 lg:block">
        <div className="mb-10 flex items-center gap-3">
          <div className="rounded-xl bg-emerald-700 p-3 text-white">
            <CalendarDays size={23} />
          </div>

          <div>
            <b className="text-slate-900">Mercado Central</b>
            <p className="text-xs text-slate-500">
              Gestão de escalas
            </p>
          </div>
        </div>

        <nav className="space-y-2">
          <button
            onClick={() => setPage("employees")}
            className={`flex w-full items-center gap-3 rounded-xl p-3 text-left text-sm font-semibold transition ${
              page === "employees"
                ? "bg-emerald-50 text-emerald-800"
                : "text-slate-500 hover:bg-slate-50"
            }`}
          >
            <Users size={18} />
            Funcionários
          </button>

          <button
            onClick={() => setPage("schedule")}
            className={`flex w-full items-center gap-3 rounded-xl p-3 text-left text-sm font-semibold transition ${
              page === "schedule"
                ? "bg-emerald-50 text-emerald-800"
                : "text-slate-500 hover:bg-slate-50"
            }`}
          >
            <CalendarDays size={18} />
            Escala
          </button>

          <button
            onClick={openSettings}
            className={`flex w-full items-center gap-3 rounded-xl p-3 text-left text-sm font-semibold transition ${
              page === "settings"
                ? "bg-emerald-50 text-emerald-800"
                : "text-slate-500 hover:bg-slate-50"
            }`}
          >
            <Settings size={18} />
            Configurações
          </button>
        </nav>

        <div className="absolute bottom-6 left-6 right-6 border-t border-slate-100 pt-5">
          <p className="text-xs text-slate-400">
            Mercado Central
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Sistema de escalas
          </p>
        </div>
      </aside>

      <main className="mx-auto max-w-7xl px-3 py-4 pb-24 sm:px-5 sm:py-6 lg:ml-60 lg:px-10 lg:pb-6">
        <div className="mb-7 flex flex-col gap-3 rounded-2xl border border-emerald-100 bg-white px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700"><Store size={19} /></div>
            <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Loja conectada</p><p className="text-sm font-bold text-slate-800">{session.store.name}</p></div>
          </div>
          <button onClick={onLogout} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"><LogOut size={15} /> Sair</button>
        </div>
        {page === "employees" ? (
          <>
            <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <p className="mb-1 text-sm font-medium text-emerald-700">
                  Gestão de equipe
                </p>

                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  Funcionários
                </h1>

                <p className="mt-1 text-sm text-slate-500">
                  Cadastre e gerencie os funcionários da loja.
                </p>
              </div>

              <button
                onClick={openNewEmployee}
                className="flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800"
              >
                <Plus size={18} />
                Novo funcionário
              </button>
            </div>

            <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <Stat
                title="Funcionários ativos"
                value={active.length}
                icon={<Users size={20} />}
              />

              <Stat
                title="Caixas"
                value={countRole("CASHIER")}
                icon={<UserRound size={20} />}
              />

              <Stat
                title="Operacionais"
                value={countRole("OPERATIONAL")}
                icon={<Store size={20} />}
              />
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
              <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <h2 className="font-semibold text-slate-900">
                    Equipe cadastrada
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    Consulte, edite, desative ou exclua funcionários.
                  </p>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row">
                  <div className="relative">
                    <Search
                      size={17}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />

                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar funcionário..."
                      className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none transition focus:border-emerald-600 sm:w-64"
                    />
                  </div>

                  <select
                    value={filter}
                    onChange={(e) =>
                      setFilter(e.target.value as "ALL" | EmployeeRole)
                    }
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-600"
                  >
                    <option value="ALL">Todos os cargos</option>
                    <option value="CASHIER">Caixas</option>
                    <option value="OPERATIONAL">Operacionais</option>
                    <option value="BOTH">Caixa + Operacional</option>
                  </select>
                </div>
              </div>

              {error && (
                <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  {error}
                </div>
              )}

              {loading ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  Carregando funcionários...
                </div>
              ) : (
                <EmployeeList
                  employees={filtered}
                  onEdit={openEditEmployee}
                  onToggleActive={toggleEmployee}
                  onDelete={deleteEmployee}
                />
              )}
            </div>
          </>
        ) : page === "schedule" ? (
          <SchedulePage />
        ) : (
          <SettingsPage
            settings={staffingSettings}
            loading={loadingSettings}
            saving={savingSettings}
            onUpdate={updateStaffing}
            onSave={handleSaveSettings}
          />
        )}
      </main>

      {/* Navegação compacta para celulares */}
      <nav className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-slate-200 bg-white/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden" aria-label="Navegação principal">
        <button
          type="button"
          onClick={() => setPage("employees")}
          className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold ${page === "employees" ? "bg-emerald-50 text-emerald-700" : "text-slate-500"}`}
        >
          <Users size={19} />
          Funcionários
        </button>
        <button
          type="button"
          onClick={() => setPage("schedule")}
          className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold ${page === "schedule" ? "bg-emerald-50 text-emerald-700" : "text-slate-500"}`}
        >
          <CalendarDays size={19} />
          Escala
        </button>
        <button
          type="button"
          onClick={openSettings}
          className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold ${page === "settings" ? "bg-emerald-50 text-emerald-700" : "text-slate-500"}`}
        >
          <Settings size={19} />
          Configurações
        </button>
      </nav>

      {modal && (
        <EmployeeForm
          employee={editing}
          employees={employees}
          onSave={saveEmployee}
          onClose={() => {
            setModal(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}


export default function App() {
  const [session, setSession] = useState<AuthSession | null>(() => getAuthSession());

  useEffect(() => {
    const handleExpired = () => setSession(null);
    window.addEventListener("mc-auth-expired", handleExpired);
    return () => window.removeEventListener("mc-auth-expired", handleExpired);
  }, []);

  function handleLogin(nextSession: AuthSession) {
    saveAuthSession(nextSession);
    setSession(nextSession);
  }

  function handleLogout() {
    clearAuthSession();
    setSession(null);
  }

  return session
    ? <Dashboard key={session.store.id} session={session} onLogout={handleLogout} />
    : <LoginPage onLogin={handleLogin} />;
}

function LoginPage({ onLogin }: { onLogin: (session: AuthSession) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loadingLogin, setLoadingLogin] = useState(false);
  const [errorLogin, setErrorLogin] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoadingLogin(true);
    setErrorLogin("");
    try {
      onLogin(await login(username.trim(), password));
    } catch (error) {
      setErrorLogin(error instanceof Error ? error.message : "Não foi possível entrar.");
    } finally {
      setLoadingLogin(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-xl sm:p-9">
        <div className="mb-7 flex items-center gap-3">
          <div className="rounded-2xl bg-emerald-700 p-3 text-white"><CalendarDays size={25} /></div>
          <div><p className="text-lg font-extrabold text-slate-900">Mercado Central</p><p className="text-sm text-slate-500">Sistema de gestão de escalas</p></div>
        </div>
        <h1 className="text-2xl font-bold text-slate-900">Acessar sua loja</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">Entre com o usuário e a senha disponibilizados para sua unidade.</p>
        <form onSubmit={submit} className="mt-7 space-y-4">
          <label className="block"><span className="mb-2 block text-sm font-semibold text-slate-700">Usuário</span><input autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} required className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-50" placeholder="Digite seu usuário" /></label>
          <label className="block"><span className="mb-2 block text-sm font-semibold text-slate-700">Senha</span><input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-50" placeholder="Digite sua senha" /></label>
          {errorLogin && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{errorLogin}</div>}
          <button disabled={loadingLogin} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"><LockKeyhole size={17} />{loadingLogin ? "Entrando..." : "Entrar"}</button>
        </form>
        <div className="mt-7 border-t border-slate-100 pt-5 text-center text-xs text-slate-400">Acesso individual por unidade • Mercado Central</div>
      </div>
    </div>
  );
}

type SettingsPageProps = {
  settings: StaffingSettings;
  loading: boolean;
  saving: boolean;
  onUpdate: (
    key: StaffingKey,
    field: keyof StaffingValues,
    value: number
  ) => void;
  onSave: () => void;
};

function SettingsPage({
  settings,
  loading,
  saving,
  onUpdate,
  onSave,
}: SettingsPageProps) {
  function renderCard(
    title: string,
    key: StaffingKey,
    description?: string
  ) {
    const item = settings[key];

    return (
      <div
        key={key}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="mb-5">
          <h3 className="font-semibold text-slate-900">
            {title}
          </h3>

          {description && (
            <p className="mt-1 text-sm text-slate-500">
              {description}
            </p>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <NumberField
            label="Quantidade de caixas"
            value={item.cashiers}
            onChange={(value) =>
              onUpdate(key, "cashiers", value)
            }
          />

          <NumberField
            label="Quantidade de operacionais"
            value={item.operational}
            onChange={(value) =>
              onUpdate(key, "operational", value)
            }
          />
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="mb-8">
        <p className="mb-1 text-sm font-medium text-emerald-700">
          Parâmetros da loja
        </p>

        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Configurações
        </h1>

        <p className="mt-1 text-sm text-slate-500">
          Defina a equipe mínima e as datas especiais de funcionamento da loja.
        </p>
      </div>

      <section>
        <div className="mb-6 rounded-2xl border border-emerald-100 bg-emerald-50 p-5">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-white p-2 text-emerald-700">
              <Users size={21} />
            </div>

            <div>
              <h2 className="font-semibold text-emerald-900">
                Equipe mínima por período
              </h2>

              <p className="mt-1 text-sm leading-relaxed text-emerald-800">
                Informe quantos caixas e operacionais precisam estar
                trabalhando em cada período. Essas configurações serão
                utilizadas pelo gerador de escalas.
              </p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white py-12 text-center text-sm text-slate-500">
            Carregando configurações salvas...
          </div>
        ) : (
          <>
            <div className="space-y-7">
              {days.map((day) => (
                <section key={day.key}>
                  <div className="mb-3 flex items-center gap-2">
                    <CalendarDays
                      size={18}
                      className="text-emerald-700"
                    />

                    <h2 className="font-semibold text-slate-800">
                      {day.label}
                    </h2>
                  </div>

                  <div className="grid gap-4 xl:grid-cols-2">
                    {renderCard(
                      "Abertura",
                      `${day.key}_OPENING` as StaffingKey,
                      "Quantidade mínima durante o período de abertura."
                    )}

                    {renderCard(
                      "Fechamento",
                      `${day.key}_CLOSING` as StaffingKey,
                      "Quantidade mínima durante o período de fechamento."
                    )}
                  </div>
                </section>
              ))}

              <section>
                <div className="mb-3 flex items-center gap-2">
                  <CalendarDays
                    size={18}
                    className="text-emerald-700"
                  />

                  <h2 className="font-semibold text-slate-800">
                    Domingo
                  </h2>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                  <p className="text-sm text-amber-900">
                    No domingo, a loja terá um único período universal,
                    sem divisão entre abertura e fechamento.
                  </p>
                </div>

                <div className="mt-4">
                  {renderCard(
                    "Horário universal",
                    "SUNDAY_UNIVERSAL",
                    "Quantidade mínima de caixas e operacionais para o domingo."
                  )}
                </div>
              </section>
            </div>

            <div className="mt-8 flex justify-end">
              <button
                onClick={onSave}
                disabled={saving}
                className="flex items-center gap-2 rounded-xl bg-emerald-700 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Save size={18} />
                {saving ? "Salvando..." : "Salvar configurações"}
              </button>
            </div>
          </>
        )}
      </section>

      <div className="my-10 border-t border-slate-200" />

      <section>
        <StoreCalendarSettings />
      </section>
    </>
  );
}

type NumberFieldProps = {
  label: string;
  value: number;
  onChange: (value: number) => void;
};

function NumberField({
  label,
  value,
  onChange,
}: NumberFieldProps) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-medium text-slate-500">
        {label}
      </span>

      <input
        type="number"
        min={0}
        max={99}
        step={1}
        value={value}
        onChange={(e) =>
          onChange(Math.max(0, Math.min(99, Number(e.target.value) || 0)))
        }
        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-800 outline-none transition focus:border-emerald-600 focus:bg-white"
      />
    </label>
  );
}

type StatProps = {
  title: string;
  value: number;
  icon: ReactNode;
};

function Stat({ title, value, icon }: StatProps) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-slate-500">{title}</p>

        <div className="rounded-xl bg-emerald-50 p-2 text-emerald-700">
          {icon}
        </div>
      </div>

      <p className="text-3xl font-bold tracking-tight text-slate-900">
        {value}
      </p>
    </div>
  );
}

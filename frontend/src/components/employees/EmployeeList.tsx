import type { Employee } from "../../types/employee";

const labels: Record<string, string> = {
  MONDAY: "Segunda", TUESDAY: "Terça", WEDNESDAY: "Quarta",
  THURSDAY: "Quinta", FRIDAY: "Sexta", SATURDAY: "Sábado",
  SUNDAY: "Domingo",
};

function roleLabel(role: Employee["role"]) {
  if (role === "BOTH") return "Caixa + Operacional";
  return role === "CASHIER" ? "Caixa" : "Operacional";
}

export default function EmployeeList({
  employees, onEdit, onToggleActive, onDelete,
}: {
  employees: Employee[];
  onEdit: (employee: Employee) => void;
  onToggleActive: (employee: Employee) => void;
  onDelete: (employee: Employee) => void;
}) {
  if (!employees.length) {
    return <p className="p-10 text-center text-sm text-slate-500">Nenhum funcionário cadastrado.</p>;
  }

  return (
    <div className="divide-y">
      {employees.map((employee) => (
        <div key={employee.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <strong>{employee.name}</strong>
            <p className="text-xs text-slate-500">
              {roleLabel(employee.role)} · {employee.workRegime === "SIX_BY_ONE" ? "6x1" : "5x2"} · {employee.gender === "WOMAN" ? "Mulher" : employee.gender === "MAN" ? "Homem" : "Sexo não informado"}
            </p>
            {employee.scheduleUntil && (
              <p className="mt-1 text-xs font-medium text-amber-700">
                Na escala até {employee.scheduleUntil.split("-").reverse().join("/")}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded bg-slate-100 px-2 py-1">Folga: {employee.preferredDayOff ? labels[employee.preferredDayOff] : "A definir"}</span>
            <span className="rounded bg-slate-100 px-2 py-1">{!employee.worksSunday ? "Não trabalha domingo" : employee.sundayAlternation ? "Domingos alternados" : "Domingos flexíveis"}</span>
            <span className={`rounded px-2 py-1 ${employee.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100"}`}>{employee.active ? "Ativo" : "Inativo"}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => onEdit(employee)} className="rounded-lg border px-3 py-2 text-xs">Editar</button>
            <button onClick={() => onToggleActive(employee)} className="rounded-lg border px-3 py-2 text-xs">{employee.active ? "Desativar" : "Ativar"}</button>
            {employee.active && (
              <button onClick={() => onDelete(employee)} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50">
                Excluir
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

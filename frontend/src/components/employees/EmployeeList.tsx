import type { Employee } from "../../types/employee";
const labels: Record<string, string> = { MONDAY: "Segunda", TUESDAY: "Terça", WEDNESDAY: "Quarta", THURSDAY: "Quinta", FRIDAY: "Sexta", SATURDAY: "Sábado", SUNDAY: "Domingo" };
export default function EmployeeList({ employees, onEdit, onToggleActive }: { employees: Employee[]; onEdit: (e: Employee) => void; onToggleActive: (e: Employee) => void }) {
  if (!employees.length) return <p className="p-10 text-center text-sm text-slate-500">Nenhum funcionário cadastrado.</p>;
  return <div className="divide-y">{employees.map(e => <div key={e.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
    <div className="min-w-0 flex-1"><strong>{e.name}</strong><p className="text-xs text-slate-500">{e.role === "CASHIER" ? "Caixa" : "Operacional"} · {e.workRegime === "SIX_BY_ONE" ? "6x1" : "5x2"} · {e.gender === "WOMAN" ? "Mulher" : e.gender === "MAN" ? "Homem" : "Sexo não informado"}</p></div>
    <div className="flex flex-wrap gap-2 text-xs"><span className="rounded bg-slate-100 px-2 py-1">Folga: {e.preferredDayOff ? labels[e.preferredDayOff] : "A definir"}</span><span className="rounded bg-slate-100 px-2 py-1">{!e.worksSunday ? "Não trabalha domingo" : e.sundayAlternation ? "Domingos alternados" : "Domingos flexíveis"}</span><span className={`rounded px-2 py-1 ${e.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100"}`}>{e.active ? "Ativo" : "Inativo"}</span></div>
    <div className="flex gap-2"><button onClick={() => onEdit(e)} className="rounded-lg border px-3 py-2 text-xs">Editar</button><button onClick={() => onToggleActive(e)} className="rounded-lg border px-3 py-2 text-xs">{e.active ? "Desativar" : "Ativar"}</button></div>
  </div>)}</div>;
}

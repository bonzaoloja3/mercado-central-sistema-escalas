import { apiRequest } from "./api";
import type { Employee, EmployeeInput } from "../types/employee";
export const employeesService = {
  list: () => apiRequest<Employee[]>("/api/employees"),
  create: (data: EmployeeInput) => apiRequest<Employee>("/api/employees", { method: "POST", body: JSON.stringify(data) }),
  update: (id: string, data: EmployeeInput) => apiRequest<Employee>(`/api/employees/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  setActive: (id: string, active: boolean) => apiRequest<Employee>(`/api/employees/${id}/active`, { method: "PATCH", body: JSON.stringify({ active }) }),
  remove: (id: string) => apiRequest<Employee>(`/api/employees/${id}`, { method: "DELETE" })
};

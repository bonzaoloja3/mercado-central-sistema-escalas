import { PrismaClient, EmployeeRole } from "@prisma/client";

const prisma = new PrismaClient();

const DEFAULT_STORE_ID = "11111111-1111-4111-8111-111111111111";

const initialEmployees = [
  { name: "Luciene", role: EmployeeRole.OPERATIONAL, worksSunday: false },
  { name: "Claudia", role: EmployeeRole.CASHIER, worksSunday: false },
  { name: "Cris", role: EmployeeRole.OPERATIONAL, worksSunday: true },
  { name: "Danny", role: EmployeeRole.CASHIER, worksSunday: true },
  { name: "Jamile", role: EmployeeRole.CASHIER, worksSunday: true },
  { name: "Melissa", role: EmployeeRole.CASHIER, worksSunday: true },
  { name: "Leandro", role: EmployeeRole.OPERATIONAL, worksSunday: true },
  { name: "Mateus", role: EmployeeRole.OPERATIONAL, worksSunday: true }
];

async function main() {
  for (const employee of initialEmployees) {
    const existing = await prisma.employee.findFirst({ where: { name: employee.name, storeId: DEFAULT_STORE_ID } });
    if (existing) {
      await prisma.employee.update({
        where: { id: existing.id },
        data: {
          storeId: DEFAULT_STORE_ID,
          role: employee.role,
          worksSunday: employee.worksSunday,
          sundayAlternation: false
        }
      });
      continue;
    }

    await prisma.employee.create({
      data: {
        ...employee,
        storeId: DEFAULT_STORE_ID,
        gender: null,
        active: true,
        workRegime: "SIX_BY_ONE",
        daysNotOff: [],
        preferredDayOff: null,
        fixedDayOff: null,
        sundayAlternation: false,
        shiftPreference: "VARIABLE"
      }
    });
  }
  console.log("Equipe inicial cadastrada/atualizada.");
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

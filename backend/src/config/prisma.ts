import { PrismaClient } from "@prisma/client";
import { tenantPrismaExtension } from "../shared/tenant-prisma.js";

const basePrisma = new PrismaClient();

export const prisma = basePrisma.$extends(tenantPrismaExtension);
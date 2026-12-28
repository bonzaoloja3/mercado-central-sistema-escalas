import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/modules/auth/password.js";

const prisma = new PrismaClient();
const stores = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Avenida Princesa Isabel", slug: "avenida-princesa-isabel", username: process.env.STORE1_USERNAME, password: process.env.STORE1_PASSWORD },
  { id: "22222222-2222-4222-8222-222222222222", name: "Rua Di Cavalcanti", slug: "rua-di-cavalcanti", username: process.env.STORE2_USERNAME, password: process.env.STORE2_PASSWORD },
  { id: "33333333-3333-4333-8333-333333333333", name: "Rua Henriqueta de Lisboa", slug: "rua-henriqueta-de-lisboa", username: process.env.STORE3_USERNAME, password: process.env.STORE3_PASSWORD },
];

async function main() {
  for (const item of stores) {
    if (!item.username || !item.password || item.password.length < 10) {
      throw new Error(`Configure STORE${stores.indexOf(item) + 1}_USERNAME e STORE${stores.indexOf(item) + 1}_PASSWORD (mínimo de 10 caracteres).`);
    }
    await prisma.store.upsert({
      where: { slug: item.slug },
      create: { id: item.id, name: item.name, slug: item.slug },
      update: { name: item.name, active: true },
    });
    const passwordHash = await hashPassword(item.password);
    await prisma.user.upsert({
      where: { username: item.username },
      create: { storeId: item.id, username: item.username, passwordHash },
      update: { storeId: item.id, passwordHash, active: true },
    });
    console.log(`Acesso configurado para ${item.name} (usuário: ${item.username}).`);
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => prisma.$disconnect());

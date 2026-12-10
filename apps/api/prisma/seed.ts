import { prisma } from "../src/lib/prisma";

async function main() {
  const workspace = await prisma.workspace.upsert({
    where: { id: "agentsphere-demo" },
    create: {
      id: "agentsphere-demo",
      name: "AgentSphere Demo Workspace",
    },
    update: {
      name: "AgentSphere Demo Workspace",
    },
  });

  console.log("Seeded workspace:", workspace.id);
}

main()
  .catch((error) => {
    console.error("Database seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

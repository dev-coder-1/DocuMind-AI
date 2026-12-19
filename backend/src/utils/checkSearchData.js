
import "dotenv/config";
import prisma from "../config/prisma.js";

try {
  const results = await prisma.$queryRaw`
    SELECT
      d."id" AS "documentId",
      d."name",
      d."userId",
      d."status",
      COUNT(c."id") AS "totalChunks",
      COUNT(c."embedding") AS "embeddedChunks"
    FROM "Document" d
    LEFT JOIN "DocumentChunk" c
      ON c."documentId" = d."id"
    GROUP BY
      d."id",
      d."name",
      d."userId",
      d."status"
    ORDER BY d."createdAt" DESC
  `;

  console.table(
    results.map((doc) => ({
      ...doc,
      totalChunks: Number(doc.totalChunks),
      embeddedChunks: Number(doc.embeddedChunks),
    }))
  );

} catch (error) {
  console.error("Diagnostic failed:", error);
} finally {
  await prisma.$disconnect();
}

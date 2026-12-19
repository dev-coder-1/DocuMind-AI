import "dotenv/config";
import prisma from "../config/prisma.js";

const documentId = "fa793606-5485-4a82-825e-3409595dec5e";

try {
  // Check whether the document exists.
  const documents = await prisma.$queryRaw`
    SELECT "id", "name", "status"
    FROM "Document"
    WHERE "id" = ${documentId}
  `;

  console.log("\nDOCUMENT:");
  console.log(documents);

  // Check chunks belonging to this document.
  const chunks = await prisma.$queryRaw`
    SELECT
      "id",
      "chunkIndex",
      "embedding" IS NOT NULL AS has_embedding
    FROM "DocumentChunk"
    WHERE "documentId" = ${documentId}
    ORDER BY "chunkIndex"
  `;

  console.log("\nCHUNKS:");
  console.log(chunks);

  // Check all documents and their chunk counts.
  const summary = await prisma.$queryRaw`
    SELECT
      d."id",
      d."name",
      d."status",
      COUNT(c."id") AS total_chunks
    FROM "Document" d
    LEFT JOIN "DocumentChunk" c
      ON c."documentId" = d."id"
    GROUP BY d."id", d."name", d."status"
    ORDER BY d."createdAt" DESC
  `;

  console.log("\nALL DOCUMENTS:");
  console.log(summary);

} catch (error) {
  console.error(error);
} finally {
  await prisma.$disconnect();
}
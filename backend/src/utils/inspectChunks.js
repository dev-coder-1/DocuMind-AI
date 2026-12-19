
import "dotenv/config";
import prisma from "../config/prisma.js";

try {
  const chunks = await prisma.$queryRaw`
    SELECT
      d."name" AS "documentName",
      d."userId",
      d."status",
      c."id" AS "chunkId",
      c."chunkIndex",
      c."content",
      c."embedding" IS NOT NULL AS "hasEmbedding",
      vector_dims(c."embedding") AS "dimensions"
    FROM "DocumentChunk" c
    INNER JOIN "Document" d
      ON d."id" = c."documentId"
    ORDER BY d."createdAt" DESC, c."chunkIndex";
  `;

  console.log("\nDOCUMENT CHUNK CONTENT:\n");

  for (const chunk of chunks) {
    console.log("--------------------------------");
    console.log("Document:", chunk.documentName);
    console.log("User ID:", chunk.userId);
    console.log("Status:", chunk.status);
    console.log("Chunk:", chunk.chunkIndex);
    console.log("Has embedding:", chunk.hasEmbedding);
    console.log("Dimensions:", chunk.dimensions);
    console.log("Content:");
    console.log(chunk.content);
  }

} catch (error) {
  console.error("Inspection failed:", error);
} finally {
  await prisma.$disconnect();
}


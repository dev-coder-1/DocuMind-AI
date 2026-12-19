
import "dotenv/config";

import prisma from "../config/prisma.js";
import { generateDocumentEmbeddings } from "../services/document-embedding.service.js";

const documentId = "249eb509-7004-4e8c-9e5d-3c29f9f11586";

try {
  console.log("Starting document embedding test...");

  const totalProcessed = await generateDocumentEmbeddings(documentId);

  console.log("Embedding test completed!");
  console.log("Total embeddings generated:", totalProcessed);

  // Verify embeddings in PostgreSQL
  const results = await prisma.$queryRaw`
    SELECT
      "chunkIndex",
      "content",
      vector_dims("embedding") AS dimensions
    FROM "DocumentChunk"
    WHERE "documentId" = ${documentId}
    ORDER BY "chunkIndex";
  `;

  console.log("Database verification:");
  console.log(results);
} catch (error) {
  console.error("Embedding test failed:", error);
} finally {
  await prisma.$disconnect();
}



import { Prisma } from "@prisma/client";

import embeddingClient from "../config/embeddingClient.js";
import prisma from "../config/prisma.js";

const EMBEDDING_MODEL = "jina-embeddings-v5-text-small";
const EMBEDDING_DIMENSIONS = 1024;
const BATCH_SIZE = 32;

export const generateDocumentEmbeddings = async (
  documentId,
  onProgress = async () => {}
) => {
  const chunks = await prisma.$queryRaw`
    SELECT
      "id",
      "content",
      "chunkIndex"
    FROM "DocumentChunk"
    WHERE "documentId" = ${documentId}
      AND "embedding" IS NULL
    ORDER BY "chunkIndex" ASC
  `;

  if (!chunks.length) {
    console.log("No chunks require embeddings.");
    return 0;
  }

  console.log("Chunks requiring embeddings:", chunks.length);

  let processedCount = 0;

  await onProgress({
    stage: "EMBEDDING",
    completed: 0,
    total: chunks.length,
  });

  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);

    // Generate embeddings.
    const response = await embeddingClient.embeddings.create({
      model: EMBEDDING_MODEL,
      input: batch.map((chunk) => chunk.content),
    });

    if (!Array.isArray(response.data)) {
      throw new Error("Invalid embedding API response");
    }

    // Restore original chunk order.
    const embeddings = [...response.data].sort(
      (a, b) => a.index - b.index
    );

    if (embeddings.length !== batch.length) {
      throw new Error(
        "Embedding count does not match chunk count"
      );
    }

    // Validate and prepare database values.
    const values = batch.map((chunk, index) => {
      const vector = embeddings[index]?.embedding;

      if (
        !Array.isArray(vector) ||
        vector.length !== EMBEDDING_DIMENSIONS
      ) {
        throw new Error(
          `Invalid embedding dimensions for chunk ${chunk.chunkIndex}`
        );
      }

      const vectorValue = `[${vector.join(",")}]`;

      return Prisma.sql`(
        ${chunk.id},
        ${vectorValue}
      )`;
    });

    // Save the complete batch with one UPDATE statement.
    await prisma.$executeRaw`
      UPDATE "DocumentChunk" AS dc
      SET "embedding" = batch_data.embedding::vector
      FROM (
        VALUES ${Prisma.join(values)}
      ) AS batch_data(id, embedding)
      WHERE dc."id" = batch_data.id
        AND dc."documentId" = ${documentId}
    `;

    processedCount += batch.length;

    console.log(
      `Embedded ${processedCount}/${chunks.length} chunks`
    );

    await onProgress({
      stage: "EMBEDDING",
      completed: processedCount,
      total: chunks.length,
    });
  }

  return processedCount;
};

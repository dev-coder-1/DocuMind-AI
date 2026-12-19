
import "dotenv/config";

import { Worker } from "bullmq";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";

import redis from "../config/redis.js";
import prisma from "../config/prisma.js";

import { chunkText, chunkPages } from "../utils/chunkText.js";
import { extractPdfPages } from "../services/pdf-extraction.service.js";
import { generateDocumentEmbeddings } from "../services/document-embedding.service.js";

import {
  downloadObjectToFile,
} from "../services/storage.service.js";

// ==========================================
// TIMING HELPER
// ==========================================

const measureTime = async (label, callback) => {
  const start = performance.now();

  try {
    return await callback();
  } finally {
    const duration = (
      (performance.now() - start) / 1000
    ).toFixed(2);

    console.log(`[TIMING] ${label}: ${duration} seconds`);
  }
};

// ==========================================
// PROGRESS HELPER
// ==========================================

const updateProgress = async (
  job,
  stage,
  completed,
  total
) => {
  const percentage =
    total > 0
      ? Math.round((completed / total) * 100)
      : 0;

  await job.updateProgress({
    stage,
    completed,
    total,
    percentage,
  });

  console.log(
    `[PROGRESS] ${stage}: ${completed}/${total} (${percentage}%)`
  );
};

// ==========================================
// DOCUMENT PROCESSING WORKER
// ==========================================

const documentWorker = new Worker(
  "document-processing",

  async (job) => {
    const totalStart = performance.now();

    const {
      documentId,
      userId,
      fileType,
    } = job.data;

    console.log("\n==================================");
    console.log(`[WORKER] Processing job: ${job.id}`);
    console.log("[WORKER DEBUG] Job data:", job.data);
    console.log("==================================");

    if (!documentId || !fileType) {
      throw new Error(
        "Invalid job payload: documentId or fileType missing"
      );
    }

    let temporaryPath;

    try {
      // ==========================================
      // 1. FETCH DOCUMENT FROM DATABASE
      // ==========================================

      const document = await prisma.document.findUnique({
        where: {
          id: documentId,
        },
        select: {
          id: true,
          userId: true,
          storagePath: true,
          status: true,
          fileType: true,
        },
      });

      console.log(
        "[WORKER DEBUG] Database document:",
        document
      );

      if (!document) {
        throw new Error(
          `Document not found in database: ${documentId}`
        );
      }

      if (userId && document.userId !== userId) {
        throw new Error(
          "Document user ID does not match job user ID"
        );
      }

      if (!document.storagePath) {
        throw new Error(
          `Document ${documentId} has an empty storagePath`
        );
      }

      if (document.fileType !== fileType) {
        throw new Error(
          `File type mismatch: database=${document.fileType}, job=${fileType}`
        );
      }

      // ==========================================
      // 2. CREATE TEMPORARY FILE PATH
      // ==========================================

      const extension = path.extname(document.storagePath);

      temporaryPath = path.join(
        os.tmpdir(),
        `documind-${randomUUID()}${extension}`
      );

      // ==========================================
      // 3. UPDATE DOCUMENT STATUS
      // ==========================================

      await prisma.document.update({
        where: {
          id: documentId,
        },
        data: {
          status: "PROCESSING",
        },
      });

      // ==========================================
      // 4. DOWNLOAD FILE FROM S3
      // ==========================================

      console.log("[WORKER] Downloading document from S3...");
      console.log("[WORKER DEBUG] Storage key:", document.storagePath);

      await measureTime("S3 download", () =>
        downloadObjectToFile(
          document.storagePath,
          temporaryPath
        )
      );

      console.log("[WORKER] S3 download successful");

      // ==========================================
      // 5. EXTRACT AND CHUNK DOCUMENT
      // ==========================================

      let chunks = [];

      if (fileType === "PDF") {
        console.log("[WORKER] Extracting PDF pages...");

        const pages = await measureTime(
          "PDF extraction",
          () =>
            extractPdfPages(
              temporaryPath,
              async (progress) => {
                await updateProgress(
                  job,
                  progress.stage,
                  progress.completed,
                  progress.total
                );
              }
            )
        );

        console.log(
          `[WORKER] Extracted ${pages.length} PDF pages`
        );

        chunks = await measureTime(
          "PDF chunking",
          async () => chunkPages(pages, 1000, 150)
        );

      } else if (fileType === "TXT") {
        console.log("[WORKER] Reading TXT file...");

        const extractedText = await measureTime(
          "TXT extraction",
          () => fs.readFile(temporaryPath, "utf-8")
        );

        chunks = await measureTime(
          "TXT chunking",
          async () =>
            chunkText(extractedText, 1000, 150).map(
              (chunk) => ({
                ...chunk,
                pageNumber: null,
              })
            )
        );

      } else {
        throw new Error(
          `Processing for ${fileType} is not implemented`
        );
      }

      if (!chunks || chunks.length === 0) {
        throw new Error(
          "No chunks generated from document"
        );
      }

      console.log(
        `[WORKER] Generated ${chunks.length} chunks`
      );

      // ==========================================
      // 6. SAVE CHUNKS IN POSTGRESQL
      // ==========================================

      const chunkRecords = chunks.map((chunk) => ({
        documentId,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        pageNumber: chunk.pageNumber,
        startOffset: chunk.startOffset,
        endOffset: chunk.endOffset,
      }));

      await measureTime(
        "Database chunk insertion",
        () =>
          prisma.$transaction(async (tx) => {
            await tx.documentChunk.deleteMany({
              where: {
                documentId,
              },
            });

            await tx.documentChunk.createMany({
              data: chunkRecords,
            });
          })
      );

      console.log("[WORKER] Chunks saved successfully");

      // ==========================================
      // 7. GENERATE EMBEDDINGS
      // ==========================================

      console.log("[WORKER] Generating embeddings...");

      const embeddedCount = await measureTime(
        "Embedding generation",
        () =>
          generateDocumentEmbeddings(
            documentId,
            async (progress) => {
              await updateProgress(
                job,
                progress.stage,
                progress.completed,
                progress.total
              );
            }
          )
      );

      console.log(
        `[WORKER] Embedded chunks: ${embeddedCount}`
      );

      // ==========================================
      // 8. VERIFY EMBEDDINGS
      // ==========================================

      const verification = await prisma.$queryRaw`
        SELECT
          COUNT(*) AS total_chunks,
          COUNT("embedding") AS embedded_chunks
        FROM "DocumentChunk"
        WHERE "documentId" = ${documentId}
      `;

      const totalChunks = Number(
        verification[0].total_chunks
      );

      const totalEmbeddings = Number(
        verification[0].embedded_chunks
      );

      console.log("[WORKER] Verification:", {
        totalChunks,
        totalEmbeddings,
      });

      if (
        totalChunks === 0 ||
        totalChunks !== totalEmbeddings
      ) {
        throw new Error(
          "Embedding verification failed"
        );
      }

      // ==========================================
      // 9. MARK DOCUMENT COMPLETED
      // ==========================================

      await prisma.document.update({
        where: {
          id: documentId,
        },
        data: {
          status: "COMPLETED",
        },
      });

      await updateProgress(
        job,
        "COMPLETED",
        totalChunks,
        totalChunks
      );

      const totalSeconds = (
        (performance.now() - totalStart) / 1000
      ).toFixed(2);

      console.log("==================================");
      console.log("[WORKER] DOCUMENT COMPLETED");
      console.log("[WORKER] Document ID:", documentId);
      console.log("[WORKER] Total chunks:", totalChunks);
      console.log("[WORKER] Total embeddings:", totalEmbeddings);
      console.log("[WORKER] Total time:", totalSeconds, "seconds");
      console.log("==================================");

      return {
        success: true,
        documentId,
        totalChunks,
        totalEmbeddings,
        totalSeconds,
      };

    } catch (error) {
      console.error(
        `[WORKER] Job ${job.id} failed:`,
        error.message
      );

      console.error(error.stack);

      const maximumAttempts = Number(
        job.opts.attempts || 1
      );

      const isFinalAttempt =
        job.attemptsMade + 1 >= maximumAttempts;

      if (isFinalAttempt && documentId) {
        await prisma.document.updateMany({
          where: {
            id: documentId,
            status: {
              not: "COMPLETED",
            },
          },
          data: {
            status: "FAILED",
          },
        }).catch((dbError) => {
          console.error(
            "[WORKER] Status update failed:",
            dbError.message
          );
        });
      }

      throw error;

    } finally {
      // ==========================================
      // 10. CLEAN TEMPORARY FILE
      // ==========================================

      if (temporaryPath) {
        await fs.unlink(temporaryPath).catch((error) => {
          if (error.code !== "ENOENT") {
            console.error(
              "[WORKER] Temporary file cleanup failed:",
              error.message
            );
          }
        });
      }
    }
  },

  {
    connection: redis,

    // Reduced for Render free instance (512 MB RAM)
    concurrency: 1,
  }
);

// ==========================================
// WORKER EVENTS
// ==========================================

documentWorker.on("completed", (job) => {
  console.log(
    `[WORKER] Job ${job.id} completed successfully`
  );
});

documentWorker.on("failed", (job, error) => {
  console.error(
    `[WORKER] Job ${job?.id} failed:`,
    error.message
  );
});

documentWorker.on("error", (error) => {
  console.error("[WORKER] Worker error:", error);
});

console.log("[WORKER] Document processing worker started");

export default documentWorker;

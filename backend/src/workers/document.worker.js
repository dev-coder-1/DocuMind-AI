
import { Worker } from "bullmq";
import fs from "fs/promises";
import { performance } from "node:perf_hooks";

import redis from "../config/redis.js";
import prisma from "../config/prisma.js";

import { chunkText, chunkPages } from "../utils/chunkText.js";
import { extractPdfPages } from "../services/pdf-extraction.service.js";
import { generateDocumentEmbeddings } from "../services/document-embedding.service.js";

// Measure how long each processing stage takes.
const measureTime = async (label, callback) => {
  const start = performance.now();

  try {
    return await callback();
  } finally {
    const seconds = (performance.now() - start) / 1000;

    console.log(
      `[TIMING] ${label}: ${seconds.toFixed(2)} seconds`
    );
  }
};

// Update BullMQ job progress.
const updateProgress = async (job, stage, completed, total) => {
  const percentage =
    total > 0 ? Math.round((completed / total) * 100) : 0;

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

const documentWorker = new Worker(
  "document-processing",
  async (job) => {
    const { documentId, filePath, fileType } = job.data;

    if (!documentId || !filePath || !fileType) {
      throw new Error("Invalid document job payload");
    }

    console.log("\n==================================");
    console.log(`[WORKER] Processing document: ${documentId}`);
    console.log(`[WORKER] File type: ${fileType}`);
    console.log("==================================\n");

    const totalStart = performance.now();

    try {
      await prisma.document.update({
        where: { id: documentId },
        data: { status: "PROCESSING" },
      });

      let chunks = [];

      // STEP 1: Extract PDF or TXT content.
      if (fileType === "PDF") {
        const pages = await measureTime(
          "PDF extraction + OCR",
          () =>
            extractPdfPages(filePath, async (progress) => {
              await updateProgress(
                job,
                progress.stage,
                progress.completed,
                progress.total
              );
            })
        );

        console.log(`[WORKER] Extracted pages: ${pages.length}`);

        // STEP 2: Chunk PDF pages.
        chunks = await measureTime("PDF chunking", async () =>
          chunkPages(pages, 1000, 150)
        );
      } else if (fileType === "TXT") {
        const extractedText = await measureTime(
          "TXT extraction",
          () => fs.readFile(filePath, "utf-8")
        );

        chunks = await measureTime("TXT chunking", async () =>
          chunkText(extractedText, 1000, 150).map((chunk) => ({
            ...chunk,
            pageNumber: null,
          }))
        );
      } else {
        throw new Error(
          `Extraction for ${fileType} is not implemented yet`
        );
      }

      if (!chunks.length) {
        throw new Error("No chunks generated from document");
      }

      console.log(`[WORKER] Generated chunks: ${chunks.length}`);

      // STEP 3: Prepare database records.
      const chunkRecords = chunks.map((chunk) => ({
        documentId,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        pageNumber: chunk.pageNumber,
        startOffset: chunk.startOffset,
        endOffset: chunk.endOffset,
      }));

      // STEP 4: Save chunks in PostgreSQL.
      await measureTime("Database chunk insertion", () =>
        prisma.$transaction(async (tx) => {
          await tx.documentChunk.deleteMany({
            where: { documentId },
          });

          await tx.documentChunk.createMany({
            data: chunkRecords,
          });
        })
      );

      // STEP 5: Generate and store Jina embeddings.
      const embeddedCount = await measureTime(
        "Embedding generation + database updates",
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

      console.log(`[WORKER] Newly embedded chunks: ${embeddedCount}`);

      // STEP 6: Verify embeddings in PostgreSQL.
      const verification = await measureTime(
        "Embedding verification",
        () =>
          prisma.$queryRaw`
            SELECT
              COUNT(*) AS total_chunks,
              COUNT("embedding") AS embedded_chunks,
              COUNT("pageNumber") AS chunks_with_page_number
            FROM "DocumentChunk"
            WHERE "documentId" = ${documentId}
          `
      );

      const totalChunks = Number(verification[0].total_chunks);
      const totalEmbeddings = Number(
        verification[0].embedded_chunks
      );
      const chunksWithPageNumbers = Number(
        verification[0].chunks_with_page_number
      );

      if (
        totalChunks === 0 ||
        totalChunks !== totalEmbeddings
      ) {
        throw new Error(
          `Embedding verification failed. Chunks: ${totalChunks}, Embeddings: ${totalEmbeddings}`
        );
      }

      // STEP 7: Mark document as completed.
      await prisma.document.update({
        where: { id: documentId },
        data: { status: "COMPLETED" },
      });

      await updateProgress(
        job,
        "COMPLETED",
        totalChunks,
        totalChunks
      );

      const totalSeconds =
        (performance.now() - totalStart) / 1000;

      console.log("\n==================================");
      console.log("[WORKER] DOCUMENT PROCESSED SUCCESSFULLY");
      console.log(`[WORKER] Total chunks: ${totalChunks}`);
      console.log(`[WORKER] Embedded chunks: ${totalEmbeddings}`);
      console.log(
        `[WORKER] Chunks with page numbers: ${chunksWithPageNumbers}`
      );
      console.log(
        `[TIMING] TOTAL PROCESSING TIME: ${totalSeconds.toFixed(2)} seconds`
      );
      console.log("==================================\n");

      return {
        success: true,
        documentId,
        totalChunks,
        totalEmbeddings,
        totalSeconds,
      };
    } catch (error) {
      console.error(
        `[WORKER] Processing failed for ${documentId}:`,
        error
      );

      const maximumAttempts = Number(job.opts.attempts || 1);
      const isFinalAttempt =
        job.attemptsMade + 1 >= maximumAttempts;

      if (isFinalAttempt) {
        await prisma.document.update({
          where: { id: documentId },
          data: { status: "FAILED" },
        });

        console.error(
          `[WORKER] Document marked FAILED: ${documentId}`
        );
      } else {
        console.log(
          `[WORKER] Attempt ${job.attemptsMade + 1} failed. BullMQ will retry.`
        );
      }

      throw error;
    }
  },
  {
    connection: redis,
    concurrency: 2,
  }
);

documentWorker.on("completed", (job) => {
  console.log(`[WORKER] Job ${job.id} completed`);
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

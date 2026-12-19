
import path from "path";
import { createHash } from "crypto";
import { createReadStream } from "fs";
import { unlink } from "fs/promises";

import prisma from "../config/prisma.js";
import documentQueue from "../config/document.queue.js";

// ==========================================
// HELPERS
// ==========================================

const calculateFileHash = async (filePath) => {
  const hash = createHash("sha256");

  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }

  return hash.digest("hex");
};

const removeUploadedFile = async (filePath) => {
  if (!filePath) return;

  try {
    await unlink(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("File cleanup failed:", error.message);
    }
  }
};

const createDuplicateError = (document) => {
  const error = new Error(
    `This file has already been uploaded as "${document.name}".`
  );

  error.statusCode = 409;

  error.existingDocument = {
    id: document.id,
    name: document.name,
    fileType: document.fileType,
    status: document.status,
    createdAt: document.createdAt,
  };

  return error;
};

// ==========================================
// UPLOAD DOCUMENT
// ==========================================

export const uploadDocument = async (file, userId) => {
  if (!file) {
    throw Object.assign(
      new Error("Please upload a document"),
      { statusCode: 400 }
    );
  }

  if (!userId) {
    await removeUploadedFile(file.path);

    throw Object.assign(
      new Error("User authentication is required"),
      { statusCode: 401 }
    );
  }

  const extension = path.extname(file.originalname).toLowerCase();

  const fileTypeMap = {
    ".pdf": "PDF",
    ".txt": "TXT",
    ".csv": "CSV",
  };

  const fileType = fileTypeMap[extension];

  if (!fileType) {
    await removeUploadedFile(file.path);

    throw Object.assign(
      new Error("Unsupported document format"),
      { statusCode: 400 }
    );
  }

  let fileHash;
  let documentCreated = false;

  try {
    // 1. Calculate file hash.
    fileHash = await calculateFileHash(file.path);

    // 2. Check existing document.
    const existingDocument = await prisma.document.findFirst({
      where: {
        userId,
        fileHash,
      },
    });

    if (existingDocument) {
      throw createDuplicateError(existingDocument);
    }

    // 3. Save document.
    const document = await prisma.document.create({
      data: {
        userId,
        name: file.originalname,
        fileType,
        fileSize: file.size,
        storagePath: file.path,
        fileHash,
        status: "UPLOADED",
      },
    });

    documentCreated = true;

    // 4. Add background processing job.
    try {
      await documentQueue.add(
        "process-document",
        {
          documentId: document.id,
          userId,
          filePath: file.path,
          fileType,
        },
        {
          attempts: 3,
          backoff: {
            type: "exponential",
            delay: 2000,
          },
          removeOnComplete: 100,
          removeOnFail: 500,
        }
      );
    } catch (error) {
      await prisma.document.update({
        where: { id: document.id },
        data: { status: "FAILED" },
      });

      throw error;
    }

    return document;
  } catch (error) {
    // Concurrent duplicate upload protection.
    if (error.code === "P2002") {
      const existingDocument = await prisma.document.findFirst({
        where: {
          userId,
          fileHash,
        },
      });

      await removeUploadedFile(file.path);

      if (existingDocument) {
        throw createDuplicateError(existingDocument);
      }
    }

    // Duplicate upload.
    if (error.statusCode === 409) {
      await removeUploadedFile(file.path);
      throw error;
    }

    // Remove temporary file only if no database record
    // was created for this upload.
    if (!documentCreated) {
      await removeUploadedFile(file.path);
    }

    throw error;
  }
};

// ==========================================
// DELETE DOCUMENT
// ==========================================

export const deleteUserDocument = async (documentId, userId) => {
  if (!documentId || !userId) {
    throw Object.assign(
      new Error("Document ID and user ID are required"),
      { statusCode: 400 }
    );
  }

  const document = await prisma.document.findFirst({
    where: {
      id: documentId,
      userId,
    },
  });

  if (!document) {
    throw Object.assign(
      new Error("Document not found"),
      { statusCode: 404 }
    );
  }

  if (["UPLOADED", "PROCESSING"].includes(document.status)) {
    throw Object.assign(
      new Error(
        "Document is still processing. Wait until processing finishes before deleting it."
      ),
      { statusCode: 409 }
    );
  }

  // Delete DB record. Related chunks and citations
  // are removed through cascade relations.
  await prisma.document.delete({
    where: {
      id: document.id,
    },
  });

  // Delete physical file.
  await removeUploadedFile(document.storagePath);

  return {
    id: document.id,
    name: document.name,
  };
};

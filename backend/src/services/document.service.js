
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";

import prisma from "../config/prisma.js";
import documentQueue from "../config/document.queue.js";

import {
  uploadObject,
  deleteObject,
} from "./storage.service.js";

// ==========================================
// CALCULATE SHA-256 FILE HASH
// ==========================================

const calculateFileHash = (buffer) => {
  return createHash("sha256")
    .update(buffer)
    .digest("hex");
};

// ==========================================
// DUPLICATE DOCUMENT ERROR
// ==========================================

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
  // 1. Validate uploaded file

  if (!file || !file.buffer) {
    throw Object.assign(
      new Error("Please upload a document"),
      { statusCode: 400 }
    );
  }

  if (!userId) {
    throw Object.assign(
      new Error("User authentication is required"),
      { statusCode: 401 }
    );
  }

  // 2. Determine file type

  const extension = path
    .extname(file.originalname)
    .toLowerCase();

  const fileTypeMap = {
    ".pdf": "PDF",
    ".txt": "TXT",
    ".csv": "CSV",
  };

  const fileType = fileTypeMap[extension];

  if (!fileType) {
    throw Object.assign(
      new Error("Unsupported document format"),
      { statusCode: 400 }
    );
  }

  // 3. Calculate file hash from memory buffer

  const fileHash = calculateFileHash(file.buffer);

  // 4. Check for duplicate document

  const existingDocument = await prisma.document.findFirst({
    where: {
      userId,
      fileHash,
    },
  });

  if (existingDocument) {
    throw createDuplicateError(existingDocument);
  }

  // 5. Generate unique S3 object key

  const objectKey = `${userId}/${randomUUID()}${extension}`;

  let objectUploaded = false;
  let documentCreated = false;

  let document;

  try {
    // 6. Upload file to DBByte S3 storage

    await uploadObject({
      key: objectKey,
      body: file.buffer,
      contentType: file.mimetype,
    });

    objectUploaded = true;

    console.log("[UPLOAD] File uploaded to S3:", objectKey);

    // 7. Create document record in PostgreSQL

    document = await prisma.document.create({
      data: {
        userId,
        name: file.originalname,
        fileType,
        fileSize: file.size,
        storagePath: objectKey,
        fileHash,
        status: "UPLOADED",
      },
    });

    documentCreated = true;

    console.log(
      "[UPLOAD] Document saved in database:",
      document.id
    );

    // 8. Add background processing job to BullMQ

    await documentQueue.add(
      "process-document",
      {
        documentId: document.id,
        userId,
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

    console.log(
      "[UPLOAD] Document queued for processing:",
      document.id
    );

    // 9. Return document

    return document;

  } catch (error) {
    console.error("[UPLOAD] Upload failed:", error.message);

    // Handle concurrent duplicate upload

    if (error.code === "P2002") {
      const duplicate = await prisma.document.findFirst({
        where: {
          userId,
          fileHash,
        },
      });

      if (duplicate) {
        if (objectUploaded) {
          await deleteObject(objectKey).catch((cleanupError) => {
            console.error(
              "[UPLOAD] S3 cleanup failed:",
              cleanupError.message
            );
          });
        }

        throw createDuplicateError(duplicate);
      }
    }

    // If database record was created but queue failed,
    // mark document as FAILED.
    // Keep its S3 object so it can be inspected or retried.

    if (documentCreated && document) {
      await prisma.document.update({
        where: {
          id: document.id,
        },
        data: {
          status: "FAILED",
        },
      }).catch((dbError) => {
        console.error(
          "[UPLOAD] Failed to update document status:",
          dbError.message
        );
      });
    }

    // If database creation failed, remove uploaded S3 object.

    if (objectUploaded && !documentCreated) {
      await deleteObject(objectKey).catch((cleanupError) => {
        console.error(
          "[UPLOAD] S3 cleanup failed:",
          cleanupError.message
        );
      });
    }

    throw error;
  }
};

// ==========================================
// DELETE USER DOCUMENT
// ==========================================

export const deleteUserDocument = async (documentId, userId) => {
  if (!documentId || !userId) {
    throw Object.assign(
      new Error("Document ID and user ID are required"),
      { statusCode: 400 }
    );
  }

  // 1. Find document belonging to logged-in user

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

  // 2. Prevent deletion while processing

  if (
    document.status === "UPLOADED" ||
    document.status === "PROCESSING"
  ) {
    throw Object.assign(
      new Error("Document is still processing"),
      { statusCode: 409 }
    );
  }

  // 3. Delete database record.
  // Related chunks/citations should follow your Prisma
  // relation's configured cascade behavior.

  await prisma.document.delete({
    where: {
      id: document.id,
    },
  });

  // 4. Delete original file from S3

  try {
    await deleteObject(document.storagePath);

    console.log(
      "[DELETE] S3 object deleted:",
      document.storagePath
    );
  } catch (error) {
    console.error(
      "[DELETE] S3 object cleanup failed:",
      error.message
    );
  }

  return {
    id: document.id,
    name: document.name,
  };
};

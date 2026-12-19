
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";

import prisma from "../config/prisma.js";
import documentQueue from "../config/document.queue.js";

import {
  uploadObject,
  deleteObject,
} from "./storage.service.js";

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

export const uploadDocument = async (file, userId) => {
  if (!file?.buffer) {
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

  const extension = path.extname(file.originalname).toLowerCase();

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

  const fileHash = createHash("sha256")
    .update(file.buffer)
    .digest("hex");

  const existingDocument = await prisma.document.findFirst({
    where: {
      userId,
      fileHash,
    },
  });

  if (existingDocument) {
    throw createDuplicateError(existingDocument);
  }

  const objectKey = `${userId}/${randomUUID()}${extension}`;

  let objectUploaded = false;
  let documentCreated = false;
  let document;

  try {
    // 1. Upload the original file to private S3 storage.
    await uploadObject({
      key: objectKey,
      body: file.buffer,
      contentType: file.mimetype,
    });

    objectUploaded = true;

    // 2. Save document metadata and S3 object key.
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

    // 3. Queue processing using the document ID.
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

    return document;
  } catch (error) {
    if (error.code === "P2002") {
      const duplicate = await prisma.document.findFirst({
        where: {
          userId,
          fileHash,
        },
      });

      if (duplicate) {
        if (objectUploaded) {
          await deleteObject(objectKey).catch(console.error);
        }

        throw createDuplicateError(duplicate);
      }
    }

    if (documentCreated && document) {
      await prisma.document.update({
        where: { id: document.id },
        data: { status: "FAILED" },
      }).catch(console.error);
    }

    if (objectUploaded && !documentCreated) {
      await deleteObject(objectKey).catch(console.error);
    }

    throw error;
  }
};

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
      new Error("Document is still processing"),
      { statusCode: 409 }
    );
  }

  // Delete database record first.
  await prisma.document.delete({
    where: { id: document.id },
  });

  // Remove stored object. If this fails, log the orphan
  // for later cleanup rather than restoring the DB record.
  await deleteObject(document.storagePath).catch((error) => {
    console.error(
      `Failed to delete S3 object ${document.storagePath}:`,
      error.message
    );
  });

  return {
    id: document.id,
    name: document.name,
  };
};

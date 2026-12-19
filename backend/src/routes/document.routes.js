
import { Router } from "express";
import { pipeline } from "node:stream/promises";

import prisma from "../config/prisma.js";

import { authenticate } from "../middleware/auth.middleware.js";
import { upload } from "../middleware/upload.middleware.js";

import {
  uploadDocument,
  deleteUserDocument,
} from "../services/document.service.js";

import { getObjectStream } from "../services/storage.service.js";

const router = Router();

router.get("/", authenticate, async (req, res, next) => {
  try {
    const documents = await prisma.document.findMany({
      where: { userId: req.user.id },
      select: {
        id: true,
        name: true,
        fileType: true,
        fileSize: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return res.status(200).json({
      success: true,
      message: "Documents fetched successfully",
      data: documents,
    });
  } catch (error) {
    next(error);
  }
});

router.get("/:id/file", authenticate, async (req, res, next) => {
  try {
    const document = await prisma.document.findFirst({
      where: {
        id: req.params.id,
        userId: req.user.id,
      },
      select: {
        name: true,
        fileType: true,
        storagePath: true,
      },
    });

    if (!document) {
      return res.status(404).json({
        success: false,
        message: "Document not found",
      });
    }

    if (document.fileType !== "PDF") {
      return res.status(400).json({
        success: false,
        message: "Only PDF documents can be previewed",
      });
    }

    const object = await getObjectStream(document.storagePath);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename*=UTF-8''${encodeURIComponent(document.name)}`
    );
    res.setHeader("Cache-Control", "private, no-store");

    await pipeline(object.Body, res);
  } catch (error) {
    if (!res.headersSent) {
      next(error);
    } else {
      res.destroy(error);
    }
  }
});

router.post(
  "/upload",
  authenticate,
  upload.single("document"),
  async (req, res, next) => {
    try {
      const document = await uploadDocument(req.file, req.user.id);

      return res.status(202).json({
        success: true,
        message: "Document uploaded and queued for processing",
        data: {
          id: document.id,
          documentId: document.id,
          name: document.name,
          fileType: document.fileType,
          fileSize: document.fileSize,
          status: document.status,
          createdAt: document.createdAt,
        },
      });
    } catch (error) {
      if (error.statusCode === 409) {
        return res.status(409).json({
          success: false,
          message: error.message,
          existingDocument: error.existingDocument || null,
        });
      }

      next(error);
    }
  }
);

router.delete("/:id", authenticate, async (req, res, next) => {
  try {
    const document = await deleteUserDocument(
      req.params.id,
      req.user.id
    );

    return res.status(200).json({
      success: true,
      message: "Document deleted successfully",
      data: document,
    });
  } catch (error) {
    next(error);
  }
});

export default router;

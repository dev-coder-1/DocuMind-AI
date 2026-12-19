
import { Router } from "express";
import { access } from "fs/promises";


import prisma from "../config/prisma.js";

import { authenticate } from "../middleware/auth.middleware.js";
import { upload } from "../middleware/upload.middleware.js";

import { uploadDocument } from "../services/document.service.js";
import { deleteUserDocument } from "../services/document.service.js";

const router = Router();

// ==========================================
// GET ALL DOCUMENTS FOR LOGGED-IN USER
// GET /api/documents
// ==========================================

router.get("/", authenticate, async (req, res, next) => {
  try {
    const documents = await prisma.document.findMany({
      where: {
        userId: req.user.id,
      },
      select: {
        id: true,
        name: true,
        fileType: true,
        fileSize: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: {
        createdAt: "desc",
      },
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

// ==========================================
// GET PDF FILE
// GET /api/documents/:id/file
// ==========================================

router.get("/:id/file", authenticate, async (req, res, next) => {
  try {
    const { id } = req.params;

    const document = await prisma.document.findFirst({
      where: {
        id,
        userId: req.user.id,
      },
      select: {
        id: true,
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

    await access(document.storagePath);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${encodeURIComponent(document.name)}"`
    );
    res.setHeader("Cache-Control", "private, no-store");

    return res.sendFile(document.storagePath, (error) => {
      if (error && !res.headersSent) {
        next(error);
      }
    });
  } catch (error) {
    if (error.code === "ENOENT") {
      return res.status(404).json({
        success: false,
        message: "PDF file is missing from server storage",
      });
    }

    next(error);
  }
});

// ==========================================
// UPLOAD DOCUMENT
// POST /api/documents/upload
// ==========================================

router.post(
  "/upload",
  authenticate,
  upload.single("document"),
  async (req, res, next) => {
    try {
      const document = await uploadDocument(
        req.file,
        req.user.id
      );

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

// ==========================================
// DEFAULT EXPORT
// ==========================================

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

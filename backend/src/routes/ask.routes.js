
import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { generateRagAnswer } from "../services/rag.service.js";

const router = Router();

router.post("/", authenticate, async (req, res, next) => {
  try {
    const { query, documentId } = req.body;

    if (
      !query ||
      typeof query !== "string" ||
      !query.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid question is required",
      });
    }

    if (
      documentId !== undefined &&
      documentId !== null &&
      (typeof documentId !== "string" || !documentId.trim())
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid document ID is required",
      });
    }

    const result = await generateRagAnswer({
      userId: req.user.id,
      query: query.trim(),
      documentId: documentId || null,
    });

    return res.status(200).json({
      success: true,
      message: "Answer generated successfully",
      data: result,
    });

  } catch (error) {
    next(error);
  }
});

export default router;

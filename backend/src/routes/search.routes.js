
import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { searchDocumentChunks } from "../services/search.service.js";

const router = Router();

router.post("/", authenticate, async (req, res, next) => {
  try {
    const {
      query,
      limit = 15,
      documentId = null,
    } = req.body;

    if (
      !query ||
      typeof query !== "string" ||
      !query.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid search query is required",
      });
    }

    const parsedLimit = Number(limit);

    if (
      !Number.isInteger(parsedLimit) ||
      parsedLimit < 1 ||
      parsedLimit > 20
    ) {
      return res.status(400).json({
        success: false,
        message: "Limit must be an integer between 1 and 20",
      });
    }

    if (
      documentId !== null &&
      (typeof documentId !== "string" || !documentId.trim())
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid document ID is required",
      });
    }

    const results = await searchDocumentChunks({
      userId: req.user.id,
      query: query.trim(),
      limit: parsedLimit,
      documentId,
    });

    return res.status(200).json({
      success: true,
      message: "Semantic search completed",
      data: {
        query: query.trim(),
        documentId,
        totalResults: results.length,
        results,
      },
    });

  } catch (error) {
    next(error);
  }
});

export default router;

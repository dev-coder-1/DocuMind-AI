
import multer from "multer";
import path from "node:path";

const allowedTypes = new Set([".pdf", ".txt", ".csv"]);

const fileFilter = (req, file, cb) => {
  const extension = path.extname(file.originalname).toLowerCase();

  if (!allowedTypes.has(extension)) {
    return cb(
      new Error("Only PDF, TXT and CSV files are allowed")
    );
  }

  cb(null, true);
};

export const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
});

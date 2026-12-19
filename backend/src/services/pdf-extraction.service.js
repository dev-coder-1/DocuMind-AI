
import fs from "fs/promises";
import { PDFParse } from "pdf-parse";

import { splitPdfIntoPages } from "../utils/splitPdf.js";
import { extractPageWithOCR } from "./page-ocr.service.js";

const MIN_TEXT_LENGTH = 30;
const OCR_CONCURRENCY = 2;

// Process OCR requests with controlled concurrency.
const runWithConcurrency = async (
  items,
  concurrency,
  callback
) => {
  const results = new Array(items.length);
  let nextIndex = 0;

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (true) {
        const index = nextIndex++;

        if (index >= items.length) return;

        results[index] = await callback(items[index], index);
      }
    }
  );

  await Promise.all(workers);

  return results;
};

export const extractPdfPages = async (
  filePath,
  onProgress = async () => {}
) => {
  const startTime = performance.now();

  let parser;
  let extractedPages = [];

  // STEP 1: Extract native PDF text.
  try {
    const fileBuffer = await fs.readFile(filePath);

    parser = new PDFParse({
      data: fileBuffer,
    });

    const result = await parser.getText();

    extractedPages = (result.pages || []).map((page) => ({
      pageNumber: page.num,
      text: page.text?.trim() || "",
    }));
  } finally {
    if (parser) {
      await parser.destroy();
    }
  }

  if (!extractedPages.length) {
    throw new Error("No pages could be extracted from the PDF");
  }

  console.log(
    `Native text extraction completed for ${extractedPages.length} pages`
  );

  // STEP 2: Identify pages that need OCR.
  const pagesNeedingOCR = extractedPages.filter(
    (page) =>
      page.text.replace(/\s+/g, "").length < MIN_TEXT_LENGTH
  );

  console.log(
    `Pages requiring OCR: ${pagesNeedingOCR.length}/${extractedPages.length}`
  );

  // STEP 3: If no OCR is required, return immediately.
  if (!pagesNeedingOCR.length) {
    console.log(
      "All pages extracted using native PDF text extraction."
    );

    await onProgress({
      stage: "EXTRACTION",
      completed: extractedPages.length,
      total: extractedPages.length,
    });

    console.log(
      `[PDF] Total extraction time: ${(
        (performance.now() - startTime) / 1000
      ).toFixed(2)} seconds`
    );

    return extractedPages;
  }

  // STEP 4: Split ONLY pages that need OCR.
  const requiredPageNumbers = pagesNeedingOCR.map(
    (page) => page.pageNumber
  );

  await onProgress({
    stage: "OCR",
    completed: 0,
    total: pagesNeedingOCR.length,
  });

  const splitPages = await splitPdfIntoPages(
    filePath,
    requiredPageNumbers
  );

  const splitPageMap = new Map(
    splitPages.map((page) => [
      page.pageNumber,
      page,
    ])
  );

  // STEP 5: OCR selected pages.
  let completedOCR = 0;

  const ocrResults = await runWithConcurrency(
    pagesNeedingOCR,
    OCR_CONCURRENCY,
    async (page) => {
      const pdfPage = splitPageMap.get(page.pageNumber);

      if (!pdfPage) {
        throw new Error(
          `PDF page ${page.pageNumber} could not be located`
        );
      }

      const result = await extractPageWithOCR(
        pdfPage.buffer,
        page.pageNumber
      );

      completedOCR++;

      console.log(
        `OCR completed for page ${page.pageNumber} (${completedOCR}/${pagesNeedingOCR.length})`
      );

      await onProgress({
        stage: "OCR",
        completed: completedOCR,
        total: pagesNeedingOCR.length,
      });

      return result;
    }
  );

  // STEP 6: Merge native text and OCR results.
  const ocrMap = new Map(
    ocrResults.map((page) => [
      page.pageNumber,
      page.text,
    ])
  );

  const finalPages = extractedPages.map((page) => ({
    pageNumber: page.pageNumber,
    text: ocrMap.get(page.pageNumber) || page.text,
  }));

  // STEP 7: Validate extraction.
  const emptyPages = finalPages.filter(
    (page) => !page.text.trim()
  );

  if (emptyPages.length > 0) {
    throw new Error(
      `Text extraction failed for pages: ${emptyPages
        .map((page) => page.pageNumber)
        .join(", ")}`
    );
  }

  const totalSeconds =
    (performance.now() - startTime) / 1000;

  console.log(
    `Total extracted pages: ${finalPages.length}`
  );

  console.log(
    `[PDF] Total extraction + OCR time: ${totalSeconds.toFixed(2)} seconds`
  );

  return finalPages;
};

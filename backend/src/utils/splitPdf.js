
import fs from "fs/promises";
import { PDFDocument } from "pdf-lib";

/**
 * Split only the requested PDF pages.
 *
 * @param {string} filePath
 * @param {number[]} pageNumbers - 1-based page numbers.
 *                                If omitted, split all pages.
 */
export const splitPdfIntoPages = async (
  filePath,
  pageNumbers = null
) => {
  const pdfBuffer = await fs.readFile(filePath);

  const sourcePdf = await PDFDocument.load(pdfBuffer);

  const totalPages = sourcePdf.getPageCount();

  const selectedPages =
    pageNumbers ??
    Array.from({ length: totalPages }, (_, index) => index + 1);

  if (!selectedPages.length) {
    return [];
  }

  // Validate page numbers before processing.
  for (const pageNumber of selectedPages) {
    if (
      !Number.isInteger(pageNumber) ||
      pageNumber < 1 ||
      pageNumber > totalPages
    ) {
      throw new Error(
        `Invalid PDF page number: ${pageNumber}. Total pages: ${totalPages}`
      );
    }
  }

  const pages = [];

  // Create PDFs only for requested pages.
  for (const pageNumber of selectedPages) {
    const singlePagePdf = await PDFDocument.create();

    const [copiedPage] = await singlePagePdf.copyPages(
      sourcePdf,
      [pageNumber - 1]
    );

    singlePagePdf.addPage(copiedPage);

    const pageBytes = await singlePagePdf.save();

    pages.push({
      pageNumber,
      buffer: Buffer.from(pageBytes),
    });
  }

  console.log(
    `PDF split into ${pages.length} selected pages out of ${totalPages}`
  );

  return pages;
};

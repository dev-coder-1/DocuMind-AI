
import React, { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import {
  FileText,
  FileSpreadsheet,
  Send,
  Bot,
  UserRound,
  CheckCircle2,
  Clock3,
  AlertCircle,
  Trash2,
  BrainCircuit,
  Plus,
  FileUp,
  Sparkles,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";

import api, { getErrorMessage } from "../api";

const POLL_INTERVAL = 5000;
const MAX_FILE_SIZE = 10 * 1024 * 1024;

const fmtSize = (bytes = 0) => {
  if (!bytes) return "Unknown size";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
};

const fileIcon = (name = "") =>
  name.toLowerCase().endsWith(".csv")
    ? <FileSpreadsheet size={17} />
    : <FileText size={17} />;

function getServerDocumentId(doc) {
  return doc?.id || doc?.documentId || doc?.document?.id || "";
}

function normalizeDocument(doc) {
  const source = doc?.document || doc;

  return {
    ...source,
    id: getServerDocumentId(source),
    name: source?.name || "Untitled document",
    fileSize: source?.fileSize || source?.size || 0,
    status: source?.status || "UPLOADED",
    fileType: source?.fileType || "PDF",
  };
}

function extractDocuments(response) {
  const payload = response?.data?.data ?? response?.data;

  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.documents)) return payload.documents;

  return [];
}

function isGreeting(text) {
  return /^(hi|hello|hey|good morning|good afternoon|good evening|how are you|thanks|thank you|bye|goodbye)[!.?,\s]*$/i.test(
    text.trim()
  );
}

function greetingResponse(text) {
  const value = text.toLowerCase().trim();

  if (/^(hi|hello|hey)/.test(value)) {
    return "Hello! I'm DocuMind AI. You can chat with me or ask questions about your uploaded documents. What would you like to know?";
  }

  if (value.startsWith("good morning")) {
    return "Good morning! What can I help you with today?";
  }

  if (value.startsWith("good afternoon")) {
    return "Good afternoon! What would you like to explore?";
  }

  if (value.startsWith("good evening")) {
    return "Good evening! I'm ready to help.";
  }

  if (value.startsWith("how are you")) {
    return "I'm doing well and ready to help. What are we working on?";
  }

  if (value.startsWith("thank")) {
    return "You're welcome! Feel free to ask me anything.";
  }

  return "Goodbye! Come back whenever you need help with your documents.";
}

function MarkdownAnswer({ content }) {
  return (
    <div className="markdown-answer">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>
        {content || ""}
      </ReactMarkdown>
    </div>
  );
}

export default function Workspace() {
  const [documents, setDocuments] = useState([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState("");

  const [messages, setMessages] = useState([
    {
      role: "assistant",
      content:
        "Hello! I'm DocuMind AI. Upload a document or start a conversation. I can help you understand your documents and answer questions using their contents.",
    },
  ]);

  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingDocumentId, setDeletingDocumentId] = useState("");
  const [loadingDocuments, setLoadingDocuments] = useState(true);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dragging, setDragging] = useState(false);

  const [previewUrl, setPreviewUrl] = useState("");
  const [previewName, setPreviewName] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);

  const fileRef = useRef(null);
  const chatEnd = useRef(null);
  const previewObjectUrl = useRef(null);
  const previewRequest = useRef(0);

  // ==========================================
  // 1. FETCH DOCUMENTS FROM DATABASE
  // ==========================================

  const fetchDocuments = useCallback(async (showLoading = false) => {
    if (showLoading) setLoadingDocuments(true);

    try {
      const response = await api.get("/documents");

      const serverDocuments = extractDocuments(response)
        .map(normalizeDocument)
        .filter((doc) => doc.id);

      setDocuments(serverDocuments);

      return serverDocuments;
    } catch (err) {
      setError(
        `Could not load your document library: ${getErrorMessage(err)}`
      );

      return null;
    } finally {
      if (showLoading) setLoadingDocuments(false);
    }
  }, []);

  useEffect(() => {
    fetchDocuments(true);
  }, [fetchDocuments]);

  // ==========================================
  // 2. POLL DOCUMENT PROCESSING STATUS
  // ==========================================

  useEffect(() => {
    const hasPendingDocuments = documents.some((doc) =>
      ["UPLOADED", "PROCESSING"].includes(doc.status)
    );

    if (!hasPendingDocuments) return;

    const interval = setInterval(() => {
      fetchDocuments(false);
    }, POLL_INTERVAL);

    return () => clearInterval(interval);
  }, [documents, fetchDocuments]);

  // ==========================================
  // 3. AUTO-SCROLL CHAT
  // ==========================================

  useEffect(() => {
    chatEnd.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, busy]);

  // ==========================================
  // 4. CLEAN UP PDF PREVIEW
  // ==========================================

  const clearPreview = useCallback(() => {
    previewRequest.current += 1;

    if (previewObjectUrl.current) {
      URL.revokeObjectURL(previewObjectUrl.current);
      previewObjectUrl.current = null;
    }

    setPreviewUrl("");
    setPreviewName("");
    setPreviewLoading(false);
  }, []);

  useEffect(() => {
    return () => {
      if (previewObjectUrl.current) {
        URL.revokeObjectURL(previewObjectUrl.current);
      }
    };
  }, []);

  // ==========================================
  // 5. LOAD PDF FROM BACKEND
  // ==========================================

  const loadPdfPreview = useCallback(
    async (doc) => {
      clearPreview();

      if (!doc) return;

      setPreviewName(doc.name || "Document preview");

      if (doc.fileType !== "PDF") {
        return;
      }

      const documentId = getServerDocumentId(doc);

      if (!documentId) {
        setError("This document does not have a valid database ID.");
        return;
      }

      const requestId = previewRequest.current;

      setPreviewLoading(true);

      try {
        const response = await api.get(
          `/documents/${encodeURIComponent(documentId)}/file`,
          {
            responseType: "blob",
          }
        );

        if (requestId !== previewRequest.current) return;

        const blob = new Blob([response.data], {
          type: "application/pdf",
        });

        const url = URL.createObjectURL(blob);

        previewObjectUrl.current = url;
        setPreviewUrl(url);
      } catch (err) {
        if (requestId !== previewRequest.current) return;

        setError(
          `Could not load PDF preview: ${getErrorMessage(err)}`
        );
      } finally {
        if (requestId === previewRequest.current) {
          setPreviewLoading(false);
        }
      }
    },
    [clearPreview]
  );

  // ==========================================
  // 6. SELECT DOCUMENT
  // ==========================================

  const selectDocument = (doc) => {
    const documentId = getServerDocumentId(doc);

    if (!documentId) {
      setError("This document has no valid database ID.");
      return;
    }

    setError("");
    setSelectedDocumentId(documentId);

    loadPdfPreview(doc);
  };

  const changeSearchScope = (documentId) => {
    setError("");
    setSelectedDocumentId(documentId);

    if (!documentId) {
      clearPreview();
      return;
    }

    const doc = documents.find(
      (item) => getServerDocumentId(item) === documentId
    );

    if (doc) {
      loadPdfPreview(doc);
    }
  };

  // ==========================================
  // 7. UPLOAD DOCUMENTS
  // ==========================================

  const uploadFiles = async (fileList) => {
    const files = Array.from(fileList || []);

    if (!files.length) return;

    setError("");
    setNotice("");
    setUploading(true);

    try {
      for (const file of files) {
        const extension = file.name.split(".").pop().toLowerCase();

        if (!["pdf", "txt", "csv"].includes(extension)) {
          setError(
            `${file.name}: only PDF, TXT and CSV files are supported.`
          );
          continue;
        }

        if (file.size > MAX_FILE_SIZE) {
          setError(`${file.name}: maximum file size is 10 MB.`);
          continue;
        }

        try {
          const form = new FormData();
          form.append("document", file);

          const response = await api.post("/documents/upload", form);

          const payload =
            response.data?.data?.document ||
            response.data?.data ||
            response.data;

          const uploadedDoc = normalizeDocument(payload);

          if (!uploadedDoc.id) {
            throw new Error(
              "The upload API did not return a document ID."
            );
          }

          setSelectedDocumentId(uploadedDoc.id);

          setNotice(
            `${file.name} uploaded. Processing has been queued.`
          );

          await fetchDocuments(false);
          await loadPdfPreview(uploadedDoc);
        } catch (err) {
          // Duplicate upload errors are displayed here.
          setError(`${file.name}: ${getErrorMessage(err)}`);
        }
      }
    } finally {
      setUploading(false);

      if (fileRef.current) {
        fileRef.current.value = "";
      }
    }
  };

  // ==========================================
  // 8. PERMANENTLY DELETE DOCUMENT
  // ==========================================

  const removeFromView = async (doc) => {
    const documentId = getServerDocumentId(doc);

    if (!documentId) {
      setError("Invalid document ID.");
      return;
    }

    if (deletingDocumentId) return;

    const confirmed = window.confirm(
      `Permanently delete "${doc.name}" and its indexed content? This action cannot be undone.`
    );

    if (!confirmed) return;

    setError("");
    setNotice("");
    setDeletingDocumentId(documentId);

    try {
      // Delete from backend database and physical storage.
      await api.delete(
        `/documents/${encodeURIComponent(documentId)}`
      );

      // Remove from frontend state only after backend success.
      setDocuments((prev) =>
        prev.filter(
          (item) => getServerDocumentId(item) !== documentId
        )
      );

      // Clear selected document and PDF preview.
      if (selectedDocumentId === documentId) {
        setSelectedDocumentId("");
        clearPreview();
      }

      setNotice(
        `"${doc.name}" was permanently deleted from your document library.`
      );
    } catch (err) {
      setError(
        `Could not delete ${doc.name}: ${getErrorMessage(err)}`
      );
    } finally {
      setDeletingDocumentId("");
    }
  };

  // ==========================================
  // 9. DOCUMENT STATUS ICON
  // ==========================================

  const statusIcon = (status) => {
    if (status === "COMPLETED") {
      return <CheckCircle2 size={14} />;
    }

    if (status === "FAILED") {
      return <AlertCircle size={14} />;
    }

    return <Clock3 size={14} />;
  };

  // ==========================================
  // 10. ASK DOCUMIND AI
  // ==========================================

  const ask = async (event) => {
    event?.preventDefault();

    const text = query.trim();

    if (!text || busy) return;

    setQuery("");
    setError("");

    setMessages((prev) => [
      ...prev,
      {
        role: "user",
        content: text,
      },
    ]);

    // Handle greetings without RAG.
    if (isGreeting(text)) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: greetingResponse(text),
        },
      ]);

      return;
    }

    // Validate selected document.
    if (selectedDocumentId) {
      const selectedDoc = documents.find(
        (doc) => getServerDocumentId(doc) === selectedDocumentId
      );

      if (!selectedDoc) {
        setError(
          "The selected document is not in your current library. Refresh your documents and try again."
        );
        return;
      }

      if (selectedDoc.status !== "COMPLETED") {
        const statusMessage =
          selectedDoc.status === "FAILED"
            ? "This document failed processing. Check the worker logs."
            : "This document is still processing. Wait until its status becomes COMPLETED.";

        setError(statusMessage);
        return;
      }
    }

    setBusy(true);

    try {
      const body = {
        query: text,
      };

      // Send only the real database document ID.
      if (selectedDocumentId) {
        body.documentId = selectedDocumentId;
      }

      console.log("DocuMind API request:", body);

      const response = await api.post("/ask", body);

      const result = response.data?.data || response.data;

      if (!result?.answer) {
        throw new Error("The server returned an empty answer.");
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: result.answer,
          citations: result.citations || [],
        },
      ]);
    } catch (err) {
      const errorMessage = getErrorMessage(err);

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `I couldn't process your question. ${errorMessage}`,
          failed: true,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  // ==========================================
  // 11. DERIVED DOCUMENT DATA
  // ==========================================

  const completedCount = documents.filter(
    (doc) => doc.status === "COMPLETED"
  ).length;

  // ==========================================
  // 12. UI
  // ==========================================

  return (
    <div className="workspace-page document-workspace">

      {/* Heading */}
      <div className="document-workspace-heading">
        <div>
          <div className="eyebrow">DOCUMIND AI WORKSPACE</div>
          <h1>Chat with your documents</h1>
          <p>
            Upload files, explore their contents and ask questions.
          </p>
        </div>

        <div className="heading-chip">
          <span className="status-dot" /> AI Assistant
        </div>
      </div>

      {/* Notifications */}
      {notice && (
        <div className="notice-box">
          <CheckCircle2 size={16} />
          {notice}
          <button onClick={() => setNotice("")}>
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="error-box">
          <AlertCircle size={16} />
          {error}
          <button onClick={() => setError("")}>
            Dismiss
          </button>
        </div>
      )}

      <div className="document-workspace-grid">

        {/* LEFT: Document library and PDF viewer */}
        <section className="document-side">

          <div className="document-side-header">
            <div>
              <span className="eyebrow">YOUR DOCUMENTS</span>
              <b>Document library</b>
              <span className="document-library-count">
                {completedCount} of {documents.length} ready
              </span>
            </div>

            <button
              className="new-upload-button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
            >
              <Plus size={16} /> Upload
            </button>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.txt,.csv"
            multiple
            hidden
            onChange={(e) => uploadFiles(e.target.files)}
          />

          {/* Upload dropzone */}
          <div
            className={`workspace-dropzone ${
              dragging ? "dragging" : ""
            }`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              uploadFiles(e.dataTransfer.files);
            }}
          >
            <FileUp size={23} />
            <b>Drop your files here</b>
            <span>PDF, TXT and CSV · Maximum 10 MB</span>

            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? "Uploading..." : "Browse files"}
            </button>
          </div>

          {/* Document list */}
          <div className="workspace-document-list">

            {loadingDocuments ? (
              <div className="empty-small">
                Loading your documents...
              </div>
            ) : documents.length === 0 ? (
              <div className="empty-small">
                Your uploaded documents will appear here.
              </div>
            ) : (
              documents.map((doc) => {
                const documentId = getServerDocumentId(doc);
                const isDeleting =
                  deletingDocumentId === documentId;

                return (
                  <div
                    key={documentId}
                    className={`workspace-document-item ${
                      selectedDocumentId === documentId
                        ? "selected"
                        : ""
                    }`}
                  >
                    <button
                      className="workspace-document-select"
                      onClick={() => selectDocument(doc)}
                      disabled={isDeleting}
                    >
                      <span className="file-icon">
                        {fileIcon(doc.name)}
                      </span>

                      <span className="document-meta">
                        <b title={doc.name}>{doc.name}</b>
                        <span>
                          {fmtSize(doc.fileSize)} · {doc.status}
                        </span>
                      </span>

                      <span
                        className={`status-icon ${String(
                          doc.status
                        ).toLowerCase()}`}
                      >
                        {statusIcon(doc.status)}
                      </span>
                    </button>

                    <button
                      className="icon-button remove-button"
                      title="Permanently delete document"
                      onClick={() => removeFromView(doc)}
                      disabled={isDeleting || Boolean(deletingDocumentId)}
                    >
                      {isDeleting ? (
                        <RefreshCw size={14} />
                      ) : (
                        <Trash2 size={14} />
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* PDF preview */}
          <div className="pdf-viewer-panel">
            <div className="pdf-viewer-heading">
              <FileText size={16} />
              <b>{previewName || "Document preview"}</b>

              {previewLoading && (
                <RefreshCw size={14} className="spin-icon" />
              )}
            </div>

            {previewLoading ? (
              <div className="pdf-viewer-empty">
                <RefreshCw size={30} />
                <b>Loading document...</b>
              </div>
            ) : previewUrl ? (
              <iframe
                title="PDF document preview"
                src={previewUrl}
                className="pdf-viewer-frame"
              />
            ) : (
              <div className="pdf-viewer-empty">
                <FileText size={38} />
                <b>
                  {previewName
                    ? "Preview unavailable"
                    : "No PDF selected"}
                </b>
                <span>
                  Select a PDF from your library to preview it.
                </span>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT: AI chat */}
        <section className="document-chat-side">

          <div className="document-chat-header">
            <div className="assistant-avatar">
              <BrainCircuit size={19} />
            </div>

            <div>
              <b>DocuMind AI</b>
              <span>Document intelligence assistant</span>
            </div>

            <span className="live-label">
              <i /> READY
            </span>
          </div>

          {/* Search scope */}
          <div className="document-chat-scope">
            <span>SEARCH SCOPE</span>

            <select
              value={selectedDocumentId}
              onChange={(e) => changeSearchScope(e.target.value)}
            >
              <option value="">All uploaded documents</option>

              {documents
                .filter((doc) => getServerDocumentId(doc))
                .map((doc) => (
                  <option
                    key={getServerDocumentId(doc)}
                    value={getServerDocumentId(doc)}
                  >
                    {doc.name} ({doc.status})
                  </option>
                ))}
            </select>
          </div>

          {/* Messages */}
          <div className="document-chat-messages">

            {messages.map((message, index) => (
              <div
                className={`message-row ${message.role}`}
                key={index}
              >
                <div className={`message-avatar ${message.role}`}>
                  {message.role === "assistant"
                    ? <Bot size={16} />
                    : <UserRound size={16} />}
                </div>

                <div className="message-content">
                  <div className="message-sender">
                    {message.role === "assistant"
                      ? "DOCUMIND AI"
                      : "YOU"}
                  </div>

                  <div
                    className={`bubble ${
                      message.failed ? "bubble-error" : ""
                    }`}
                  >
                    {message.role === "assistant"
                      ? (
                        <MarkdownAnswer content={message.content} />
                      )
                      : message.content}
                  </div>

                  {/* Citations */}
                  {message.citations?.length > 0 && (
                    <div className="citations">
                      <div className="citation-heading">
                        SOURCES USED · {message.citations.length}
                      </div>

                      {message.citations.map((citation, i) => (
                        <div
                          className="citation-item"
                          key={citation.chunkId || i}
                        >
                          <FileText size={15} />

                          <div>
                            <b>{citation.documentName}</b>
                            <span>
                              {citation.pageNumber
                                ? `Page ${citation.pageNumber}`
                                : "Page unavailable"}
                              {" · "}Chunk {citation.chunkIndex}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {busy && (
              <div className="message-row assistant">
                <div className="message-avatar assistant">
                  <Bot size={16} />
                </div>

                <div className="message-content">
                  <div className="message-sender">
                    DOCUMIND AI
                  </div>

                  <div className="bubble typing">
                    <span /><span /><span />
                    Searching and reading your documents...
                  </div>
                </div>
              </div>
            )}

            <div ref={chatEnd} />
          </div>

          {/* Suggestions */}
          <div className="document-chat-suggestions">
            <button
              onClick={() => setQuery("Summarize this document")}
            >
              <Sparkles size={13} /> Summarize document
            </button>

            <button
              onClick={() => setQuery("What are the key points?")}
            >
              Key points
            </button>
          </div>

          {/* Composer */}
          <form
            className="document-chat-composer"
            onSubmit={ask}
          >
            <textarea
              rows={1}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  ask();
                }
              }}
              placeholder="Ask anything about your documents, or just say hello..."
            />

            <button
              type="submit"
              disabled={!query.trim() || busy}
            >
              <Send size={17} />
            </button>
          </form>

          <div className="document-chat-footer">
            <span>
              <ShieldCheck size={13} />
              Answers grounded in your documents when relevant
            </span>

            <span>Enter to send</span>
          </div>
        </section>
      </div>
    </div>
  );
}

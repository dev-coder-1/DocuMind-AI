# DocuMind AI

### Your documents. Your knowledge. One intelligent workspace.

DocuMind AI is an AI-powered document intelligence platform that allows users to upload documents, search their contents, and ask natural-language questions with context-grounded answers.

Instead of manually reading lengthy documents, users can interact with their content through an AI assistant powered by Retrieval-Augmented Generation (RAG).

<p align="center">
  <a href="https://docu-mind-ai-eta.vercel.app/">
    <strong>🚀 Live Demo</strong>
  </a>
</p>

---

## Application Preview

<!-- Add real application screenshots here -->

| Workspace | Document Library |
|---|---|
| ![Workspace](docs/screenshots/workspace.png) | ![Documents](docs/screenshots/documents.png) |

| PDF Preview | AI Chat |
|---|---|
| ![PDF Preview](docs/screenshots/document-preview.png) | ![AI Chat](docs/screenshots/ai-chat.png) |

---

## Features

- **Authentication:** User registration and login using JWT and bcrypt.
- **Document Upload:** Upload PDF and TXT files.
- **Document Management:** User-specific document library.
- **Background Processing:** Asynchronous processing using BullMQ and Redis.
- **Text Extraction:** Extract content from PDFs and text files.
- **OCR Support:** Extract text from scanned PDF pages.
- **Text Chunking:** Split extracted content into manageable chunks with source offsets.
- **Vector Embeddings:** Generate 1024-dimensional embeddings using Jina AI.
- **Semantic Search:** Retrieve relevant content using PostgreSQL and pgvector.
- **AI-Powered Q&A:** Ask natural-language questions using Google Gemini.
- **Source References:** Ground answers in retrieved document context.
- **PDF Preview:** View uploaded documents within the application.
- **Cloud Storage:** Store uploaded documents using S3-compatible object storage.

---

## System Architecture

```mermaid
flowchart TD
    A[React Frontend] --> B[Express API]
    B --> C[Neon PostgreSQL]
    B --> D[DBByte S3 Storage]
    B --> E[Upstash Redis]
    E --> F[BullMQ Worker]
    F --> D
    F --> G[PDF and OCR Extraction]
    G --> H[Text Chunking]
    H --> I[Jina AI Embeddings]
    I --> C
    J[User Question] --> B
    B --> K[Vector Search - pgvector]
    K --> L[Retrieved Context]
    L --> M[Google Gemini]
    M --> N[Answer with Sources]
```

## Document Processing Pipeline

1. User uploads a document through the frontend.
2. Express API validates the request.
3. The document is uploaded to DBByte S3 storage.
4. A background job is added to BullMQ.
5. Redis manages the job queue.
6. The worker downloads and extracts document content.
7. Extracted text is divided into chunks.
8. Jina AI generates vector embeddings.
9. Chunks and embeddings are stored in PostgreSQL.
10. User questions trigger semantic retrieval and AI-generated answers.

---

## Technology Stack

| Category | Technology |
|---|---|
| Frontend | React, Vite, JavaScript |
| Backend | Node.js, Express.js |
| Authentication | JWT, bcrypt |
| Database | PostgreSQL, Neon |
| ORM | Prisma |
| Vector Database Extension | pgvector |
| Queue Management | BullMQ |
| Redis Hosting | Upstash |
| Object Storage | DBByte S3-compatible storage |
| Embeddings and OCR | Jina AI |
| LLM | Google Gemini |
| Frontend Deployment | Vercel |
| Backend Deployment | Render |
| Version Control | Git, GitHub |

---

## Engineering Concepts

This project demonstrates practical implementation of:

- REST API development
- Authentication and authorization
- Asynchronous background jobs
- Redis-backed job queues
- PostgreSQL database design
- Vector embeddings and similarity search
- Document processing pipelines
- S3-compatible object storage
- Error handling and job retries
- Cloud deployment and environment configuration

---

## Running Locally

### 1. Clone the repository

```bash
git clone https://github.com/dev-coder-1/DocuMind-AI.git
cd DocuMind-AI
```

### 2. Backend setup

```bash
cd backend
npm install
npx prisma generate
npx prisma migrate deploy
npm run dev
```

Configure the required backend environment variables before starting the application.

### 3. Frontend setup

```bash
cd ../documind-frontend
npm install
npm run dev
```

Configure the frontend API URL:

```env
VITE_API_URL=http://localhost:5000/api
```

### Environment Variables

The backend requires configuration for:

- PostgreSQL connection
- Redis connection
- S3-compatible storage credentials
- Jina AI API key
- Google Gemini API key
- JWT secret

Never commit `.env` files or API credentials to GitHub.

---

## Deployment Architecture

| Service | Responsibility |
|---|---|
| Vercel | React frontend hosting |
| Render | Express API and background worker |
| Neon | PostgreSQL database hosting |
| Upstash | Redis hosting |
| DBByte | S3-compatible document storage |
| Jina AI | Embeddings and OCR |
| Google Gemini | AI question answering |

**Deployment note:** The current free-tier backend runs the API and BullMQ worker in the same Render service. The service may spin down during inactivity, so continuous background processing is not guaranteed.

---

## Future Improvements

DocuMind AI is an evolving project. Planned improvements include:

- CSV document ingestion
- Streaming AI responses
- Improved document search and filtering
- Real-time document processing updates
- Better OCR and extraction reliability
- Usage quotas and rate limiting
- Improved monitoring and observability
- Automated testing and CI/CD
- Support for additional document formats

---

## Project Status

**MVP Completed and Deployed 🚀**

The current implementation supports document uploads, background processing, text extraction, embeddings, semantic retrieval, and AI-powered question answering.

Further improvements and features will be developed as the project evolves.

---

## Live Application

**Try DocuMind AI:** https://docu-mind-ai-eta.vercel.app/

---

<p align="center">
  Built with Node.js, React, PostgreSQL, Redis and AI.
</p>

## Application Preview

### Workspace
![Workspace](docs/screenshots/workspace.png)

### Document Library
![Documents](docs/screenshots/documents.png)

### PDF Preview
![PDF Preview](docs/screenshots/document-preview.png)

### AI Chat with Sources
![AI Chat](docs/screenshots/ai-chat.png)


### LOGIN Chat with Sources
![AI Chat](docs/screenshots/ai-chat.png)


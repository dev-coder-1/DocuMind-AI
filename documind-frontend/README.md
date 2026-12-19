# DocuMind AI Frontend

React + Vite frontend for the DocuMind AI backend.

## Setup

1. Copy this folder into your project as `frontend`.
2. Open a terminal in `frontend`.
3. Run `npm install`.
4. Copy `.env.example` to `.env` (or create `.env`) and set:
   `VITE_API_URL=http://localhost:5000/api`
5. Run `npm run dev`.

## Backend endpoints used

- POST `/auth/register` — `{ email, password }`
- POST `/auth/login` — `{ email, password }`
- POST `/documents/upload` — multipart form field named `document`
- POST `/ask` — `{ query }`

The auth response is expected to contain `data.token` or `data.accessToken` (or a top-level `token`) and optionally `data.user`.
The upload response may contain `data` or top-level document fields.
The ask response is expected to contain `data.answer` and `data.citations`.

## Current UI limitations

- Uploaded-document history is stored in the browser session only. It is not fetched from the backend because a document-list endpoint/response contract has not been confirmed.
- Processing statuses shown in the browser reflect the upload response; the UI does not poll the worker.
- Conversation messages are currently held in React state and are not persisted to the backend.
- The frontend does not invent document deletion or conversation APIs.

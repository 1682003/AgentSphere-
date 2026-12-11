# AgentSphere API Documentation

## Express API

Base URL: `http://localhost:4401/api/v1`

OpenAPI JSON: http://localhost:4401/openapi.json  
Swagger UI: http://localhost:4401/docs

## Authentication

Protected Express endpoints require:

`Authorization: Bearer <access_token>`

Obtain an access token through:

- `POST /auth/register`
- `POST /auth/login`

Refresh tokens using `POST /auth/refresh`.
Revoke a refresh-token session using `POST /auth/logout`.

JWT tokens must be treated as secrets. Never commit real tokens or signing keys.

## API Versioning

The Express API uses `/api/v1`.

The model gateway uses `/v1`.

## Rate Limits

The Express API applies an in-memory limit of 120 requests per 60 seconds per IP.
Rate-limit responses use HTTP 429 and include rate-limit headers.

## Validation and Errors

Request bodies are validated by the API validation schemas.
Expected validation errors return HTTP 400.
Authentication failures return HTTP 401.
Authorization failures return HTTP 403.
Missing resources return HTTP 404.
Unexpected failures return safe error responses without stack traces.

## Pagination

Collection endpoints do not currently implement pagination.
Do not assume page, limit, or cursor parameters are supported.

## Webhooks

Webhook endpoints are not currently implemented.
No webhook delivery or retry behavior is claimed by this documentation.

## File Upload

`POST /knowledge/upload`

Accepted extensions: `.txt`, `.md`, `.pdf`, `.csv`, `.json`  
Maximum file size: 10 MB  
Requires owner/admin authorization.

## FastAPI Services

FastAPI services expose generated OpenAPI documentation:

- `/openapi.json`
- `/docs`
- `/redoc`

See the inference service and model gateway application documentation for their individual routes and authentication requirements.

## Postman

Import `agentsphere.postman_collection.json` into Postman.
Configure `baseUrl` and obtain a valid `accessToken` before testing protected endpoints.

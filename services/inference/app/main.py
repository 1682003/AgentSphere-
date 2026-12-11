from fastapi import FastAPI
from pydantic import BaseModel, Field

app = FastAPI(
    title="AgentSphere Inference Service",
    description="""
    AgentSphere inference service.

    Provides mock inference for development and integration testing.

    API version: v1
    Authentication: No authentication is currently configured on this service.
    Validation: Pydantic request validation.
    """,
    version="1.0.0",
    openapi_tags=[
        {
            "name": "Health",
            "description": "Service health and inference operations."
        }
    ],
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json"
)


class InferenceRequest(BaseModel):
    prompt: str = Field(
        min_length=1,
        max_length=10000,
        examples=["Explain how AgentSphere works."]
    )


@app.get(
    "/health",
    tags=["Health"],
    summary="Inference service health",
)
def health():
    return {
        "status": "ok",
        "service": "inference"
    }


@app.post(
    "/v1/inference/mock",
    tags=["Health"],
    summary="Execute mock inference",
    description="Returns a deterministic mock response for the supplied prompt.",
)
def mock_inference(request: InferenceRequest):
    return {
        "status": "success",
        "output": f"Mock response: {request.prompt}",
        "model": "mock-model"
    }

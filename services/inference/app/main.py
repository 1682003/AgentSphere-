from fastapi import FastAPI
from pydantic import BaseModel, Field

app = FastAPI(title="AgentSphere Inference Service", version="0.1.0")

class InferenceRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=10000)

@app.get("/health")
def health():
    return {"status": "ok", "service": "inference"}

@app.post("/v1/inference/mock")
def mock_inference(request: InferenceRequest):
    return {
        "status": "success",
        "output": f"Mock response: {request.prompt}",
        "model": "mock-model"
    }

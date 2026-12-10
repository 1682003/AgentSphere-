from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"

def test_mock_inference():
    response = client.post(
        "/v1/inference/mock",
        json={"prompt": "Hello"}
    )
    assert response.status_code == 200
    assert response.json()["status"] == "success"

def test_empty_prompt_rejected():
    response = client.post(
        "/v1/inference/mock",
        json={"prompt": ""}
    )
    assert response.status_code == 422

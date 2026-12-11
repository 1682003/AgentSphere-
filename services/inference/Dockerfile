FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

COPY requirements.txt ./requirements.txt

RUN pip install --no-cache-dir -r requirements.txt

COPY model_gateway ./model_gateway

EXPOSE 8000

CMD ["uvicorn", "model_gateway.main:app", "--host", "0.0.0.0", "--port", "8000"]

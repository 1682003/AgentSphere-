import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from document_pipeline.pipeline import ingest_document


def main():
    text = (
        "AgentSphere document ingestion benchmark. "
        "Multi-tenant knowledge processing and retrieval. "
    ) * 30000

    content = text.encode("utf-8")

    with tempfile.TemporaryDirectory() as temporary:
        manifest = Path(temporary) / "manifest.json"

        started = time.perf_counter()

        result = ingest_document(
            tenant_id="benchmark_tenant",
            document_id="benchmark_document",
            filename="benchmark.txt",
            content=content,
            manifest_path=manifest,
            chunk_size=1000,
            overlap=150,
        )

        elapsed = time.perf_counter() - started

        print("Document Pipeline Benchmark")
        print("---------------------------")
        print(f"Input bytes: {len(content)}")
        print(f"Input characters: {result.metadata['character_count']}")
        print(f"Chunks generated: {result.metadata['chunk_count']}")
        print(f"Processing time: {elapsed:.4f} seconds")
        print(f"Throughput: {len(content) / max(elapsed, 0.000001):.2f} bytes/second")
        print(f"Status: {result.status}")


if __name__ == "__main__":
    main()

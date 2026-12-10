import json
import os
import threading
from pathlib import Path
from typing import Any


class JsonManifestRepository:
    """
    Local atomic manifest storage for pipeline checkpoints.

    Production deployment should use a PostgreSQL-backed repository.
    """

    _lock = threading.RLock()

    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)

    def _read(self) -> dict[str, Any]:
        if not self.path.exists():
            return {}

        try:
            with self.path.open("r", encoding="utf-8") as file:
                data = json.load(file)

            if not isinstance(data, dict):
                raise ValueError("Manifest root must be an object.")

            return data

        except (json.JSONDecodeError, OSError) as exc:
            raise RuntimeError("Unable to read ingestion manifest.") from exc

    def get(self, key: str):
        with self._lock:
            return self._read().get(key)

    def save(self, key: str, value: dict[str, Any]):
        with self._lock:
            data = self._read()
            data[key] = value

            temporary_path = self.path.with_suffix(
                self.path.suffix + ".tmp"
            )

            try:
                with temporary_path.open("w", encoding="utf-8") as file:
                    json.dump(
                        data,
                        file,
                        ensure_ascii=False,
                        indent=2,
                    )
                    file.flush()
                    os.fsync(file.fileno())

                os.replace(temporary_path, self.path)

            except OSError as exc:
                if temporary_path.exists():
                    temporary_path.unlink(missing_ok=True)

                raise RuntimeError(
                    "Unable to persist ingestion manifest."
                ) from exc

import hashlib
import math
import re
from typing import Protocol


class EmbeddingProvider(Protocol):
    def embed(self, text: str) -> list[float]:
        ...


class HashEmbeddingProvider:
    """
    Deterministic local feature-hashing implementation.

    This is useful for testing the embedding interface and repeatable
    pipeline execution. It is NOT a semantic language-model embedding.
    Replace it with a real provider for semantic retrieval.
    """

    def __init__(self, dimensions: int = 384):
        if dimensions < 8:
            raise ValueError("Embedding dimensions must be at least 8.")

        self.dimensions = dimensions

    def embed(self, text: str) -> list[float]:
        if not isinstance(text, str) or not text.strip():
            raise ValueError("Embedding input cannot be empty.")

        vector = [0.0] * self.dimensions
        tokens = re.findall(r"\w+", text.lower())

        for token in tokens:
            digest = hashlib.blake2b(
                token.encode("utf-8"),
                digest_size=16,
            ).digest()

            index = int.from_bytes(digest[:8], "big") % self.dimensions
            sign = 1.0 if digest[8] % 2 == 0 else -1.0

            vector[index] += sign

        magnitude = math.sqrt(sum(value * value for value in vector))

        if magnitude:
            vector = [value / magnitude for value in vector]

        return vector

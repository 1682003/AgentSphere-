from .models import InvalidDocumentError


def chunk_text(
    text: str,
    chunk_size: int = 1000,
    overlap: int = 150,
) -> list[str]:
    if not isinstance(text, str) or not text.strip():
        raise InvalidDocumentError("Text cannot be empty.")

    if chunk_size < 100:
        raise InvalidDocumentError("chunk_size must be at least 100.")

    if overlap < 0 or overlap >= chunk_size:
        raise InvalidDocumentError(
            "overlap must be non-negative and smaller than chunk_size."
        )

    text = text.strip()
    chunks = []
    start = 0
    text_length = len(text)

    while start < text_length:
        end = min(start + chunk_size, text_length)

        if end < text_length:
            boundary = text.rfind(" ", start, end)

            if boundary > start + chunk_size // 2:
                end = boundary

        piece = text[start:end].strip()

        if piece:
            chunks.append(piece)

        if end >= text_length:
            break

        next_start = end - overlap

        if next_start <= start:
            next_start = end

        start = next_start

    return chunks

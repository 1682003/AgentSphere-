import csv
import io
import json
from html.parser import HTMLParser
from pathlib import Path

from .models import (
    DocumentTooLargeError,
    InvalidDocumentError,
    UnsupportedFileError,
)


SUPPORTED_EXTENSIONS = {
    ".txt",
    ".md",
    ".csv",
    ".json",
    ".html",
    ".htm",
}

DEFAULT_MAX_FILE_BYTES = 10 * 1024 * 1024


class _TextHTMLParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.skip_depth = 0

    def handle_starttag(self, tag, attrs):
        if tag.lower() in {"script", "style", "noscript"}:
            self.skip_depth += 1

    def handle_endtag(self, tag):
        if tag.lower() in {"script", "style", "noscript"} and self.skip_depth:
            self.skip_depth -= 1

    def handle_data(self, data):
        if not self.skip_depth:
            cleaned = data.strip()
            if cleaned:
                self.parts.append(cleaned)


def validate_file(filename: str, content: bytes, max_bytes: int = DEFAULT_MAX_FILE_BYTES):
    if not filename or not filename.strip():
        raise InvalidDocumentError("Filename is required.")

    if not isinstance(content, bytes):
        raise InvalidDocumentError("File content must be bytes.")

    extension = Path(filename).suffix.lower()

    if extension not in SUPPORTED_EXTENSIONS:
        raise UnsupportedFileError(
            f"Unsupported file type: {extension or 'no extension'}."
        )

    if not content:
        raise InvalidDocumentError("Empty files are not allowed.")

    if len(content) > max_bytes:
        raise DocumentTooLargeError(
            f"File exceeds the maximum size of {max_bytes} bytes."
        )

    return extension


def extract_text(filename: str, content: bytes) -> str:
    extension = validate_file(filename, content)

    try:
        decoded = content.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise InvalidDocumentError(
            "File must contain valid UTF-8 text."
        ) from exc

    try:
        if extension in {".txt", ".md"}:
            text = decoded

        elif extension == ".csv":
            reader = csv.DictReader(io.StringIO(decoded))

            if not reader.fieldnames:
                raise InvalidDocumentError("CSV header row is required.")

            rows = []

            for row_number, row in enumerate(reader, start=1):
                values = [
                    f"{key}={value or ''}"
                    for key, value in row.items()
                    if key is not None
                ]
                rows.append(f"Row {row_number}: " + ", ".join(values))

            text = "\n".join(rows)

        elif extension == ".json":
            parsed = json.loads(decoded)
            text = json.dumps(
                parsed,
                ensure_ascii=False,
                indent=2,
                sort_keys=True,
            )

        elif extension in {".html", ".htm"}:
            parser = _TextHTMLParser()
            parser.feed(decoded)
            parser.close()
            text = "\n".join(parser.parts)

        else:
            raise UnsupportedFileError("Unsupported file type.")

    except (csv.Error, json.JSONDecodeError, ValueError) as exc:
        raise InvalidDocumentError(
            "Unable to extract text from the supplied document."
        ) from exc

    text = text.replace("\x00", "").strip()

    if not text:
        raise InvalidDocumentError(
            "Document contains no extractable text."
        )

    return text

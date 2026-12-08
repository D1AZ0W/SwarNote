from collections.abc import Callable

from django.core.files.uploadedfile import UploadedFile

from core.exceptions import AudioTooLarge, InvalidAudioFile

MAX_AUDIO_BYTES = 10 * 1024 * 1024

_MAGIC_CHECKERS: dict[str, Callable[[bytes], bool]] = {
    "audio/webm": lambda data: data.startswith(b"\x1a\x45\xdf\xa3"),
    "audio/wav": lambda data: len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WAVE",
    "audio/x-wav": lambda data: len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WAVE",
    "audio/mpeg": lambda data: (
        data.startswith(b"ID3")
        or (len(data) >= 2 and data[0] == 0xFF and data[1] in (0xFB, 0xF3, 0xF2))
    ),
    "audio/mp4": lambda data: len(data) >= 8 and data[4:8] == b"ftyp",
    "audio/ogg": lambda data: data.startswith(b"OggS"),
}

ALLOWED_AUDIO_MIME_TYPES = frozenset(_MAGIC_CHECKERS.keys())


def validate_upload(file: UploadedFile, content_length: int | None) -> tuple[bytes, str]:
    if content_length is not None and content_length > MAX_AUDIO_BYTES:
        raise AudioTooLarge()
    if file.size is not None and file.size > MAX_AUDIO_BYTES:
        raise AudioTooLarge()
    if file.size is not None and file.size == 0:
        raise InvalidAudioFile("Audio file is empty.")

    raw_content_type = getattr(file, "content_type", None) or ""
    mime_type = raw_content_type.split(";", 1)[0].strip().lower()
    magic_checker = _MAGIC_CHECKERS.get(mime_type)
    if magic_checker is None:
        raise InvalidAudioFile(f"Unsupported audio MIME type: {mime_type or 'unknown'}.")

    audio_bytes = file.read(MAX_AUDIO_BYTES + 1)
    if not audio_bytes:
        raise InvalidAudioFile("Audio file is empty.")
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise AudioTooLarge()

    if not magic_checker(audio_bytes):
        raise InvalidAudioFile("Audio file header does not match its declared MIME type.")

    return audio_bytes, mime_type

import os
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CONFIG = ROOT / "models" / "v4" / "decision.json"


def allowed_origins(value: str) -> tuple[str, ...]:
    origins = []
    for raw in value.split(","):
        origin = raw.strip().rstrip("/")
        if not origin:
            continue
        try:
            parts = urlsplit(origin)
            _ = parts.port
            valid = (
                parts.scheme in {"http", "https"}
                and parts.hostname is not None
                and parts.username is None
                and not (parts.path or parts.query or parts.fragment)
                and not any(char.isspace() or char in "*?#\\" for char in origin)
            )
        except ValueError:
            valid = False
        if not valid:
            raise ValueError("TOXIC_REVIEWS_CORS_ORIGINS doit contenir des origines HTTP(S) explicites.")
        origins.append(origin)
    return tuple(dict.fromkeys(origins))


@dataclass(frozen=True)
class Settings:
    api_key: str = field(default="", repr=False)
    origins: tuple[str, ...] = ()
    max_text_length: int = 3000
    model_config: Path = DEFAULT_CONFIG

    @classmethod
    def from_env(cls):
        try:
            limit = int(os.getenv("TOXIC_REVIEWS_MAX_TEXT_LENGTH", "3000"))
        except ValueError:
            limit = 0
        if limit < 1:
            raise ValueError("TOXIC_REVIEWS_MAX_TEXT_LENGTH doit être un entier strictement positif.")
        return cls(
            api_key=os.getenv("TOXIC_REVIEWS_API_KEY", "").strip(),
            origins=allowed_origins(os.getenv("TOXIC_REVIEWS_CORS_ORIGINS", "")),
            max_text_length=limit,
            model_config=Path(os.getenv("TOXIC_REVIEWS_MODEL_CONFIG") or DEFAULT_CONFIG),
        )

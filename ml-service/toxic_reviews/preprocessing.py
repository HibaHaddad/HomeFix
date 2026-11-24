"""Conservative, deterministic text normalization for HomeFix comments."""

import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass


_VARIANTS = str.maketrans({
    **{chr(code): chr(code - 0xFEE0) for code in range(0xFF01, 0xFF5F)},
    **dict(zip("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789", strict=True)),
    "’": "'",
    "‘": "'",
    "ʼ": "'",
    "ی": "ي",
    "ک": "ك",
})
_WORD_JOINERS = re.compile(r"(?<=\w)[\u200c\u200d]+(?=\w)")
_URL = re.compile(r"""(?<![\w@])(?:https?://|www\.)[^\s<>"'«»“”،؛؟]+""", re.IGNORECASE)
_TRAILING_PUNCTUATION = ".,!?;:…"
_CLOSING_BRACKETS = {")": "(", "]": "[", "}": "{"}


@dataclass(frozen=True)
class PreprocessingResult:
    clean_text: str
    unicode_changed: bool
    noise_removed: int
    urls_removed: int
    spacing_changed: bool


def _normalize_unicode(text: str) -> str:
    # Only fold compatibility forms from Arabic presentation blocks.
    normalized = "".join(
        unicodedata.normalize("NFKC", char)
        if "\ufb50" <= char <= "\ufdff" or "\ufe70" <= char <= "\ufefc"
        else char
        for char in text
    )
    return unicodedata.normalize("NFC", normalized.translate(_VARIANTS))


def _without_noise(text: str) -> str:
    without_controls = "".join(
        char for char in text
        if char != "\u0640"  # Arabic typographic elongation (tatweel).
        and (
            char.isspace()
            or char == "\u200d"  # Preserve joiners in emoji sequences.
            or "\U000e0020" <= char <= "\U000e007f"  # Emoji tag sequences.
            or unicodedata.category(char) not in {"Cc", "Cf"}
        )
    )
    return _WORD_JOINERS.sub("", without_controls)


def _url_replacement(match: re.Match[str]) -> str:
    url = match.group()
    # Preserve sentence punctuation and brackets that wrap a link.
    while url:
        last = url[-1]
        if last in _TRAILING_PUNCTUATION or (
            last in _CLOSING_BRACKETS and url.count(last) > url.count(_CLOSING_BRACKETS[last])
        ):
            url = url[:-1]
        else:
            break
    return match.group()[len(url):]


def inspect_preprocessing(text: str) -> PreprocessingResult:
    """Return the normalized comment and the changes made to this input."""
    normalized = _normalize_unicode(text)
    without_noise = _without_noise(normalized)
    # Removing an invisible character can expose another composition boundary.
    recomposed = unicodedata.normalize("NFC", without_noise)
    without_urls, urls_removed = _URL.subn(_url_replacement, recomposed)
    clean_text = " ".join(without_urls.split())
    return PreprocessingResult(
        clean_text=clean_text,
        unicode_changed=normalized != text or recomposed != without_noise,
        noise_removed=len(normalized) - len(without_noise),
        urls_removed=urls_removed,
        spacing_changed=clean_text != without_urls,
    )


def preprocess_text(text: str) -> str:
    """Normalize one comment, including comments that mix scripts."""
    return inspect_preprocessing(text).clean_text


def preprocess_comments(texts: Iterable[str]) -> list[str]:
    """Apply the same normalization to each comment in an estimator pipeline."""
    return [preprocess_text(text) for text in texts]

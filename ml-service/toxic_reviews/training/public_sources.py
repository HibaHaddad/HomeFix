import csv
import hashlib
from itertools import islice
from pathlib import Path
from urllib.request import Request, urlopen


MLMA = "public_mlma_fr"
TOXIFRENCH = "public_toxifrench_fr"
TOXI_PREFIX_BYTES = 3_000_000
TOXI_SAMPLE_ROWS = 800

SNAPSHOTS = {
    MLMA: (
        "mlma_fr.csv",
        "https://huggingface.co/datasets/nedjmaou/MLMA_hate_speech/resolve/05e39db/fr_dataset.csv",
        None,
    ),
    TOXIFRENCH: (
        "toxifrench_train_prefix.csv",
        "https://huggingface.co/datasets/AxelDlv00/ToxiFrench/resolve/2bdafb2/data/train_dataset.csv",
        TOXI_PREFIX_BYTES,
    ),
}


def download_sources(data_dir: Path) -> None:
    data_dir.mkdir(parents=True, exist_ok=True)
    for source, (filename, url, byte_limit) in SNAPSHOTS.items():
        path = data_dir / filename
        if path.exists():
            continue
        headers = {"Range": f"bytes=0-{byte_limit - 1}"} if byte_limit else {}
        request = Request(url, headers=headers)
        with urlopen(request, timeout=35) as response:
            # A server ignoring Range can still provide the requested prefix.
            data = response.read(byte_limit) if byte_limit else response.read()
        if not data or (byte_limit and len(data) != byte_limit):
            raise ValueError(f"Téléchargement incomplet pour {source}")
        temporary = path.with_suffix(".download")
        temporary.write_bytes(data)
        temporary.replace(path)


def load_public_sources(data_dir: Path) -> tuple[list[dict], dict[str, str], dict[str, int]]:
    candidates = []
    fingerprints = {}
    skipped_labels = {}
    for source, (filename, _, _) in SNAPSHOTS.items():
        path = data_dir / filename
        if not path.is_file():
            raise ValueError(f"{filename} absent. Utiliser --fetch-public ou --synthetic-only.")
        fingerprints[source] = hashlib.sha256(path.read_bytes()).hexdigest()
        with path.open(encoding="utf-8-sig", newline="") as stream:
            if source == MLMA:
                reader = csv.DictReader(stream, strict=True)
                text_col, label_col = "tweet", "sentiment"
                mapping = {"normal": "0", **dict.fromkeys(
                    ("offensive", "abusive", "hateful", "disrespectful"), "1"
                )}
                records = reader
            else:
                reader = csv.DictReader(stream, delimiter=";", strict=True)
                text_col, label_col = "content", "literal_conclusion_annotator"
                mapping = {"non": "0", "oui": "1"}
                # Use only complete records from the upstream training partition.
                records = islice(reader, TOXI_SAMPLE_ROWS)

            if not {text_col, label_col} <= set(reader.fieldnames or ()):
                raise ValueError(f"Schéma inattendu dans {filename}")
            accepted = ignored = 0
            for row in records:
                if None in row or row[text_col] is None or row[label_col] is None:
                    raise ValueError(f"Ligne CSV mal formée dans {filename}")
                label = mapping.get(row[label_col].strip().casefold())
                if label is None:
                    if source == TOXIFRENCH:
                        raise ValueError(f"Label inattendu dans {filename}")
                    ignored += 1
                    continue
                candidates.append(dict(text=row[text_col], label=label, language="fr", source=source))
                accepted += 1
            if source == TOXIFRENCH and accepted != TOXI_SAMPLE_ROWS:
                raise ValueError(f"Extrait incomplet dans {filename}")
            skipped_labels[source] = ignored
    return candidates, fingerprints, skipped_labels

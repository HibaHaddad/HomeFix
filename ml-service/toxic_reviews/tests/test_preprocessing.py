import csv
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from preprocessing import inspect_preprocessing, preprocess_text
from training.preprocess_datasets import preprocess_partitions


class TextPreprocessingTests(unittest.TestCase):
    def test_respectful_french_preserves_accents_case_and_emoji(self):
        text = "\tMerci pour la re\u0301paration\u00a0!\n👩‍🔧  "
        self.assertEqual(preprocess_text(text), "Merci pour la réparation ! 👩‍🔧")

    def test_legitimate_criticism_preserves_negation(self):
        text = "Je n’ai\tpas aimé. Ce n’est pas terminé."
        self.assertEqual(
            preprocess_text(text),
            "Je n'ai pas aimé. Ce n'est pas terminé.",
        )

    def test_toxic_french_keeps_insult_even_with_invisible_characters(self):
        text = "C’est un i\u200d\u200bdiot, quel c*nnard !"
        self.assertEqual(preprocess_text(text), "C'est un idiot, quel c*nnard !")

    def test_tunisian_arabic_preserves_negation_and_insult(self):
        text = "ﻣﺎ  تصلحش يا غـبي! الخدمة موش باهية."
        self.assertEqual(preprocess_text(text), "ما تصلحش يا غبي! الخدمة موش باهية.")

    def test_arabic_keyboard_variants_do_not_fold_hamza_or_diacritics(self):
        self.assertEqual(preprocess_text("کلامك أَوضح الیوم"), "كلامك أَوضح اليوم")

    def test_arabizi_preserves_digits_and_mixed_script(self):
        text = "Ma ٣andekch  ７atta 7a9 ya 7mar! الخدمة باهية."
        self.assertEqual(preprocess_text(text), "Ma 3andekch 7atta 7a9 ya 7mar! الخدمة باهية.")

    def test_urls_are_removed_without_stripping_surrounding_punctuation(self):
        text = "C'est nul (https://example.org/test(x)), www.example.org !"
        self.assertEqual(preprocess_text(text), "C'est nul (), !")

    def test_url_only_and_empty_text(self):
        self.assertEqual(preprocess_text("  https://example.org\t"), "")
        self.assertEqual(preprocess_text(" \ufeff\u202e\t"), "")

    def test_report_counters_and_idempotence(self):
        result = inspect_preprocessing(" Ｍa\u200b 3andekch https://example.org ")
        self.assertEqual(result.clean_text, "Ma 3andekch")
        self.assertTrue(result.unicode_changed)
        self.assertEqual(result.noise_removed, 1)
        self.assertEqual(result.urls_removed, 1)
        self.assertTrue(result.spacing_changed)
        self.assertEqual(preprocess_text(result.clean_text), result.clean_text)


class DatasetPreprocessingTests(unittest.TestCase):
    def test_partitions_keep_records_and_order_with_a_collision_report(self):
        columns = ("text", "label", "language", "source")
        original = {
            "train": [("  Très bien!\nMerci.", "0", "fr", "synthetic_test")],
            "val": [("ما تصلحش يا غـبي", "1", "aeb-Arab", "synthetic_test")],
            "test": [
                ("Très bien! Merci.", "0", "fr", "synthetic_test"),
                ("Ma 3andekch 7a9", "0", "aeb-Latn", "synthetic_test"),
                ("https://example.org", "0", "fr", "synthetic_test"),
            ],
        }
        with TemporaryDirectory() as directory:
            input_dir = Path(directory)
            output_dir = input_dir / "preprocessed"
            initial_bytes = {}
            for split, rows in original.items():
                path = input_dir / f"{split}.csv"
                with path.open("w", encoding="utf-8", newline="") as stream:
                    writer = csv.writer(stream)
                    writer.writerow(columns)
                    writer.writerows(rows)
                initial_bytes[split] = path.read_bytes()

            preprocess_partitions(input_dir, output_dir)

            for split, original_rows in original.items():
                with (output_dir / f"{split}.csv").open(encoding="utf-8", newline="") as stream:
                    reader = csv.DictReader(stream)
                    self.assertEqual(reader.fieldnames, [*columns, "clean_text"])
                    actual = list(reader)
                self.assertEqual([tuple(row[col] for col in columns) for row in actual], original_rows)
                self.assertEqual([row["clean_text"] for row in actual], [
                    preprocess_text(row[0]) for row in original_rows
                ])
                self.assertEqual((input_dir / f"{split}.csv").read_bytes(), initial_bytes[split])
            report = (output_dir / "preprocessing_report.md").read_text(encoding="utf-8")
            self.assertIn("plusieurs partitions** · 1 texte(s)", report)

    def test_invalid_input_does_not_publish_partial_results(self):
        with TemporaryDirectory() as directory:
            input_dir = Path(directory)
            output_dir = input_dir / "preprocessed"
            for split in ("train", "val"):
                (input_dir / f"{split}.csv").write_text("text,label,language,source\n", encoding="utf-8")
            (input_dir / "test.csv").write_text("text,label\nbonjour,0\n", encoding="utf-8")

            with self.assertRaisesRegex(ValueError, "test.csv"):
                preprocess_partitions(input_dir, output_dir)
            self.assertFalse(output_dir.exists())

    def test_cannot_target_original_directory(self):
        with TemporaryDirectory() as directory:
            path = Path(directory)
            with self.assertRaisesRegex(ValueError, "distinct"):
                preprocess_partitions(path, path)


if __name__ == "__main__":
    unittest.main()

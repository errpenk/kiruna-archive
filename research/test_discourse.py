import csv
from io import StringIO
import unittest

from build_discourse import candidates, detect_source, load_translations, screening


SWEDISH = "Kiruna ligger i norra Sverige och staden har förändrats under de senaste åren."
ENGLISH = "Kiruna is in northern Sweden and the city has changed in recent years."


def results(*rows):
    stream = StringIO()
    writer = csv.writer(stream)
    writer.writerow(["source", "detected_lang", "analysis_status", "text_for_vader"])
    writer.writerows(rows)
    stream.seek(0)
    return stream


class TranslationTest(unittest.TestCase):
    def test_candidate_selection(self):
        rows = [{"text": SWEDISH, "Delete_Recommend": 1}, {"text": "Comment deleted by user"},
                {"text": ENGLISH}, {"text": SWEDISH}, {"text": SWEDISH}]
        self.assertEqual([screening(r) for r in rows],
                         ["Flagged", "Removed", "Original", "Candidate", "Candidate"])
        self.assertEqual(list(candidates({"rr": rows})), [SWEDISH])

    def test_complete_results_preserve_unresolved_rows(self):
        translated = (SWEDISH, detect_source(SWEDISH), "translated", ENGLISH)
        unknown = ("!!!", "unknown", "unknown_language", "")
        self.assertEqual(load_translations(results(unknown, translated), [SWEDISH, "!!!"]),
                         {SWEDISH: ENGLISH})

    def test_mismatch_and_unverified_english_fail_closed(self):
        row = (SWEDISH, "sv", "translated", ENGLISH)
        for entries in [[], [row, row], [("Wrong input", "sv", "translated", ENGLISH)],
                        [(SWEDISH, "fr", "translated", ENGLISH)],
                        [(SWEDISH, "sv", "translated", SWEDISH)],
                        [(SWEDISH, "sv", "translated", "Kiruna ligger i norra Sverige.")],
                        [(SWEDISH, "sv", "translation_failed", ENGLISH)]]:
            with self.assertRaises(ValueError):
                load_translations(results(*entries), [SWEDISH])

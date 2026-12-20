from io import BytesIO
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from openpyxl import Workbook

from app import run, table


class ResearchTest(unittest.TestCase):
    def test_analysis(self):
        raw = ("id;Content\n"
               "1;I love the beautiful buildings in Kiruna and I am very happy with the bright reading rooms.\n"
               "2;I am terribly sad and angry that the old buildings in Kiruna are being destroyed.\n"
               "3;Kiruna ligger i norra Sverige och staden har genomgått stora förändringar under de senaste åren.\n"
               "4;\n").encode("utf-8-sig")
        self.assertEqual(run("csv", "", raw), {"headers": ["id", "Content"], "textColumns": ["Content"], "total": 4})
        result = run("csv", "Content", raw)
        self.assertEqual(result["summary"]["sentiment"], {
            "Positive": 1, "Negative": 1, "Neutral": 1, "Unscored": 1})
        self.assertEqual(result["summary"]["scored"], 3)
        self.assertEqual(result["summary"]["relevance"], {"Direct": 3, "Other": 1})
        self.assertEqual([r["row"] for r in result["rows"]], [2, 3, 4, 5])
        swedish = result["rows"][2]
        self.assertEqual((swedish["language"], swedish["sentiment"], swedish["compound"]), ("sv", "Neutral", 0.0))
        self.assertIsNone(result["rows"][3]["compound"])
        self.assertNotIn("bright reading rooms", str(result))

    def test_translation_to_english_before_scoring(self):
        raw = ("text\n"
               "Jag älskar det nya biblioteket i Kiruna och jag är mycket glad över de vackra läsrummen.\n"
               "Jag hatar det nya beslutet och jag är väldigt ledsen och arg över flytten.\n"
               "Det här är inte bra för människorna i Kiruna.\n"
               "Cette ville est située dans le nord de la Suède.\n"
               "我非常喜欢基律纳的新图书馆。\n"
               "Mi piace tanto la nuova biblioteca di Kiruna.\n").encode()
        rows = run("csv", "text", raw)["rows"]
        self.assertEqual([r["sentiment"] for r in rows],
                         ["Positive", "Negative", "Negative", "Neutral", "Positive", "Positive"])
        self.assertTrue(all(r["analysis_status"] == "Translated" and r["translation"] for r in rows))

    def test_translation_rejected_or_unavailable(self):
        def fake(items):
            self.assertEqual(len(items), 2)
            yield
            return {text: text if text.startswith("Cette") else "" for text in items}
        raw = ("text\n" + "Cette ville est située dans le nord de la Suède.\n" * 2 +
               "我非常喜欢基律纳的新图书馆。\n").encode()
        with patch("app.LocalTranslation.translate_many", side_effect=fake):
            result = run("csv", "text", raw)
        self.assertEqual(result["summary"]["scored"], 0)
        self.assertEqual(result["summary"]["translated"], 0)
        self.assertEqual(result["rows"][0]["analysis_status"], "Unverified translation")
        with patch("app.model", side_effect=OSError):
            rows = run("csv", "text", raw)["rows"]
        self.assertTrue(all(r["compound"] is None and r["analysis_status"] == "Model unavailable" for r in rows))

    def test_english_skips_translation_and_offline_scores_match_package(self):
        from app import model
        from text_analysis_toolkit import analyze
        with patch("app.model", side_effect=AssertionError("English should not load weights")):
            run("csv", "text", b"text\nI love this wonderful place.")
        texts = ["Det här är inte bra för människorna i Kiruna.", "I love this wonderful place.", ""]
        direct = analyze(texts, translator=model())
        raw = ("text\n" + "\n".join(texts) + "\n").encode()
        website = run("csv", "text", raw)["rows"]
        for result, row in zip(direct, website, strict=True):
            for key in ["compound", "positive", "negative", "neutral", "sentiment", "translation"]:
                self.assertEqual(result[key], row[key])
            self.assertNotIn("text_for_vader", row)

    def test_text_columns(self):
        raw = "留言\n城市搬迁".encode()
        self.assertEqual(run("csv", "", raw)["textColumns"], ["留言"])
        self.assertEqual(run("csv", "留言", raw)["summary"]["total"], 1)
        for column, raw in [("", b"id,price\n1,2.50"), ("", b"comments\n   "),
                            ("id", b"id,notes\n1,Good day"), ("notes", b"notes\n...")]:
            with self.subTest(column=column, raw=raw), self.assertRaises(HTTPException) as ctx:
                run("csv", column, raw)
            self.assertEqual(ctx.exception.status_code, 422)
            self.assertIn("text", ctx.exception.detail)

    def test_first_sheet(self):
        book = Workbook()
        book.active.append(["id", "text"])
        book.active.append([1, "LKAB operates a mine in northern Sweden."])
        book.create_sheet().append(["Ignored"])
        buffer = BytesIO()
        book.save(buffer)
        self.assertEqual(run("xlsx", "", buffer.getvalue())["textColumns"], ["text"])
        result = run("xlsx", "text", buffer.getvalue())
        self.assertEqual(result["summary"]["topics"], {"Mining and LKAB": 1, "Northern Sweden": 1})
        self.assertEqual(result["rows"][0]["relevance"], "Indirect")

    def test_bad_files(self):
        for raw, fmt in [(b"", "csv"), (b"a,a\n1,2", "csv"), (b"a\n", "csv"),
                         (b"\xff", "csv"), (b"abc", "xlsx"), (b"x\n" + b"v\n"*2001, "csv"),
                         (b"x" * (2*1024*1024+1), "csv")]:
            with self.subTest(fmt=fmt, size=len(raw)), self.assertRaises(HTTPException) as ctx:
                table(raw, fmt)
            self.assertEqual(ctx.exception.status_code, 422)
        with self.assertRaises(HTTPException):
            run("csv", "missing", b"text\nhello")
        with self.assertRaises(HTTPException):
            run("csv", "text", b"text\n" + b"x"*5001)

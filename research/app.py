"""Private analysis worker. No input files or row text are stored."""
from collections import Counter
import csv
import json
from io import BytesIO, StringIO
import re
from typing import Literal
from zipfile import ZipFile

from fastapi import Body, FastAPI, HTTPException, Query
from fastapi.responses import StreamingResponse
from langdetect import DetectorFactory, LangDetectException, detect
from openpyxl import load_workbook
from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

from translation import translate
from classifier import classify
import Keywords as kw

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
DetectorFactory.seed = 0
detect("Initialize the language profiles before serving requests.")
vader = SentimentIntensityAnalyzer()
MAX_ROWS, MAX_COLS = 2000, 100
TOPICS = {
    "Mining and LKAB": kw.MINING_KEYWORDS,
    "Relocation": kw.TOWN_RELOCATION_KEYWORDS,
    "Sámi culture": kw.SAMI_KEYWORDS,
    "Critical minerals": kw.RARE_EARTH_KEYWORDS,
    "Northern Sweden": kw.NORTHERN_SWEDEN_KEYWORDS,
}
PATTERNS = {name: re.compile(r"(?<!\w)(?:" + "|".join(map(re.escape, terms)) + r")(?!\w)", re.I)
            for name, terms in TOPICS.items()}
STOP = set("the and that this for from with are was were have has about not but into will they you your their our its there then than these those what when where how can could would should she him her who been more some just all also very really new http https www com".split())


def fail(message):
    raise HTTPException(422, message)


def read_rows(raw: bytes, fmt: str):
    if not raw or len(raw) > 2 * 1024 * 1024:
        fail("Choose a non-empty file up to 2 MiB.")
    if fmt == "csv":
        text = raw.decode("utf-8-sig")
        if "\x00" in text:
            fail("Use a UTF-8 CSV file.")
        try:
            dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t")
        except csv.Error:
            dialect = csv.excel
        yield from csv.reader(StringIO(text, newline=""), dialect, strict=True)
        return
    with ZipFile(BytesIO(raw)) as archive:
        if len(archive.infolist()) > 256 or sum(i.file_size for i in archive.infolist()) > 16 * 1024 * 1024:
            fail("This workbook is too large when expanded. Export the text column as CSV.")
    book = load_workbook(BytesIO(raw), read_only=True, data_only=True, keep_links=False)
    try:
        sheet = book.worksheets[0]
        if (sheet.max_column or 0) > MAX_COLS or (sheet.max_row or 0) > MAX_ROWS + 1:
            fail("Use up to 2,000 data rows and 100 columns.")
        yield from sheet.iter_rows(values_only=True, max_col=sheet.max_column or MAX_COLS)
    finally:
        book.close()


def cell(value):
    return "" if value is None else str(value).strip()


def table(raw, fmt):
    stream = read_rows(raw, fmt)
    try:
        headers = [cell(c) for c in next(stream, [])]
        if not headers or len(headers) > MAX_COLS or not all(headers) or len(set(headers)) != len(headers):
            fail("Use 1–100 unique, non-empty column names in the first row.")
        if any(len(h) > 160 for h in headers):
            fail("Column names must be at most 160 characters.")
        data = []
        for i, row in enumerate(stream, 2):
            if i > MAX_ROWS + 1:
                fail("Use up to 2,000 data rows.")
            if len(row) > len(headers):
                fail(f"Row {i} has more cells than the header.")
            data.append(row)
        if not data:
            fail("The file contains no data rows.")
        return headers, data
    except HTTPException:
        raise
    except Exception:
        fail("Cannot read this file. Check the first worksheet or export a UTF-8 CSV.")
    finally:
        stream.close()


def language(text):
    if not text:
        return "unknown"
    try:
        return detect(text)
    except LangDetectException:
        return "unknown"


def analysis_batches(texts):
    detected = {}
    for i, text in enumerate(dict.fromkeys(texts), 1):
        detected[text] = language(text)
        if i % 100 == 0:
            yield
    targets = {text: lang for text, lang in detected.items() if lang not in ("en", "unknown")}
    translations = {}
    yield from translate(targets, translations)
    for i, (source, (status, english)) in enumerate(translations.items(), 1):
        if status == "Translated" and (source.casefold() == english.casefold() or language(english) != "en"):
            translations[source] = ("Unverified translation", english)
        if i % 100 == 0:
            yield
    translated = 0
    languages, topics, words, relevance = Counter(), Counter(), Counter(), Counter()
    sentiments = dict.fromkeys(["Positive", "Neutral", "Negative", "Unscored"], 0)
    rows = []
    for index, text in enumerate(texts, 2):
        lang = detected[text]
        languages[lang] += 1
        status, english = translations.get(text, (
            "English" if lang == "en" else "Unknown language" if text else "Blank", ""))
        translated += status == "Translated"
        label = "Unscored"
        scores = {}
        if status in ("English", "Translated"):
            scores = vader.polarity_scores(english or text)
            n = scores["compound"]
            label = "Positive" if n >= .05 else "Negative" if n <= -.05 else "Neutral"
        sentiments[label] += 1
        code, reason = classify(text)
        relation = ["Other", "Direct", "Indirect"][code]
        relevance[relation] += 1
        matches = [name for name, pattern in PATTERNS.items() if pattern.search(text)]
        topics.update(matches)
        terms = re.findall(r"[^\W\d_]{3,}", re.sub(r"https?://\S+", "", text.lower()))
        words.update(term for term in terms if term not in STOP and len(term) <= 40)
        rows.append(dict(row=index, language=lang, analysis_status=status, translation=english,
                         sentiment=label, compound=scores.get("compound"),
                         positive=scores.get("pos"), neutral=scores.get("neu"), negative=scores.get("neg"),
                         relevance=relation, reason=reason, topics=" | ".join(matches)))
    yield {"summary": dict(total=len(rows), translated=translated, scored=len(rows)-sentiments["Unscored"],
                            languages=languages, sentiment=sentiments, relevance=relevance,
                            topics=topics, keywords=dict(words.most_common(12))), "rows": rows}


def analyze(values, stream=False):
    texts = [cell(value) for value in values]
    for index, text in enumerate(texts, 2):
        if len(text) > 5000:
            fail(f"Text in row {index} exceeds 5,000 characters.")
    batches = analysis_batches(texts)
    if not stream:
        return next(result for result in batches if result is not None)

    def report():
        # JSON allows leading whitespace. Keep the connection alive between
        # CPU batches without buffering partial results or creating a job store.
        yield b" "
        for result in batches:
            yield b" " if result is None else json.dumps(result, ensure_ascii=False).encode()
    return StreamingResponse(report(), media_type="application/json")


@app.get("/health")
def health():
    return {"ok": True}


def has_text(data, pos):
    return any(pos < len(row) and isinstance(row[pos], str) and any(c.isalpha() for c in row[pos])
               for row in data)


@app.post("/analyze")
def run(fmt: Literal["csv", "xlsx"], column: str = Query("", max_length=160),
        raw: bytes = Body(media_type="application/octet-stream"), stream: bool = False):
    headers, data = table(raw, fmt)
    if not column:
        text_columns = [name for i, name in enumerate(headers) if has_text(data, i)]
        if not text_columns:
            fail("Include a column of text, such as comments or descriptions. Empty or numeric cells alone cannot be analyzed.")
        return {"headers": headers, "textColumns": text_columns, "total": len(data)}
    if column not in headers:
        fail("Select a column from this file.")
    pos = headers.index(column)
    if not has_text(data, pos):
        fail("Choose a column with text, such as comments or descriptions.")
    return analyze((row[pos] if pos < len(row) else None for row in data), stream)

"""Rebuild the public aggregates from the March Kiruna workbooks. No row text is exported."""
from collections import Counter
from functools import lru_cache
import json
from pathlib import Path
import re
from statistics import mean
import argparse
import csv

from openpyxl import load_workbook
from text_analysis_toolkit import detect_language, score_english
from app import STOP, cell

SOURCES = {
    "xp": ("X post data", "Title/Description", 1),
    "xr": ("X reply data", "Content", 1),
    "rp": ("raddit post data", "Title", 2),
    "rr": ("raddit reply data", "CONTENT", 1),
}
SENTIMENTS = ["Positive", "Neutral", "Negative"]
CATEGORIES = {1: "Direct", 2: "Indirect", 3: "Unrelated"}
REMOVED = {"Comment deleted by user", "Comment removed by moderator"}
STOP_WORDS = STOP | set("can could does did its don just like get got has had here also out our all him she his her them been much some such through really only very more one there because about how who why then over off too now url".split())


def records(sheet, header_row, field):
    it = sheet.iter_rows(min_row=header_row, values_only=True)
    names = [cell(c) for c in next(it)]
    if names.count(field) != 1:
        raise ValueError(f"{sheet.title}: expected one {field} column")
    for row in it:
        record = {k: v for k, v in zip(names, row) if k}
        text = cell(record.get(field))
        if text:
            yield {**record, "text": text}


def read_sources(folder):
    book = load_workbook(folder / "Clean Data.xlsx", read_only=True, data_only=True)
    try:
        groups = {key: list(records(book[name], header, field))
                  for key, (name, field, header) in SOURCES.items()}
    finally:
        book.close()
    # Both files for each platform contain both tabs. Check the duplicates, count each tab once.
    counts = {}
    for key, platform, post, reply in [
        ("x", "X", "Title/Description", "Content"),
        ("r", "Raddit", "Title", "CONTENT"),
        ("f", "Facebook", "PostTitleLink", "ReplyContent"),
    ]:
        pair = []
        for filename in [("post-" if key == "r" else "post - ") + platform, "reply - " + platform]:
            book = load_workbook(folder / (filename + " Data.xlsx"), read_only=True, data_only=True)
            try:
                pair.append([list(records(book["post data"], 1, post)),
                             list(records(book["reply data"], 1, reply))])
                if key == "f":
                    counts["facebookReplyRows"] = sum(1 for _ in records(book["reply data"], 1, "PostLink"))
            finally:
                book.close()
        if pair[0] != pair[1]:
            raise ValueError(f"{platform}: platform copies disagree")
        for suffix, rows in zip(("p", "r"), pair[0]):
            group = key + suffix
            counts[group + "Source"] = len(rows)
            if group in groups:
                extra = Counter(r["text"] for r in groups[group]) - Counter(r["text"] for r in rows)
                if extra:
                    raise ValueError(f"{group}: {sum(extra.values())} unmatched cleaned texts")
    return groups, counts


detect_source = lru_cache(maxsize=6000)(detect_language)


def screening(row):
    if row.get("Delete_Recommend") in (1, "Yes"):
        return "Flagged"
    if row["text"] in REMOVED:
        return "Removed"
    return "Original" if detect_source(row["text"]) == "en" else "Candidate"


def candidates(groups):
    # Translate repeated text once. Aggregation still counts each matching row.
    return dict.fromkeys(r["text"] for rows in groups.values() for r in rows
                         if screening(r) == "Candidate")


def load_translations(stream, expected):
    pending = set(expected)
    accepted = {}
    for number, row in enumerate(csv.DictReader(stream), 2):
        source = row["source"]
        if source not in pending or row["detected_lang"] != detect_source(source):
            raise ValueError(f"Unmatched or duplicate source at translation row {number}")
        pending.remove(source)
        english = cell(row["text_for_vader"])
        status = row["analysis_status"]
        if status in {"translated", "provided"}:
            if not english or source.casefold() == english.casefold() or detect_source(english) != "en":
                raise ValueError(f"Invalid English output at translation row {number}")
            accepted[source] = english
        elif status not in {"unknown_language", "translation_failed", "translation_unverified",
                            "unsupported_language", "english_required"} or english:
            raise ValueError(f"Unexpected translation status at row {number}")
    if pending:
        raise ValueError(f"Missing results for {len(pending)} distinct inputs")
    return accepted


@lru_cache(maxsize=6000)
def score(text):
    result = score_english(text)
    return result["sentiment"], result["compound"]


def metric(val):
    if not cell(val):
        return None
    raw = cell(val).upper().replace(",", "")
    factor = {"K": 1000, "M": 1000000}.get(raw[-1])
    return float(raw[:-1]) * factor if factor else float(raw)


def average(rows, field):
    values = [metric(row.get(field)) for row in rows if cell(row.get(field))]
    if not values:
        raise ValueError(f"No observed {field} values")
    return round(mean(values), 2)


def words(rows, limit=25):
    freq = Counter()
    for r in rows:
        text = re.sub(r"https?://\S+|@[\w.]+", "", r["text"].lower())
        freq.update(w for w in re.findall(r"[^\W\d_]{3,}", text) if w not in STOP_WORDS and len(w) <= 40)
    return [{"word": w, "count": n} for w, n in freq.most_common(limit)]


def breakdown(rows):
    counts = Counter(r["sent"] for r in rows if r["sent"])
    return dict(total=sum(counts.values()), **{s.lower(): counts[s] for s in SENTIMENTS})


def chart(labels, values, measure="count"):
    return dict(labels=labels, datasets=[dict(data=values)], measure=measure)


def split_chart(rows, field, labels):
    return dict(labels=labels, datasets=[
        dict(label=s, data=[sum(r["sent"] == s and r[field] == x for r in rows) for x in labels])
        for s in SENTIMENTS], measure="count")


def build(folder, translations=None):
    groups, coverage = read_sources(folder)
    accepted = {}
    if translations:
        with translations.open(encoding="utf-8-sig", newline="") as stream:
            accepted = load_translations(stream, candidates(groups))
    charts, keywords, ranked, tables = {}, {}, {}, {}
    for k, rows in groups.items():
        coverage[k + "Total"] = len(rows)
        outcomes = Counter()
        for r in rows:
            outcome = screening(r)
            if outcome == "Candidate":
                translated = accepted.get(r["text"])
                outcome = "Translated" if translated else "Unresolved"
                if translated:
                    # Both word counts and VADER use the same English input.
                    r["text"] = translated
            outcomes[outcome] += 1
            r["sent"], r["compound"] = (score(r["text"]) if outcome in {"Original", "Translated"}
                                        else (None, None))
            if k.startswith("x"):
                date = cell(r.get("Date"))
                r["year"] = date[:4] if re.match(r"^\d{4}-", date) else "Undated"
            if k == "xr":
                r["tags"] = [t.strip() for t in r["Topic_Tags"].split(",")]
            if k == "rp":
                r["category"] = CATEGORIES[r["Classification"]]
        for outcome in ("Flagged", "Removed", "Original", "Translated", "Unresolved"):
            coverage[k + outcome] = outcomes[outcome]
        scored = [r for r in rows if r["sent"]]
        counts = breakdown(scored)
        charts[k + "-sent-donut"] = chart(SENTIMENTS, [counts[s.lower()] for s in SENTIMENTS])
        field = {"xp": "Like", "xr": "Like", "rp": "Replies", "rr": "LIKES"}[k]
        name = {"xp": "eng", "rp": "replies"}.get(k, "likes")
        charts[f"{k}-{name}-bar"] = chart(SENTIMENTS[::-1], [
            average([r for r in scored if r["sent"] == s], field) for s in SENTIMENTS[::-1]
        ], "Avg Replies" if k == "rp" else "Avg Likes")
        if k.startswith("x"):
            years = sorted({r["year"] for r in scored})
            charts["xp-year-bar" if k == "xp" else "xr-year-line"] = split_chart(scored, "year", years)
        ranked[k + "-top-bars"] = words(scored)
        cloud = {"All": ranked[k + "-top-bars"]}
        for s in SENTIMENTS:
            cloud[s] = words([r for r in scored if r["sent"] == s], 12)
            if k in ("xr", "rp") and s != "Neutral":
                ranked[k + "-" + s[:3].lower() + "-words"] = cloud[s]
        keywords[k + "-kw-cloud"] = cloud

    xp, xr, rp, rr = (groups[k] for k in ("xp", "xr", "rp", "rr"))
    coverage.update(xpAuthors=len({r["UserName"] for r in xp}),
                    xpLikes=sum(bool(cell(r.get("Like"))) for r in xp),
                    xpAvgLikes=average(xp, "Like"),
                    xpViews=max(metric(r["View"]) for r in xp if cell(r.get("View"))),
                    xrHigh=sum(r["High_Value"] == 1 for r in xr),
                    rrHigh=sum(r["High_Value (score ≥ 4)"] == "Yes" for r in rr),
                    rrRelated=sum(r["Kiruna_Related"] == "Yes" for r in rr),
                    rpReplies=sum(bool(cell(r.get("Replies"))) for r in rp),
                    rpAvgReplies=average(rp, "Replies"))
    tags = Counter(t for r in xr for t in r["tags"]).most_common(12)
    tables["xrTagCounts"] = [dict(topic=t, count=n) for t, n in tags]
    tagged = {t: [r for r in xr if t in r["tags"]] for t, _ in tags}
    for t, rows in tagged.items():
        terms = words([r for r in rows if r["sent"]])
        if terms:
            keywords["xr-kw-cloud"][t] = terms
    tables["xrTagSent"] = [dict(topic=t, **breakdown(rows)) for t, rows in tagged.items() if breakdown(rows)["total"]]
    tables["xrViewTag"] = sorted([dict(topic=t, views=average(rows, "View")) for t, rows in tagged.items()
                                 if any(cell(r.get("View")) for r in rows)], key=lambda t: -t["views"])
    communities = Counter(re.search(r"/r/([^/]+)", r["Link"])[1] for r in rp)
    coverage["rpCommunities"] = len(communities)
    tables["rpSubData"] = [dict(subreddit="r/" + name, count=n) for name, n in communities.most_common(10)]
    categories = list(CATEGORIES.values())
    charts["rp-cat-sent-bar"] = split_chart(rp, "category", categories)
    charts["rp-cat-donut"] = chart(categories, [sum(r["category"] == c for r in rp) for c in categories])
    for c in categories:
        keywords["rp-kw-cloud"][c] = words([r for r in rp if r["sent"] and r["category"] == c])
    topics = tables["rrTopicData"] = {}
    for t, n in Counter(r["Kiruna_Topic"] for r in rr if r["Kiruna_Related"] == "Yes").most_common():
        rows = [r for r in rr if r["Kiruna_Topic"] == t and r["sent"]]
        topics[t] = dict(records=n, **breakdown(rows), compound=round(mean(r["compound"] for r in rows), 3))
        keywords["rr-kw-cloud"][t] = words(rows)
    return dict(coverage=coverage, charts=charts, keywords=keywords, words=ranked, tables=tables)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    options = parser.add_mutually_exclusive_group()
    options.add_argument("--export-candidates", type=Path, help="Private CSV for the local translation toolkit")
    options.add_argument("--translations", type=Path, help="Completed private toolkit CSV")
    args = parser.parse_args()
    if args.export_candidates:
        inputs, _ = read_sources(args.folder)
        with args.export_candidates.open("x", encoding="utf-8", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(["source"])
            writer.writerows([text] for text in candidates(inputs))
    else:
        print(json.dumps(build(args.folder, args.translations), ensure_ascii=False, indent=2))

"""CPU translation in bounded batches. Only model weights persist between requests."""
from functools import lru_cache
import json
import re

from prepare_model import MODEL_DIR


@lru_cache(maxsize=1)
def model():
    import ctranslate2
    import sentencepiece

    vocab = json.loads((MODEL_DIR / "shared_vocabulary.json").read_text(encoding="utf-8"))
    tags = {token for token in vocab if re.fullmatch(r"__[a-z]{2,3}__", token)}
    tokenizer = sentencepiece.SentencePieceProcessor(model_file=str(MODEL_DIR / "sentencepiece.bpe.model"))
    translator = ctranslate2.Translator(str(MODEL_DIR), device="cpu", compute_type="auto",
                                       inter_threads=1, intra_threads=2)
    return tags, tokenizer, translator


def chunks(pieces):
    start = 0
    while start < len(pieces):
        end = min(start + 192, len(pieces))
        if end < len(pieces):
            end = next((i for i in range(end, end - 32, -1) if pieces[i].startswith("▁")), end)
        yield pieces[start:end]
        start = end


def translate(items, results):
    """Update a request-local dictionary, yielding between inference batches."""
    if not items:
        return
    try:
        tags, tokenizer, translator = model()
    except (OSError, ImportError, RuntimeError, ValueError):
        results.update((text, ("Model unavailable", "")) for text in items)
        return
    pending = []
    parts = {}

    def infer():
        try:
            predictions = translator.translate_batch(
                [tokens for _, tokens in pending], target_prefix=[["__en__"] for _ in pending],
                beam_size=2, max_decoding_length=448, no_repeat_ngram_size=4, return_end_token=True)
            for (text, _), prediction in zip(pending, predictions, strict=True):
                tokens = prediction.hypotheses[0] if prediction.hypotheses else []
                part = ""
                if tokens[:1] == ["__en__"] and tokens[-1:] == ["</s>"]:
                    part = tokenizer.decode(tokens[1:-1]).strip()
                parts[text].append(part)
        except (ValueError, RuntimeError):
            for text, _ in pending:
                parts[text].append("")
        pending.clear()

    for text, language in items.items():
        tag = f"__{language.split('-')[0]}__"
        if tag not in tags:
            results[text] = ("Unsupported language", "")
            continue
        parts[text] = []
        for piece in chunks(tokenizer.encode(text, out_type=str)):
            pending.append((text, [tag, *piece, "</s>"]))
            if len(pending) == 8:
                infer()
                yield
    if pending:
        infer()
        yield
    for text, segments in parts.items():
        if not segments or not all(segments):
            results[text] = ("Translation failed", "")
        else:
            results[text] = ("Translated", " ".join(segments))

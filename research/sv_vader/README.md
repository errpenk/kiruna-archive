# Swedish VADER

This directory contains the scoring component of [vaderSentiment-swedish 1.0.3](https://pypi.org/project/vaderSentiment-swedish/1.0.3/) by Alex Gustafsson, adapted from C.J. Hutto's VADER under the included MIT license.

The upstream distribution installs into the same Python module as English VADER. Keeping the Swedish scorer in its own package lets both versions run offline in one worker. This copy omits the demo, debug output and unused lexicon columns, and guards the final token in the negation check.

"""The Catalan README.md and the English README.en.md must say the same thing.

Prose is free to differ, but each section must keep the same heading level,
list items, code blocks, inline code and links in both, so a change made to
only one of them fails here.
"""

import re
import unittest
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALAN = ROOT / "README.md"
ENGLISH = ROOT / "README.en.md"

FENCE = re.compile(r"^```.*?^```", re.M | re.S)
HEADING = re.compile(r"^(#+) ", re.M)
LIST_ITEM = re.compile(r"^\s*(?:[-*]|\d+\.) ", re.M)
INLINE_CODE = re.compile(r"`([^`\n]+)`")
LINK = re.compile(r"\]\(([^)\s]+)\)|<(https?://[^>]+)>")
LANGUAGE_LINE = re.compile(r"^.*\]\(README(?:\.en)?\.md\).*$", re.M)


def sections(path):
    """Split a README into sections, each summarised by what must match."""
    text = LANGUAGE_LINE.sub("", path.read_text(encoding="utf-8"))
    starts = [m.start() for m in HEADING.finditer(text)]
    result = []
    for start, end in zip(starts, starts[1:] + [len(text)]):
        body = text[start:end]
        blocks = FENCE.findall(body)
        prose = FENCE.sub("", body)
        result.append(
            {
                "level": len(HEADING.match(body).group(1)),
                "list items": len(LIST_ITEM.findall(prose)),
                "code blocks": blocks,
                "inline code": Counter(INLINE_CODE.findall(prose)),
                "links": [a or b for a, b in LINK.findall(prose)],
            }
        )
    return result


class ReadmeSyncTests(unittest.TestCase):
    def test_each_links_to_the_other(self):
        self.assertIn("[English](README.en.md)", CATALAN.read_text(encoding="utf-8"))
        self.assertIn("[Català](README.md)", ENGLISH.read_text(encoding="utf-8"))

    def test_same_sections_and_content(self):
        catalan, english = sections(CATALAN), sections(ENGLISH)
        self.assertEqual(
            [s["level"] for s in catalan],
            [s["level"] for s in english],
            "README.md and README.en.md have different headings",
        )
        for number, (ca, en) in enumerate(zip(catalan, english), start=1):
            for key in ca:
                with self.subTest(section=number, check=key):
                    self.assertEqual(
                        ca[key],
                        en[key],
                        f"section {number}: {key} differ between README.md and README.en.md",
                    )


if __name__ == "__main__":
    unittest.main()

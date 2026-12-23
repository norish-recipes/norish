from __future__ import annotations

import json
import unittest
from unittest.mock import patch

from app.main import ParseRequest, parse_recipe


def _page(recipe: dict) -> str:
    recipe = {"@context": "https://schema.org", "@type": "Recipe", **recipe}

    return (
        '<html><head><script type="application/ld+json">'
        f"{json.dumps(recipe)}"
        "</script></head><body><h1>Kartoffelsalat</h1></body></html>"
    )


def _parse(recipe: dict) -> dict:
    response = parse_recipe(
        ParseRequest(url="https://www.lecker.de/kartoffelsalat-12345.html", html=_page(recipe))
    )

    assert response.ok, response
    return response.recipe


class ParserInstructionsTests(unittest.TestCase):
    def test_reads_schema_steps_a_site_scraper_missed(self) -> None:
        # The Lecker scraper reads steps from markup this page does not have.
        recipe = _parse(
            {
                "name": "Kartoffelsalat",
                "recipeIngredient": ["1 kg Kartoffeln", "1 Zwiebel"],
                "recipeInstructions": [
                    {"@type": "HowToStep", "text": "Kartoffeln kochen."},
                    {"@type": "HowToStep", "text": "Zwiebel würfeln."},
                ],
            }
        )

        self.assertEqual(recipe["instructions_list"], ["Kartoffeln kochen.", "Zwiebel würfeln."])

    def test_a_recipe_without_steps_still_parses(self) -> None:
        recipe = _parse({"name": "Kartoffelsalat", "recipeIngredient": ["1 kg Kartoffeln"]})

        self.assertEqual(recipe["title"], "Kartoffelsalat")
        self.assertFalse(recipe.get("instructions_list"))


    def test_hands_over_steps_in_sections_as_they_are(self) -> None:
        # recipe-scrapers would make "Für den Salat" a step of its own.
        steps = [
            {
                "@type": "HowToSection",
                "name": "Für den Salat",
                "itemListElement": [{"@type": "HowToStep", "text": "Kartoffeln kochen."}],
            },
            {
                "@type": "HowToSection",
                "name": "Für das Dressing",
                "itemListElement": [{"@type": "HowToStep", "text": "Zwiebel würfeln."}],
            },
        ]
        recipe = _parse(
            {
                "name": "Kartoffelsalat",
                "recipeIngredient": ["1 kg Kartoffeln"],
                "recipeInstructions": steps,
            }
        )

        self.assertEqual(recipe["recipeInstructions"], steps)

    def test_steps_without_sections_stay_the_scrapers(self) -> None:
        recipe = _parse(
            {
                "name": "Kartoffelsalat",
                "recipeIngredient": ["1 kg Kartoffeln"],
                "recipeInstructions": [{"@type": "HowToStep", "text": "Kartoffeln kochen."}],
            }
        )

        self.assertIsNone(recipe.get("recipeInstructions"))

    def _with_photos(self, steps: list) -> dict:
        return _parse(
            {
                "name": "Kartoffelsalat",
                "recipeIngredient": ["1 kg Kartoffeln"],
                "recipeInstructions": steps,
            }
        )

    def test_photos_join_the_text_steps_without_changing_them(self) -> None:
        photo = "https://www.lecker.de/a.jpg"
        # Per schema.org step: the text lines recipe-scrapers makes of it, the last with the photo.
        cases = {
            "plain": ({"text": "Chop."}, ["Chop."]),
            "own name": ({"name": "Prep", "text": "Chop."}, ["Prep", "Chop."]),
            "name starts the text": (
                {"name": "Chop the onions", "text": "Chop the onions finely."},
                ["Chop the onions finely."],
            ),
            "shortened name": (
                {"name": "Chop the...", "text": "Chop the onions."},
                ["Chop the onions."],
            ),
            "name in another case": (
                {"name": "CHOP", "text": "Chop."},
                ["CHOP", "Chop."],
            ),
            "markup": (
                {"text": "<p>Chop the <strong>onion</strong>.</p>"},
                ["Chop the onion."],
            ),
            "tip": (
                {"text": "Chop.", "itemListElement": [{"@type": "HowToTip", "text": "Cry."}]},
                ["Chop."],
            ),
            "directions": (
                {
                    "text": "Chop. Fry.",
                    "itemListElement": [
                        {"@type": "HowToDirection", "text": "Chop."},
                        {"@type": "HowToDirection", "text": "Fry."},
                    ],
                },
                ["Chop. Fry."],
            ),
            "one direction": (
                {"itemListElement": {"@type": "HowToDirection", "text": "Chop."}},
                ["Chop."],
            ),
        }

        for shape, (step, lines) in cases.items():
            with self.subTest(shape):
                plain = {"@type": "HowToStep", **step}
                rest = {"@type": "HowToStep", "text": "Serve."}

                self.assertEqual(
                    self._with_photos([plain, rest])["instructions_list"], [*lines, "Serve."]
                )

                recipe = self._with_photos([{**plain, "image": photo}, rest])

                self.assertEqual(recipe["instructions_list"], [*lines, "Serve."])
                self.assertEqual(
                    recipe["recipeInstructions"],
                    [
                        *lines[:-1],
                        {"@type": "HowToStep", "text": lines[-1], "image": [photo]},
                        "Serve.",
                    ],
                )

    def test_a_site_scrapers_own_steps_win_over_the_schema_steps(self) -> None:
        photo = "https://www.lecker.de/a.jpg"
        page = _page(
            {
                "name": "Kartoffelsalat",
                "recipeInstructions": [
                    {"@type": "HowToStep", "text": "Kartoffeln kochen.", "image": photo},
                    {"@type": "HowToStep", "text": "Nur im Schema.", "image": photo},
                ],
            }
        )

        def parse(*steps: str) -> dict:
            markup = "".join(
                f'<h3 class="bx-instruction-group__instruction-step"></h3><div><p>{step}</p></div>'
                for step in steps
            )
            response = parse_recipe(
                ParseRequest(
                    url="https://www.lecker.de/kartoffelsalat-12345.html",
                    html=page.replace("</body>", f"{markup}</body>"),
                )
            )

            return response.recipe

        self.assertEqual(
            parse("Kartoffeln kochen.", "Salzen.")["recipeInstructions"],
            [
                {"@type": "HowToStep", "text": "Kartoffeln kochen.", "image": [photo]},
                "Salzen.",
            ],
        )

        unmatched = parse("Salzen.")

        self.assertEqual(unmatched["instructions_list"], ["Salzen."])
        self.assertNotIn("recipeInstructions", unmatched)

    def test_a_step_with_only_a_photo_leaves_no_steps_behind(self) -> None:
        recipe = self._with_photos([{"@type": "HowToStep", "image": "https://www.lecker.de/a.jpg"}])

        self.assertNotIn("recipeInstructions", recipe)

    def test_a_bad_photo_costs_only_itself(self) -> None:
        good = "https://www.lecker.de/a.jpg"
        deep: object = good
        for _ in range(400):
            deep = [deep]

        for shape, bad in {"surrogate": f"{good}\ud800", "deep": deep, "host": "http://["}.items():
            with self.subTest(shape):
                recipe = self._with_photos(
                    [{"@type": "HowToStep", "text": "Chop.", "image": [bad, {"url": good}]}]
                )

                self.assertEqual(recipe["recipeInstructions"][0]["image"], [good])

    def test_relative_photo_urls_resolve_against_the_page(self) -> None:
        recipe = self._with_photos(
            [
                {
                    "@type": "HowToStep",
                    "text": "Chop.",
                    "image": ["/a.jpg", {"contentUrl": "//cdn.lecker.de/b.jpg"}, {"@id": "c.jpg"}],
                }
            ]
        )

        self.assertEqual(
            recipe["recipeInstructions"][0]["image"],
            [
                "https://www.lecker.de/a.jpg",
                "https://cdn.lecker.de/b.jpg",
                "https://www.lecker.de/c.jpg",
            ],
        )

    def test_a_step_line_that_cannot_be_read_does_not_fail_the_parse(self) -> None:
        def fail_on_lines(value: str) -> str:
            # Only the call on the scraper's lines comes after the photos are collected.
            if value == "Serve.":
                raise ValueError(value)
            return value

        with patch("app.main.normalize_string", fail_on_lines):
            recipe = self._with_photos(
                [
                    {"@type": "HowToStep", "text": "Chop.", "image": "/a.jpg"},
                    {"@type": "HowToStep", "text": "Serve."},
                ]
            )

        self.assertEqual(recipe["instructions_list"], ["Chop.", "Serve."])


if __name__ == "__main__":
    unittest.main()

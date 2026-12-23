from __future__ import annotations

import json
import logging
import os
import re
import signal
import threading
import time
from typing import Any, Literal
from urllib.parse import urljoin, urlparse

from bs4 import BeautifulSoup
from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict, Field, HttpUrl
from recipe_scrapers import scrape_html
from recipe_scrapers.__version__ import __version__ as RECIPE_SCRAPERS_VERSION
from recipe_scrapers._exceptions import NoSchemaFoundInWildMode
from recipe_scrapers._exceptions import RecipeSchemaNotFound
from recipe_scrapers._exceptions import RecipeScrapersExceptions
from recipe_scrapers._exceptions import WebsiteNotImplementedError
from recipe_scrapers._utils import normalize_string


FailureCode = Literal[
    "WebsiteNotImplementedError",
    "NoSchemaFoundInWildMode",
    "RecipeSchemaNotFound",
    "ParserError",
]


class ParseRequest(BaseModel):
    url: HttpUrl
    html: str = Field(min_length=1)


class ParserMetadata(BaseModel):
    mode: Literal["supported", "wild"]
    scraper: str
    host: str | None = None
    siteName: str | None = None
    version: str


class EmbeddedVideo(BaseModel):
    contentUrl: HttpUrl | None = None
    url: HttpUrl | None = None
    thumbnailUrl: HttpUrl | list[HttpUrl] | None = None
    duration: str | None = None
    name: str | None = None
    description: str | None = None


class ParserMedia(BaseModel):
    images: list[HttpUrl] = Field(default_factory=list)
    videos: list[EmbeddedVideo] = Field(default_factory=list)


class ParseSuccess(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    ok: Literal[True] = True
    canonicalUrl: HttpUrl | None = None
    parser: ParserMetadata
    recipe: dict[str, Any]
    media: ParserMedia = Field(default_factory=ParserMedia)


class ParseFailure(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    ok: Literal[False] = False
    error: FailureCode
    message: str
    parser: ParserMetadata | None = None


ParseResponse = ParseSuccess | ParseFailure

app = FastAPI(title="Norish Parser API", version="0.1.0")
logger = logging.getLogger("uvicorn.error")


def _stop_with_parent() -> None:
    """Stop this parser's process group once the Norish server that started it is gone, even killed."""
    parent = int(os.environ.get("PARSER_API_PARENT_PID") or 0)

    if not parent or not hasattr(os, "killpg"):
        return

    def watch() -> None:
        while True:
            time.sleep(2)
            try:
                os.kill(parent, 0)
            except ProcessLookupError:
                os.killpg(os.getpgrp(), signal.SIGTERM)
                return
            except PermissionError:
                pass

    threading.Thread(target=watch, daemon=True).start()


_stop_with_parent()


def _trimmed(value: Any) -> str | None:
    if not isinstance(value, str):
        return None

    trimmed = value.strip()
    return trimmed or None


def _dedupe_urls(candidates: list[str]) -> list[str]:
    seen: set[str] = set()
    ordered: list[str] = []

    for candidate in candidates:
        normalized = _trimmed(candidate)
        if not normalized or normalized in seen:
            continue

        seen.add(normalized)
        ordered.append(normalized)

    return ordered


def _resolve_url(candidate: Any, base_url: str) -> str | None:
    value = _trimmed(candidate)
    if not value:
        return None

    resolved = urljoin(base_url, value)
    parsed = urlparse(resolved)

    if parsed.scheme not in {"http", "https"}:
        return None

    return resolved


def _resolve_url_list(candidates: list[str], base_url: str) -> list[str]:
    resolved: list[str] = []

    for candidate in candidates:
        normalized = _resolve_url(candidate, base_url)
        if normalized:
            resolved.append(normalized)

    return _dedupe_urls(resolved)


def _resolve_thumbnail_urls(value: Any, base_url: str) -> str | list[str] | None:
    if isinstance(value, list):
        resolved = _resolve_url_list([item for item in value if isinstance(item, str)], base_url)
        return resolved or None

    return _resolve_url(value, base_url)


def _flatten_images(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value]

    if isinstance(value, list):
        flattened: list[str] = []
        for item in value:
            flattened.extend(_flatten_images(item))
        return flattened

    if isinstance(value, dict):
        candidates: list[str] = []
        for key in ("url", "contentUrl", "thumbnailUrl", "image"):
            if key in value:
                candidates.extend(_flatten_images(value[key]))
        return candidates

    return []


def _extract_json_ld_roots(html: str) -> list[Any]:
    soup = BeautifulSoup(html, "html.parser")
    roots: list[Any] = []

    for element in soup.select('script[type="application/ld+json"]'):
        raw_json = element.string or element.get_text() or ""
        raw_json = raw_json.strip()

        if not raw_json:
            continue

        try:
            parsed = json.loads(raw_json)
        except json.JSONDecodeError:
            continue

        roots.append(parsed)

    return roots


def _extract_embedded_videos(html: str, base_url: str) -> list[EmbeddedVideo]:
    collected: list[EmbeddedVideo] = []

    def visit(node: Any) -> None:
        if isinstance(node, list):
            for item in node:
                visit(item)
            return

        if not isinstance(node, dict):
            return

        raw_type = node.get("@type") or node.get("type")
        types = raw_type if isinstance(raw_type, list) else [raw_type]
        lowered_types = {str(value).lower() for value in types if value}

        if "videoobject" in lowered_types:
            try:
                content_url = _resolve_url(node.get("contentUrl"), base_url)
                page_url = _resolve_url(node.get("url"), base_url)
                thumbnail_url = _resolve_thumbnail_urls(node.get("thumbnailUrl"), base_url)

                if not content_url and not page_url:
                    return

                collected.append(
                    EmbeddedVideo(
                        contentUrl=content_url,
                        url=page_url,
                        thumbnailUrl=thumbnail_url,
                        duration=_trimmed(node.get("duration")),
                        name=_trimmed(node.get("name")),
                        description=_trimmed(node.get("description")),
                    )
                )
            except Exception:
                pass

        for value in node.values():
            visit(value)

    for root in _extract_json_ld_roots(html):
        visit(root)

    deduped: list[EmbeddedVideo] = []
    seen_keys: set[str] = set()

    for video in collected:
        key = f"{video.contentUrl}|{video.url}|{video.name}"
        if key in seen_keys:
            continue

        seen_keys.add(key)
        deduped.append(video)

    return deduped


def _extract_image_candidates(html: str, recipe: dict[str, Any], base_url: str) -> list[str]:
    soup = BeautifulSoup(html, "html.parser")
    candidates: list[str] = []

    candidates.extend(_flatten_images(recipe.get("image")))

    for selector in (
        'meta[property="og:image"]',
        'meta[property="og:image:url"]',
        'meta[name="twitter:image"]',
        'meta[property="twitter:image"]',
    ):
        content = soup.select_one(selector)
        if content and content.get("content"):
            candidates.append(content["content"])

    for root in _extract_json_ld_roots(html):
        candidates.extend(_flatten_images(root))

    return _resolve_url_list(candidates, base_url)


def _build_parser_metadata(scraper: Any, mode: Literal["supported", "wild"]) -> ParserMetadata:
    host = None
    site_name = None

    try:
        host = _trimmed(scraper.host())
    except Exception:
        pass

    try:
        site_name = _trimmed(scraper.site_name())
    except Exception:
        pass

    return ParserMetadata(
        mode=mode,
        scraper=type(scraper).__name__,
        host=host,
        siteName=site_name,
        version=RECIPE_SCRAPERS_VERSION,
    )


def _fill_missing_instructions(scraper: Any, recipe: dict[str, Any]) -> None:
    """Read the page's schema.org steps when the site's own scraper finds none.

    A site scraper reads steps from the page's markup, and when that markup
    changes it returns an empty string rather than failing, so the schema.org
    fallback never runs: lecker.de's scraper missed six well-formed HowToSteps.
    A page with no steps anywhere stays without them.
    """
    if _trimmed(recipe.get("instructions")):
        return

    try:
        instructions = _trimmed(scraper.schema.instructions())
    except Exception:
        return

    if not instructions:
        return

    recipe["instructions"] = instructions
    recipe["instructions_list"] = [line for line in instructions.split("\n") if line]


def _keep_instruction_sections(scraper: Any, recipe: dict[str, Any]) -> None:
    """Hand over the page's schema.org steps as they are when they come in sections.

    recipe-scrapers turns a HowToSection's name into a step of its own; Norish
    reads the sections into headings.
    """
    try:
        steps = scraper.schema.data.get("recipeInstructions")
    except Exception:
        return

    if isinstance(steps, list) and any(
        isinstance(step, dict) and "HowToSection" in str(step.get("@type")) for step in steps
    ):
        recipe["recipeInstructions"] = steps


def _schema_step_photos(
    scraper: Any, node: Any, photos: dict[str, list[str]], base_url: str
) -> None:
    """Collect the photos of schema.org steps by the text recipe-scrapers gives each step."""
    if isinstance(node, list):
        for item in node:
            _schema_step_photos(scraper, item, photos, base_url)
    elif isinstance(node, dict) and node.get("@type") != "HowToStep":
        _schema_step_photos(scraper, node.get("itemListElement"), photos, base_url)
    elif isinstance(node, dict) and (image := node.get("image")):
        try:
            # A step's name comes first as a line of its own; the text is the last line.
            text = normalize_string(scraper.schema._extract_howto_instructions_text(node)[-1])
        except Exception:
            return

        for item in image if isinstance(image, list) else [image]:
            try:
                if isinstance(item, dict):
                    item = item.get("url") or item.get("contentUrl") or item.get("@id")
                if url := _resolve_url(item, base_url):
                    url.encode()  # A lone surrogate would fail the whole response.
                    photos.setdefault(text, []).append(url)
            except ValueError:
                continue


def _attach_step_photos(scraper: Any, recipe: dict[str, Any], base_url: str) -> None:
    """Add step photos to the text steps; a photo without a step of the same text is dropped."""
    lines = recipe.get("instructions_list")
    if recipe.get("recipeInstructions") or not lines:
        return

    photos: dict[str, list[str]] = {}
    try:
        steps = scraper.schema.data.get("recipeInstructions")
        _schema_step_photos(scraper, steps, photos, base_url)
        images = [photos.get(normalize_string(line)) for line in lines]
    except Exception:
        return

    if any(images):
        recipe["recipeInstructions"] = [
            {"@type": "HowToStep", "text": line, "image": image} if image else line
            for line, image in zip(lines, images)
        ]


def _map_failure_code(error: Exception) -> FailureCode:
    if isinstance(error, WebsiteNotImplementedError):
        return "WebsiteNotImplementedError"
    if isinstance(error, NoSchemaFoundInWildMode):
        return "NoSchemaFoundInWildMode"
    if isinstance(error, RecipeSchemaNotFound):
        return "RecipeSchemaNotFound"
    return "ParserError"


# extruct drops every JSON-LD block on a page when one tag is empty. No part of the pattern scans
# past the next `<` or `>`, which keeps it linear; type and emptiness are checked outside it.
SCRIPT = re.compile(r"<script\b([^<>]*)>([^<]*)</script[^<>]*>", re.IGNORECASE)


def _drop_empty_json_ld(match: re.Match[str]) -> str:
    empty = "application/ld+json" in match[1].lower() and not match[2].strip()
    return "" if empty else match[0]


def _run_scraper(html: str, url: str) -> tuple[Any, Literal["supported", "wild"]]:
    html = SCRIPT.sub(_drop_empty_json_ld, html)
    try:
        return scrape_html(html=html, org_url=url, best_image=True), "supported"
    except WebsiteNotImplementedError:
        return scrape_html(html=html, org_url=url, supported_only=False, best_image=True), "wild"


@app.get("/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "recipeScrapersVersion": RECIPE_SCRAPERS_VERSION,
    }


@app.post("/parse", response_model=ParseResponse)
def parse_recipe(request: ParseRequest) -> ParseResponse:
    request_url = str(request.url)

    try:
        scraper, mode = _run_scraper(request.html, request_url)
        parser = _build_parser_metadata(scraper, mode)
        recipe = scraper.to_json()
        _fill_missing_instructions(scraper, recipe)
        _keep_instruction_sections(scraper, recipe)
        _attach_step_photos(scraper, recipe, request_url)

        logger.info(
            "parser scrape success url=%s scraper=%s mode=%s",
            request_url,
            parser.scraper,
            parser.mode,
        )

        canonical_url = None
        try:
            canonical_url = _trimmed(scraper.canonical_url())
        except Exception:
            canonical_url = None

        response = ParseSuccess(
            canonicalUrl=canonical_url,
            parser=parser,
            recipe=recipe,
            media=ParserMedia(
                images=_extract_image_candidates(request.html, recipe, request_url),
                videos=_extract_embedded_videos(request.html, request_url),
            ),
        )

        return response
    except RecipeScrapersExceptions as error:
        response = ParseFailure(
            error=_map_failure_code(error),
            message=str(error),
            parser=ParserMetadata(
                mode="wild" if isinstance(error, NoSchemaFoundInWildMode) else "supported",
                scraper="unknown",
                version=RECIPE_SCRAPERS_VERSION,
            ),
        )

        logger.warning(
            "parser scraper error url=%s error=%s",
            request_url,
            type(error).__name__,
        )

        return response
    except Exception as error:
        response = ParseFailure(
            error="ParserError",
            message=str(error),
            parser=ParserMetadata(
                mode="supported",
                scraper="unknown",
                version=RECIPE_SCRAPERS_VERSION,
            ),
        )

        logger.exception(
            "parser unexpected error url=%s",
            request_url,
        )

        return response

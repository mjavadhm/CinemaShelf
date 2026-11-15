"""Terminal activity ordering and event-loop responsiveness."""

import asyncio
import logging
import threading
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.adapters.letterboxd import LetterboxdBrowserScraper
from app.modules.integrations.service import IntegrationsService


def test_page_request_is_logged_before_navigation_and_extraction(caplog):
    scraper = LetterboxdBrowserScraper()
    scraper._page = MagicMock()
    scraper._page.html = "<html></html>"
    caplog.set_level(logging.INFO)

    def navigate(url):
        assert caplog.records[-1].event == "letterboxd.page.requested"
        assert not any(
            getattr(r, "event", "") == "letterboxd.page.extracted"
            for r in caplog.records
        )

    scraper._page.get.side_effect = navigate
    assert scraper.scrape_user_films("demo", max_pages=1) == []
    events = [getattr(r, "event", "") for r in caplog.records]
    assert events.index("letterboxd.page.loaded") < events.index(
        "letterboxd.page.extracted"
    )
    assert "letterboxd.page.empty" in events


@pytest.mark.asyncio
async def test_browser_failure_is_visible_without_blocking_event_loop(
    db_session, caplog
):
    started = threading.Event()
    release = threading.Event()
    scraper = MagicMock()

    def scrape(**kwargs):
        started.set()
        release.wait(timeout=2)
        raise RuntimeError("private browser exception")

    scraper.scrape_user_films.side_effect = scrape
    service = IntegrationsService(db_session, letterboxd_scraper=scraper)
    service._process_items = AsyncMock()
    caplog.set_level(logging.INFO)
    task = asyncio.create_task(
        service.sync_via_browser("demo", include_watchlist=False)
    )
    try:
        for _ in range(100):
            if started.is_set():
                break
            await asyncio.sleep(0.005)
        assert started.is_set()
        assert not task.done()
    finally:
        release.set()
    with pytest.raises(RuntimeError):
        await task
    marked = [
        r for r in caplog.records if getattr(r, "event", "").startswith("letterboxd.")
    ]
    assert marked[0].event == "letterboxd.sync.started"
    assert marked[-1].event == "letterboxd.sync.failed"
    assert all("private browser exception" not in r.getMessage() for r in marked)
    service._process_items.assert_not_awaited()

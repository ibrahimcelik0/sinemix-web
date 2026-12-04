"""Onboarding (cold start) için popüler yapım ızgarası ve tür listesini hazırlar."""

from collections import Counter
from typing import Any, Dict, List, Set, Tuple

from app.features.catalog.repository import CatalogRepository, extract_genre_names

ONBOARDING_GRID_SIZE = 30
ONBOARDING_TARGET = 5
ONBOARDING_GENRE_LIMIT = 12


def get_onboarding_grid(watchlist_items: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Popülerliğe göre ilk 30 yapımı ve katalogdaki en yaygın türleri döndürür.

    Kullanıcının zaten işaretlediği yapımlar ızgarada seçili olarak gelir.
    """
    watched: Set[Tuple[int, str]] = {
        (int(w.get("tmdb_id", 0)), str(w.get("media_type", "movie"))) for w in watchlist_items
    }
    catalog = CatalogRepository.get_all()
    ranked = sorted(catalog, key=lambda i: float(i.get("popularity") or 0), reverse=True)

    items: List[Dict[str, Any]] = []
    genre_counter: Counter = Counter()
    for item in ranked:
        genres = extract_genre_names(item.get("genres"))
        genre_counter.update(genres)
        if len(items) >= ONBOARDING_GRID_SIZE:
            continue
        key = (int(item["tmdb_id"]), str(item.get("media_type", "movie")))
        items.append({
            "tmdb_id": key[0],
            "media_type": key[1],
            "title": item.get("tr_title") or item.get("title") or "",
            "poster_path": CatalogRepository.normalize_poster_url(item.get("poster_path")),
            "release_year": item.get("release_year") or "",
            "genres": genres,
            "selected": key in watched,
        })

    return {
        "items": items,
        "genres": [g for g, _ in genre_counter.most_common(ONBOARDING_GENRE_LIMIT)],
        "selected_count": len(watched),
        "target": ONBOARDING_TARGET,
    }


def needs_onboarding(watchlist_count: int) -> bool:
    """İzleme listesinde hedeften az yapım varsa onboarding gösterilir."""
    return watchlist_count < ONBOARDING_TARGET

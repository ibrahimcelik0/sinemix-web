"""Movies feature iş mantığı (Business logic ve film yorumları deposu)."""

from datetime import datetime
import json
from pathlib import Path
import secrets
from typing import Any, Dict, List, Optional
from app.core.tmdb_fallback import FALLBACK_TMDB_CATALOG
from app.core.utils import FILM_VERITABANI, find_by_field

_TR_MONTHS = [
    "", "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
]


def _get_comments_file() -> Path:
    data_dir = Path(__file__).resolve().parent.parent.parent.parent / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    return data_dir / "comments.json"


def _load_all_comments() -> List[Dict[str, Any]]:
    path = _get_comments_file()
    if not path.exists():
        return []
    try:
        raw = path.read_text(encoding="utf-8").strip()
        if not raw:
            return []
        data = json.loads(raw)
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _save_all_comments(comments: List[Dict[str, Any]]) -> None:
    path = _get_comments_file()
    path.write_text(json.dumps(comments, ensure_ascii=False, indent=2), encoding="utf-8")


def _format_comment_date(iso_str: str) -> str:
    try:
        dt = datetime.fromisoformat(iso_str)
        month_name = _TR_MONTHS[dt.month] if 1 <= dt.month <= 12 else ""
        return f"{dt.day} {month_name} {dt.year} • {dt.strftime('%H:%M')}"
    except Exception:
        return ""


def get_comments_for_movie(film_title: str) -> List[Dict[str, Any]]:
    """Belirtilen filme ait yorumları en yeniden en eskiye sıralı döndürür."""
    target = (film_title or "").strip().casefold()
    if not target:
        return []
    result: List[Dict[str, Any]] = []
    for entry in _load_all_comments():
        if not isinstance(entry, dict):
            continue
        if str(entry.get("film_title", "")).strip().casefold() == target:
            item = dict(entry)
            item["username"] = str(item.get("username", "")).strip().lstrip("@")
            item["is_spoiler"] = bool(item.get("is_spoiler", False))
            item["created_at_label"] = _format_comment_date(str(item.get("created_at", "")))
            result.append(item)
    result.sort(key=lambda x: str(x.get("created_at", "")), reverse=True)
    return result


def add_comment_for_movie(
    film_title: str,
    username: str,
    content: str,
    is_spoiler: bool = False,
) -> Dict[str, Any]:
    """Yeni bir film yorumunu yalnızca kullanıcı adı ve spoiler bilgisiyle kaydeder."""
    clean_title = (film_title or "").strip()
    clean_username = (username or "").strip().lstrip("@")
    clean_content = (content or "").strip()
    now_iso = datetime.now().isoformat(timespec="seconds")

    record = {
        "id": secrets.token_hex(6),
        "film_title": clean_title,
        "username": clean_username,
        "content": clean_content,
        "is_spoiler": bool(is_spoiler),
        "created_at": now_iso,
    }
    comments = _load_all_comments()
    comments.insert(0, record)
    _save_all_comments(comments)

    record["created_at_label"] = _format_comment_date(now_iso)
    return record


def resolve_catalog_detail_target(film_title: str) -> Optional[Dict[str, Any]]:
    """Film başlığından katalogdaki media_type ve tmdb_id bilgisini bulur (geri dönüş linki için)."""
    target = (film_title or "").strip().casefold()
    if not target:
        return None
    catalog_path = Path(__file__).resolve().parent.parent.parent.parent / "data" / "catalog.json"
    if catalog_path.exists():
        try:
            items = json.loads(catalog_path.read_text(encoding="utf-8"))
            for item in items:
                if str(item.get("title", "")).strip().casefold() == target:
                    return {
                        "media_type": item.get("media_type", "movie"),
                        "tmdb_id": int(item["tmdb_id"]),
                    }
        except Exception:
            pass
    for item in FALLBACK_TMDB_CATALOG:
        if str(item.get("title", "")).strip().casefold() == target:
            return {
                "media_type": item.get("media_type", "movie"),
                "tmdb_id": int(item["tmdb_id"]),
            }
    return None


def get_all_movies() -> List[Dict[str, Any]]:
    """Tüm filmlerin listesini döndürür."""
    return FILM_VERITABANI


def get_movie_by_id(movie_id: int) -> Optional[Dict[str, Any]]:
    """Verilen ID'ye sahip filmi veya TMDB yapımını döndürür. Bulunamazsa None döner."""
    found = find_by_field(FILM_VERITABANI, "id", movie_id)
    if found:
        return found

    for item in FALLBACK_TMDB_CATALOG:
        if int(item["tmdb_id"]) == int(movie_id):
            return {
                "id": int(item["tmdb_id"]),
                "isim": item["title"],
                "puan": str(item.get("vote_average", "8.0")),
                "yil": item.get("release_year", 2024),
                "tur": ", ".join(item.get("genres", [])),
                "yonetmen": item.get("director", ""),
                "resim": item["poster_path"],
                "konu": item.get("overview", ""),
            }
    return None


def get_default_movie() -> Optional[Dict[str, Any]]:
    """Varsayılan olarak ilk filmi döndürür (/detay rotası için)."""
    return FILM_VERITABANI[0] if FILM_VERITABANI else None

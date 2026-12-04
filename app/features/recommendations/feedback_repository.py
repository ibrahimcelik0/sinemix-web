"""
Kullanıcı sinyalleri deposu: `data/feedback/<user_id>.json`

Öneri ekranındaki geri bildirimleri ("İlgilenmiyorum", "Zaten izledim", "Daha fazla böyle")
ve onboarding'deki isteğe bağlı tür tercihlerini kullanıcı bazında saklar.

Dosya biçimi:
{
  "genre_prefs": ["Bilim Kurgu", "Gerilim"],
  "events": [
    {"tmdb_id": 603, "media_type": "movie", "action": "not_interested", "at": "2026-12-04T10:00:00Z"}
  ]
}

Algoritma bu veriyi yalnızca aday filtresi olarak kullanır (bkz. `excluded_keys`);
skor formülü değişmez. "Daha fazla böyle" sinyali ileride ağırlıklandırma için kaydedilir.
"""

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

VALID_ACTIONS = ("not_interested", "already_watched", "more_like_this")
EXCLUDING_ACTIONS = ("not_interested", "already_watched")


class FeedbackRepository:
    """Kullanıcı başına geri bildirim ve tercih dosyasını yönetir."""

    @staticmethod
    def _get_dir() -> Path:
        base_dir = Path(__file__).resolve().parents[3]
        feedback_dir = base_dir / "data" / "feedback"
        feedback_dir.mkdir(parents=True, exist_ok=True)
        return feedback_dir

    @classmethod
    def _path(cls, user_id: str) -> Path:
        safe_id = "".join(ch for ch in str(user_id) if ch.isalnum() or ch in "-_") or "anon"
        return cls._get_dir() / f"{safe_id}.json"

    @classmethod
    def load(cls, user_id: Optional[str]) -> Dict[str, Any]:
        empty: Dict[str, Any] = {"genre_prefs": [], "events": []}
        if not user_id:
            return empty
        path = cls._path(user_id)
        if not path.exists():
            return empty
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return empty
        data.setdefault("genre_prefs", [])
        data.setdefault("events", [])
        return data

    @classmethod
    def _save(cls, user_id: str, data: Dict[str, Any]) -> None:
        path = cls._path(user_id)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(path)

    @classmethod
    def add_event(cls, user_id: str, tmdb_id: int, media_type: str, action: str) -> Dict[str, Any]:
        if action not in VALID_ACTIONS:
            raise ValueError(f"Geçersiz geri bildirim türü: {action}")
        data = cls.load(user_id)
        # Aynı yapım için aynı eylem tekrar eklenmez; en son hali saklanır
        data["events"] = [
            e for e in data["events"]
            if not (int(e.get("tmdb_id", 0)) == int(tmdb_id) and e.get("media_type") == media_type and e.get("action") == action)
        ]
        event = {
            "tmdb_id": int(tmdb_id),
            "media_type": media_type,
            "action": action,
            "at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        data["events"].append(event)
        cls._save(user_id, data)
        return event

    @classmethod
    def remove_event(cls, user_id: str, tmdb_id: int, media_type: str, action: str) -> bool:
        """"Geri al" için: verilen eylemi siler."""
        data = cls.load(user_id)
        before = len(data["events"])
        data["events"] = [
            e for e in data["events"]
            if not (int(e.get("tmdb_id", 0)) == int(tmdb_id) and e.get("media_type") == media_type and e.get("action") == action)
        ]
        if len(data["events"]) != before:
            cls._save(user_id, data)
            return True
        return False

    @classmethod
    def excluded_keys(cls, user_id: Optional[str]) -> Set[Tuple[int, str]]:
        """Öneri adaylarından çıkarılacak (tmdb_id, media_type) çiftleri."""
        return {
            (int(e["tmdb_id"]), str(e.get("media_type", "movie")))
            for e in cls.load(user_id)["events"]
            if e.get("action") in EXCLUDING_ACTIONS and e.get("tmdb_id")
        }

    @classmethod
    def more_like_this(cls, user_id: Optional[str]) -> List[Dict[str, Any]]:
        return [e for e in cls.load(user_id)["events"] if e.get("action") == "more_like_this"]

    @classmethod
    def set_genre_prefs(cls, user_id: str, genres: List[str]) -> List[str]:
        data = cls.load(user_id)
        data["genre_prefs"] = [str(g).strip() for g in genres if str(g).strip()][:12]
        cls._save(user_id, data)
        return data["genre_prefs"]

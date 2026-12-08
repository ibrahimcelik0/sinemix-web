"""Movies feature endpoint'leri (Eski /film/<id> rotalarını yeni /detail/<media_type>/<tmdb_id> sayfasına yönlendirir ve film yorumlarını yönetir)."""

from flask import Blueprint, flash, redirect, render_template, request, url_for
from app.features.auth.services import get_current_user
from app.features.catalog.services import resolve_legacy_id
from app.features.movies.services import (
    add_comment_for_movie,
    get_comments_for_movie,
    resolve_catalog_detail_target,
)

movies_bp = Blueprint(
    "movies",
    __name__,
    template_folder="templates",
)


@movies_bp.route("/film/<int:id>")
def film_detay(id: int):
    """Eski film detay rotasını yeni sinematik detay sayfasına yönlendirir."""
    resolved = resolve_legacy_id(id, "movie")
    return redirect(url_for("catalog.detail", media_type=resolved["media_type"], tmdb_id=resolved["tmdb_id"]))


@movies_bp.route("/detay")
def detay():
    """Varsayılan detay sayfası görünümü."""
    return redirect(url_for("catalog.detail", media_type="movie", tmdb_id=157336))


@movies_bp.route("/yorum_yap/<string:film_ismi>", methods=["GET", "POST"])
@movies_bp.route("/yorum-yap/<string:film_ismi>", methods=["GET", "POST"])
def yorum_yap(film_ismi: str):
    """Belirli bir film için sinema bileti tasarımlı yorum yapma ve okuma sayfası."""
    current_user = get_current_user()
    is_embedded = (request.args.get("embed") == "1") or (request.form.get("embed") == "1")

    if request.method == "POST":
        if not current_user:
            flash("Yorum paylaşmak için önce hesabınıza giriş yapmalısınız.", "error")
            return redirect(url_for("auth.login", next=request.path))

        yorum_metni = (request.form.get("yorum") or "").strip()
        is_spoiler = request.form.get("is_spoiler") in ("on", "true", "1", "yes")

        if not yorum_metni or len(yorum_metni) < 2:
            flash("Lütfen en az 2 karakterlik bir yorum yazın.", "error")
            if is_embedded:
                return redirect(url_for("movies.yorum_yap", film_ismi=film_ismi, embed="1"))
            return redirect(url_for("movies.yorum_yap", film_ismi=film_ismi))

        username = (current_user.get("username") or "").strip().lstrip("@")
        add_comment_for_movie(
            film_title=film_ismi,
            username=username,
            content=yorum_metni,
            is_spoiler=is_spoiler,
        )
        flash("Yorumun paylaşıldı.", "success")
        if is_embedded:
            return redirect(url_for("movies.yorum_yap", film_ismi=film_ismi, embed="1"))
        return redirect(url_for("movies.yorum_yap", film_ismi=film_ismi))

    comments = get_comments_for_movie(film_ismi)
    detail_target = resolve_catalog_detail_target(film_ismi)
    back_url = (
        url_for("catalog.detail", media_type=detail_target["media_type"], tmdb_id=detail_target["tmdb_id"])
        if detail_target
        else url_for("catalog.discover")
    )

    return render_template(
        "movies/yorum.html",
        film_adi=film_ismi,
        comments=comments,
        back_url=back_url,
        is_embedded=is_embedded,
    )

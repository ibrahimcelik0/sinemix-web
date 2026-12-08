// Onboarding (cold start): tek tıkla "izledim" seçimi, ilerleme sayacı ve isteğe bağlı tür tercihi
document.addEventListener("DOMContentLoaded", () => {
    const root = document.getElementById("onboardingRoot");
    if (!root || !window.SinePusulaUI) return;
    const UI = window.SinePusulaUI;

    const target = Number(root.dataset.target || 5);
    let count = Number(root.dataset.initialCount || 0);
    const grid = document.getElementById("obGrid");
    const fill = document.getElementById("obProgressFill");
    const counterText = document.getElementById("obCounterText");
    const progress = root.querySelector('[role="progressbar"]');
    const continueBtn = document.getElementById("obContinueBtn");

    function renderProgress() {
        const done = Math.min(count, target);
        fill.style.width = `${(done / target) * 100}%`;
        progress.setAttribute("aria-valuenow", String(done));
        const remaining = target - count;
        counterText.innerHTML = remaining > 0
            ? `<strong>${remaining} yapım daha seç</strong>, önerilerin hazırlansın`
            : `<strong>Harika!</strong> ${count} yapım seçtin, önerilerin hazır.`;
        continueBtn.disabled = count < 1;
        continueBtn.textContent = remaining > 0 && count > 0
            ? `Önerilerimi göster (${count}/${target})`
            : "Önerilerimi göster";
        root.classList.toggle("is-complete", remaining <= 0);
    }

    function itemFromButton(btn) {
        return {
            tmdb_id: Number(btn.dataset.tmdbId),
            media_type: btn.dataset.mediaType,
            title: btn.dataset.title,
            poster_path: btn.dataset.poster,
        };
    }

    function setPressed(btn, pressed) {
        btn.setAttribute("aria-pressed", pressed ? "true" : "false");
        const state = btn.querySelector(".ob-card__state");
        if (state) state.textContent = pressed ? "izlendi olarak seçildi" : "";
    }

    grid.addEventListener("click", async (e) => {
        const btn = e.target.closest(".ob-card");
        if (!btn || btn.dataset.busy) return;
        const item = itemFromButton(btn);
        const wasPressed = btn.getAttribute("aria-pressed") === "true";

        // İyimser güncelleme: arayüz anında tepki verir, hata olursa geri alınır
        setPressed(btn, !wasPressed);
        count += wasPressed ? -1 : 1;
        renderProgress();
        btn.dataset.busy = "1";
        try {
            if (wasPressed) {
                await UI.unwatch(item);
            } else {
                await UI.watch(item, null);
            }
        } catch (err) {
            setPressed(btn, wasPressed);
            count += wasPressed ? 1 : -1;
            renderProgress();
            UI.handleError(err);
        } finally {
            delete btn.dataset.busy;
        }
    });

    // Tür tercihleri: seçilen türlerdeki yapımlar ızgarada öne gelir, tercih kaydedilir
    const chips = Array.from(root.querySelectorAll(".chip[data-genre]"));
    let saveTimer = null;

    function selectedGenres() {
        return chips.filter((c) => c.getAttribute("aria-pressed") === "true").map((c) => c.dataset.genre);
    }

    function reorderGrid() {
        const genres = selectedGenres();
        const cells = Array.from(grid.children);
        cells.sort((a, b) => {
            const score = (cell) => {
                const g = (cell.dataset.genres || "").split("|");
                return genres.filter((x) => g.includes(x)).length;
            };
            return (score(b) - score(a)) || (Number(a.dataset.order) - Number(b.dataset.order));
        });
        cells.forEach((c) => {
            const g = (c.dataset.genres || "").split("|");
            c.classList.toggle("is-match", genres.length > 0 && genres.some((x) => g.includes(x)));
            grid.appendChild(c);
        });
    }

    chips.forEach((chip) => {
        chip.addEventListener("click", () => {
            const pressed = chip.getAttribute("aria-pressed") === "true";
            chip.setAttribute("aria-pressed", pressed ? "false" : "true");
            reorderGrid();
            clearTimeout(saveTimer);
            saveTimer = setTimeout(() => {
                UI.api("/api/preferences/genres", { method: "POST", body: { genres: selectedGenres() } })
                    .catch(UI.handleError);
            }, 500);
        });
    });

    continueBtn.addEventListener("click", () => {
        continueBtn.disabled = true;
        continueBtn.textContent = "Önerilerin hazırlanıyor…";
        continueBtn.setAttribute("aria-busy", "true");
        window.location.href = root.dataset.nextUrl;
    });

    if (selectedGenres().length) reorderGrid();
    renderProgress();
});

(() => {
  "use strict";
  if (window.VSBundleSection) {
    window.VSBundleSection.mount(document);
    return;
  }
  const d = (b) =>
      String(b ?? "").replace(
        /[&<>"']/g,
        (t) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[t],
      ),
    m = (b) => (typeof b == "string" ? b : b?.src || ""),
    v =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
    y =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="m3 16 13-13 5 5L8 21Z M13 6l3 3 M10 9l2 2 M7 12l3 3 M4 15l2 2"/></svg>';
  class g {
    constructor(t) {
      ((this.section = t),
        (this.id = t.dataset.sectionId),
        (this.shopifySectionId = t.dataset.shopifySectionId),
        (this.config = JSON.parse(
          t.querySelector("[data-bundle-config]").textContent,
        )),
        (this.maxProducts = Math.max(1, Number(this.config.maxProducts) || 2)),
        (this.offerProducts = Math.min(
          this.maxProducts,
          Math.max(1, Number(this.config.offerProducts) || 2),
        )),
        (this.allowAdditionalProducts =
          this.config.allowAdditionalProducts === !0),
        (this.requiredProducts = Math.min(
          this.offerProducts,
          Math.max(
            1,
            Number(this.config.requiredProducts) || this.offerProducts,
          ),
        )),
        (this.freeProducts = Math.max(
          0,
          Number(this.config.freeProducts) || 0,
        )),
        (this.discountType = ["fixed_price", "percentage", "free"].includes(
          this.config.discountType,
        )
          ? this.config.discountType
          : "fixed_price"),
        (this.discountValue = Math.max(
          0,
          Number(this.config.discountValue) || 0,
        )),
        (this.root = window.Shopify?.routes?.root || "/"),
        (this.products = new Map()),
        (this.loadedPageURLs = new Set()),
        (this.selected = []),
        (this.busy = !1),
        (this.packExpanded = !1),
        (this.events =
          typeof AbortController == "function" ? new AbortController() : null),
        (this.listeners = []),
        (this.grid = t.querySelector("[data-grid]")),
        (this.modal = t.querySelector("[data-modal]")),
        (this.panel = this.modal.querySelector(".vs-modal-panel")),
        (this.modalContent = this.modal.querySelector("[data-modal-content]")),
        (this.loadButton = t.querySelector("[data-load-more]")),
        (this.bottomBar = t.querySelector("[data-bottom-bar]")),
        (this.packDetails = this.bottomBar.querySelector(
          "[data-pack-details]",
        )),
        (this.packToggle = this.bottomBar.querySelector("[data-pack-toggle]")),
        (this.selectedItems = this.bottomBar.querySelector(
          "[data-selected-items]",
        )),
        (this.packPreview = this.bottomBar.querySelector(
          "[data-pack-preview]",
        )),
        (this.itemCount = this.bottomBar.querySelector("[data-item-count]")),
        (this.total = this.bottomBar.querySelector("[data-total]")),
        (this.originalTotal = this.bottomBar.querySelector(
          "[data-original-total]",
        )),
        (this.savings = this.bottomBar.querySelector("[data-savings]")),
        (this.bundleDeal = this.bottomBar.querySelector("[data-bundle-deal]")),
        (this.offerInfo = this.bottomBar.querySelector("[data-offer-info]")),
        (this.packSteps = this.bottomBar.querySelector("[data-pack-steps]")),
        (this.checkouts = [...t.querySelectorAll("[data-checkout]")]),
        (this.storageKey = `vs-bundle:${this.id}:${window.location.pathname}`),
        (this.attopHandles = [
          ...new Set(
            new URLSearchParams(window.location.search)
              .getAll("attop")
              .flatMap((e) => e.split(","))
              .map((e) => {
                const s = e.trim().replace(/^["']|["']$/g, "");
                try {
                  const i = new URL(s, window.location.origin).pathname.match(
                    /\/products\/([^/]+)/i,
                  );
                  return i ? decodeURIComponent(i[1]) : s;
                } catch {
                  return s;
                }
              })
              .map((e) => e.toLowerCase())
              .filter(Boolean),
          ),
        ]),
        this.portalBottomBar(),
        this.portalModal(),
        this.appendProducts(
          JSON.parse(t.querySelector("[data-bundle-products]").textContent),
        ),
        this.attopHandles.length && this.pinProductsFromURL(),
        this.on(t, "click", (e) => this.handleClick(e), { capture: !0 }),
        this.on(this.bottomBar, "click", (e) => this.handleClick(e), {
          capture: !0,
        }),
        this.on(this.modal, "click", (e) => this.handleClick(e), {
          capture: !0,
        }),
        this.on(this.modal.querySelector(".vs-modal-overlay"), "click", () =>
          this.closeModal(),
        ),
        this.on(document, "keydown", (e) => this.handleKeydown(e)),
        this.checkouts.forEach((e) =>
          this.on(
            e,
            "click",
            (s) => {
              this.handoffCheckout ||
                (s.preventDefault(),
                s.stopImmediatePropagation(),
                this.canCheckout() && this.checkoutBundle(e));
            },
            { capture: !0 },
          ),
        ),
        (this.checkoutObserver = new MutationObserver(() =>
          this.updateCheckout(),
        )),
        this.checkouts.forEach((e) =>
          this.checkoutObserver.observe(e, { childList: !0, subtree: !0 }),
        ),
        "IntersectionObserver" in window &&
          ((this.observer = new IntersectionObserver(
            (e) => {
              e.some((s) => s.isIntersecting) &&
                !this.loadFailed &&
                this.loadMore();
            },
            { rootMargin: "300px" },
          )),
          this.observer.observe(this.loadButton)),
        this.updateUI(),
        this.restoreSelection());
    }
    on(t, e, s, i = {}) {
      (t.addEventListener(e, s, i),
        this.listeners.push({ target: t, type: e, listener: s, options: i }));
    }
    portalBottomBar() {
      if (
        !this.bottomBar ||
        !document.body ||
        this.bottomBar.parentElement === document.body
      )
        return;
      const t = window.getComputedStyle(this.section);
      (["--vs-native-checkout-bg", "--vs-native-checkout-text"].forEach((e) => {
        const s = t.getPropertyValue(e).trim();
        s && this.bottomBar.style.setProperty(e, s);
      }),
        document.body.appendChild(this.bottomBar),
        (this.bottomBar.dataset.vsBundleOwner = this.id));
    }
    portalModal() {
      if (
        !this.modal ||
        !document.body ||
        this.modal.parentElement === document.body
      )
        return;
      const t = window.getComputedStyle(this.section);
      (["--vs-image-bg"].forEach((e) => {
        const s = t.getPropertyValue(e).trim();
        s && this.modal.style.setProperty(e, s);
      }),
        document.body.appendChild(this.modal),
        (this.modal.dataset.vsBundleOwner = this.id));
    }
    money(t) {
      try {
        return new Intl.NumberFormat(void 0, {
          style: "currency",
          currency: this.config.currency,
        }).format(Number(t) || 0);
      } catch {
        return Number(t || 0).toFixed(2);
      }
    }
    offerText() {
      return this.discountType === "free"
        ? `Buy ${this.requiredProducts}, get ${this.freeProducts} free`
        : this.discountType === "percentage"
          ? `Buy ${this.requiredProducts} and get ${this.discountValue}% off`
          : `Buy ${this.requiredProducts} for ${this.money(this.discountValue)}`;
    }
    offerTotal(t, e = this.selected) {
      if (this.discountType === "percentage")
        return t * Math.max(0, 1 - Math.min(100, this.discountValue) / 100);
      if (this.discountType === "free") {
        const s = [...e]
          .sort((i, a) => i.price - a.price)
          .slice(0, this.freeProducts)
          .reduce((i, a) => i + a.price, 0);
        return Math.max(0, t - s);
      }
      return Math.min(t, this.discountValue);
    }
    label(t) {
      return this.config.productLabel || t.type || "";
    }
    chart(t) {
      return this.config.charts?.[String(t.id)] || this.config.chart || "";
    }
    variants(t) {
      return t.variants || [];
    }
    firstVariant(t) {
      return this.variants(t).find((e) => e.available) || this.variants(t)[0];
    }
    initialVariant(t) {
      const e = m(t.featured_image) || m(t.images?.[0]),
        s = e ? this.variants(t).filter((r) => m(r.featured_image) === e) : [],
        i = s.find((r) => r.available);
      if (i) return i;
      const a = this.optionDefinitions(t).findIndex((r) =>
        /colou?r/i.test(r.name),
      );
      return (
        (a >= 0 && s.length
          ? this.variants(t).find(
              (r) => r.available && r.options[a] === s[0].options[a],
            )
          : null) ||
        s[0] ||
        this.firstVariant(t)
      );
    }
    updateEmptyState() {
      this.section.querySelector("[data-empty]").hidden =
        this.products.size > 0;
    }
    productForHandle(t) {
      return [...this.products.values()].find(
        (e) => String(e.product.handle || "").toLowerCase() === t,
      );
    }
    pinProductCards(t) {
      const e = new Set(),
        s = [];
      for (const i of t) {
        if (!i || e.has(String(i.product.id))) continue;
        e.add(String(i.product.id));
        const a = [...this.grid.querySelectorAll(".vs-card")].find(
          (o) => o.dataset.productId === String(i.product.id),
        );
        a && s.push(a);
      }
      s.length && this.grid.prepend(...s);
    }
    async productFromHandle(t) {
      const e = this.productForHandle(t);
      if (e) return e;
      try {
        const s = await fetch(
          `${this.root}products/${encodeURIComponent(t)}.js`,
          this.events ? { signal: this.events.signal } : {},
        );
        if (!s.ok) return null;
        const i = await s.json();
        if (!i?.id) return null;
        const a = {
          product: i,
          url: `${this.root}products/${encodeURIComponent(i.handle || t)}`,
          rating: null,
          ratingCount: null,
        };
        return (
          this.products.set(String(i.id), a),
          this.renderCard(a),
          this.updateEmptyState(),
          a
        );
      } catch (s) {
        return (s.name !== "AbortError", null);
      }
    }
    async pinProductsFromURL() {
      const t = this.attopHandles.map((s) => this.productForHandle(s));
      this.pinProductCards(t);
      const e = await Promise.all(
        this.attopHandles.map((s) => this.productFromHandle(s)),
      );
      (this.pinProductCards(e), this.updateEmptyState());
    }
    swatchBackground(t) {
      const e = String(t || "")
        .trim()
        .toLowerCase()
        .replace(/[ _-]+/g, " ");
      if (/^#[0-9a-f]{3,8}$/i.test(e)) return e;
      const s = {
          black: "#111111",
          "bottle green": "#0b4f32",
          "navy blue": "#172554",
          white: "#ffffff",
          maroon: "#800020",
        },
        i = {
          black: "#161616",
          white: "#ffffff",
          ivory: "#fffff0",
          cream: "#fff4d6",
          beige: "#e8d5b5",
          nude: "#d7ab8a",
          grey: "#8c8c8c",
          gray: "#8c8c8c",
          silver: "#c0c0c0",
          charcoal: "#36454f",
          red: "#d62f2f",
          maroon: "#7d1f2a",
          pink: "#ef91ad",
          peach: "#f7b08b",
          orange: "#ed7d31",
          yellow: "#f4d34f",
          mustard: "#c99700",
          gold: "#d4af37",
          green: "#398a51",
          olive: "#7a8037",
          mint: "#a9d9bf",
          teal: "#14868c",
          turquoise: "#3fc2c5",
          blue: "#2d69bf",
          navy: "#1d2f5b",
          "navy blue": "#1d2f5b",
          sky: "#78b9e6",
          purple: "#754aa5",
          lavender: "#b49bd8",
          brown: "#78513d",
          tan: "#c49a6c",
          khaki: "#bdb76b",
          "off white": "#f7f4ec",
          multicolor:
            "linear-gradient(135deg,#e53935 0 25%,#f4d34f 25% 50%,#398a51 50% 75%,#2d69bf 75%)",
        };
      return (
        s[e] ||
        i[e] ||
        Object.entries(i).find(([a]) => e.includes(a))?.[1] ||
        "#d9d9d9"
      );
    }
    policyContent(t, e = "") {
      const s = this.section.querySelector(t)?.innerHTML.trim(),
        i =
          this.section.querySelector("[data-policy-image]")?.innerHTML.trim() ||
          "";
      return `${s || e}${i ? `<figure class="vs-policy-image">${i}</figure>` : ""}`;
    }
    optionDefinitions(t) {
      return (t.options || [])
        .map((e, s) => ({
          name: typeof e == "string" ? e : e.name,
          values: e.values || [
            ...new Set(this.variants(t).map((i) => i.options[s])),
          ],
        }))
        .filter((e) => e.name);
    }
    gallery(t, e = !1, s = {}) {
      const i = (t.images || [])
          .map(m)
          .filter(Boolean)
          .map((l) => ({ src: l, chart: !1 })),
        a = this.chart(t);
      a && this.config.chartInSlider && i.push({ src: a, chart: !0 });
      const o = !this.variants(t).some((l) => l.available),
        r = i.length
          ? i
              .map((l, u) => {
                const h = d(l.src),
                  c = d(
                    l.chart
                      ? "Size chart for " + t.title
                      : t.title + " \u2014 image " + (u + 1),
                  ),
                  f =
                    u === 0
                      ? `src="${h}" loading="eager" fetchpriority="${e ? "auto" : "high"}"`
                      : `data-src="${h}" loading="lazy"`;
                return `<div class="vs-slide ${l.chart ? "vs-chart-slide" : ""}"><img ${f} alt="${c}" decoding="async" width="600" height="900"></div>`;
              })
              .join("")
          : '<div class="vs-slide vs-no-image">No image available</div>',
        n =
          i.length > 1
            ? `<div class="vs-gallery-dots">${i.map((l, u) => `<button type="button" class="vs-dot" data-slide="${u}" aria-label="${l.chart ? "Show size chart" : "Show image " + (u + 1)}" aria-current="${u === 0}"></button>`).join("")}</div><button type="button" class="vs-gallery-arrow vs-gallery-prev" data-direction="-1" aria-label="Previous image">\u2039</button><button type="button" class="vs-gallery-arrow vs-gallery-next" data-direction="1" aria-label="Next image">\u203A</button>`
            : "",
        p =
          !e && Number(s.rating) > 0
            ? `<span class="vs-rating"><span class="vs-rating-star">\u2605</span> ${d(s.rating)}${Number(s.ratingCount) > 0 ? " (" + d(s.ratingCount) + ")" : ""}</span>`
            : "";
      return `<div class="vs-gallery" data-gallery><div class="vs-slides" tabindex="0" aria-label="${d(t.title)} images">${r}</div>${p}${!e && o ? '<div class="vs-sold-overlay"><span>Sold Out</span></div>' : ""}${n}</div>`;
    }
    setupGalleries(t) {
      t.querySelectorAll("[data-gallery]").forEach((e) => {
        const s = e.querySelector(".vs-slides");
        let i;
        (this.on(
          s,
          "scroll",
          () => {
            (cancelAnimationFrame(i),
              (i = requestAnimationFrame(() => {
                const a = Math.round(s.scrollLeft / (s.clientWidth || 1));
                (this.loadGallerySlide(s, a),
                  e
                    .querySelectorAll("[data-slide]")
                    .forEach((o) =>
                      o.setAttribute(
                        "aria-current",
                        String(Number(o.dataset.slide) === a),
                      ),
                    ),
                  e.classList.toggle(
                    "is-chart",
                    !!s.children[a]?.classList.contains("vs-chart-slide"),
                  ));
              })));
          },
          { passive: !0 },
        ),
          this.on(s, "keydown", (a) => {
            (a.key === "ArrowRight" || a.key === "ArrowLeft") &&
              (a.preventDefault(),
              this.moveGallery(e, null, a.key === "ArrowRight" ? 1 : -1));
          }));
      });
    }
    loadGallerySlide(t, e) {
      const s = t.children[e]?.querySelector("img[data-src]");
      s && ((s.src = s.dataset.src), s.removeAttribute("data-src"));
    }
    moveGallery(t, e, s) {
      const i = t.querySelector(".vs-slides"),
        a = i.children.length,
        o = Math.round(i.scrollLeft / (i.clientWidth || 1)),
        r = e ?? (o + s + a) % a;
      (this.loadGallerySlide(i, r),
        i.scrollTo({
          left: r * i.clientWidth,
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches
            ? "instant"
            : "smooth",
        }));
    }
    cardOptionIndexes(t) {
      const e = this.optionDefinitions(t),
        s = e.findIndex((o) => /colou?r/i.test(o.name)),
        i = e.findIndex((o) => /size/i.test(o.name)),
        a = [...new Set([s, i].filter((o) => o >= 0))];
      return (
        !a.length &&
          e[0] &&
          !(e[0].name === "Title" && e[0].values[0] === "Default Title") &&
          a.push(0),
        a
      );
    }
    cardSelections(t) {
      try {
        return JSON.parse(t.dataset.cardSelections || "{}");
      } catch {
        return {};
      }
    }
    cardOptionsReady(t, e) {
      return this.cardOptionIndexes(t).every(
        (s) => e[s] !== void 0 && e[s] !== "",
      );
    }
    cardPreviewVariant(t, e) {
      const s = this.cardOptionIndexes(t).filter(
        (i) => e[i] !== void 0 && e[i] !== "",
      );
      return (
        this.variants(t).find(
          (i) => i.available && s.every((a) => i.options[a] === e[a]),
        ) || this.firstVariant(t)
      );
    }
    cardOptions(t, e) {
      const s = this.optionDefinitions(t),
        i = s.findIndex((o) => /colou?r/i.test(o.name));
      return this.cardOptionIndexes(t)
        .map((o) => {
          const r = s[o];
          if (!r || (r.name === "Title" && r.values[0] === "Default Title"))
            return "";
          const n = o === i,
            p = r.values
              .map((l) => {
                const u = this.variants(t).some(
                  (h) => h.available && h.options[o] === l,
                );
                return n
                  ? `<button type="button" class="vs-color-swatch" style="--vs-swatch:${this.swatchBackground(l)}" data-card-option="${o}" data-value="${d(l)}" aria-label="Select ${d(r.name)}: ${d(l)}" title="${d(l)}" aria-pressed="${e?.options[o] === l}" ${u ? "" : "disabled"}><span class="vs-visually-hidden">${d(l)}</span></button>`
                  : `<button type="button" class="vs-size" data-card-option="${o}" data-value="${d(l)}" aria-pressed="${e?.options[o] === l}" ${u ? "" : "disabled"}>${d(l)}</button>`;
              })
              .join("");
          return `<div class="vs-card-option-group"><span class="vs-card-option-label">${d(r.name)}:</span><div class="vs-options">${p}</div></div>`;
        })
        .join("");
    }
    renderCard(t) {
      const e = t.product,
        s = this.variants(e).find((l) =>
          this.selected.some((u) => u.variantId === String(l.id)),
        ),
        i = s || this.initialVariant(e),
        o = document.createElement("article"),
        r = this.variants(e).some((l) => l.available);
      ((o.className = "vs-card" + (r ? "" : " is-sold-out")),
        (o.dataset.productId = e.id),
        (o.dataset.variantId = i?.id || ""),
        (o.dataset.cardSelections = JSON.stringify(
          Object.fromEntries((i?.options || []).map((l, u) => [u, l])),
        )));
      const n = this.label(e),
        p = this.section
          .querySelector("[data-return-content]")
          .innerHTML.trim();
      ((o.innerHTML = `${this.gallery(e, !1, t)}<div class="vs-card-info">
        ${n ? `<p class="vs-product-label">${d(n)}</p>` : ""}
        <h3 class="vs-product-title">${d(e.title)}</h3>
        <button type="button" class="vs-quick-view" data-open aria-label="Quick view ${d(e.title)}">${v}</button>
        <p class="vs-card-price" data-card-price></p>
        <p class="vs-offer-copy">${d(this.offerText())}</p>
        ${this.chart(e) ? `<div class="vs-size-heading"><span>OPTIONS:</span><button type="button" class="vs-size-link" data-open-tab="size">${y} SIZE</button></div>` : ""}
        <div class="vs-card-options">${this.cardOptions(e, i)}</div>
        <div class="vs-pills"><button type="button" class="vs-pill" data-open-tab="shipping">\u24D8 Shipping Policy</button>${p ? '<button type="button" class="vs-pill" data-open-tab="returns">\u24D8 Easy Returns</button>' : ""}</div>
        <button type="button" class="vs-add" data-card-add></button>
      </div>`),
        this.grid.append(o),
        this.setupGalleries(o),
        this.updateCard(o, null, !!s));
    }
    appendProducts(t) {
      const e = Array.isArray(t?.products) ? t.products : [];
      let s = 0;
      for (const i of e) {
        if (!i?.product?.id) continue;
        const a = String(i.product.id);
        this.products.has(a) ||
          (this.products.set(a, i), this.renderCard(i), (s += 1));
      }
      return (
        (this.nextURL = typeof t?.next == "string" && t.next ? t.next : null),
        (this.loadButton.hidden = !this.nextURL),
        this.updateEmptyState(),
        s
      );
    }
    async loadMore() {
      if (!(!this.nextURL || this.loading || this.destroyed)) {
        ((this.loading = !0),
          (this.loadFailed = !1),
          (this.loadButton.disabled = !0),
          (this.loadButton.textContent = "Loading products\u2026"));
        try {
          const t = new URL(this.nextURL, window.location.href);
          this.shopifySectionId &&
            t.searchParams.set("section_id", this.shopifySectionId);
          const e = await fetch(
            t,
            this.events ? { signal: this.events.signal } : {},
          );
          if (!e.ok) throw new Error("Unable to load products.");
          const i = new DOMParser()
            .parseFromString(await e.text(), "text/html")
            .querySelector("[data-bundle-products]");
          if (!i) throw new Error("Products were not returned.");
          const a = JSON.parse(i.textContent);
          if (!Array.isArray(a?.products))
            throw new Error("Products were not returned.");
          const o = t.href;
          if (this.loadedPageURLs.has(o)) {
            ((this.nextURL = null), (this.loadButton.hidden = !0));
            return;
          }
          this.loadedPageURLs.add(o);
          const r = this.nextURL;
          if (!this.appendProducts(a) || this.nextURL === r) {
            ((this.nextURL = null), (this.loadButton.hidden = !0));
            return;
          }
          this.loadButton.textContent = "Load more products";
        } catch (t) {
          t.name !== "AbortError" &&
            ((this.loadFailed = !0),
            (this.loadButton.textContent =
              "Could not load products \u2014 retry"));
        } finally {
          ((this.loading = !1), (this.loadButton.disabled = !1));
        }
      }
    }
    handleClick(t) {
      const e = t.target instanceof Element ? t.target.closest("button") : null;
      if (!e || e.disabled) return;
      const s = e.closest(".vs-card"),
        i = s ? this.products.get(s.dataset.productId) : null;
      if (e.hasAttribute("data-close")) return this.closeModal();
      if (e.hasAttribute("data-pack-toggle")) {
        ((this.packExpanded = !this.packExpanded), this.updatePackDisclosure());
        return;
      }
      if (e.hasAttribute("data-load-more")) return this.loadMore();
      if (e.hasAttribute("data-slide"))
        return this.moveGallery(
          e.closest("[data-gallery]"),
          Number(e.dataset.slide),
        );
      if (e.hasAttribute("data-direction"))
        return this.moveGallery(
          e.closest("[data-gallery]"),
          null,
          Number(e.dataset.direction),
        );
      if (e.hasAttribute("data-open")) return this.openModal(i, s, "details");
      if (e.hasAttribute("data-open-tab"))
        return this.openModal(i, s, e.dataset.openTab);
      if (e.hasAttribute("data-card-option")) {
        const a = Number(e.dataset.cardOption),
          o = this.cardSelections(s);
        ((o[a] = e.dataset.value),
          (s.dataset.cardSelections = JSON.stringify(o)));
        const r = this.cardPreviewVariant(i.product, o),
          n = this.cardOptionsReady(i.product, o) ? r : null;
        ((s.dataset.variantId = n?.id || ""), this.updateCard(s, r, !0));
        return;
      }
      if (e.hasAttribute("data-card-add")) {
        const a = this.cardOptionIndexes(i.product);
        return this.optionDefinitions(i.product).filter(
          (r) => !(r.name === "Title" && r.values[0] === "Default Title"),
        ).length > a.length
          ? this.openModal(i, s, "details")
          : this.toggleProduct(
              i,
              this.variants(i.product).find(
                (r) => String(r.id) === s.dataset.variantId,
              ),
            );
      }
      if (e.hasAttribute("data-modal-option"))
        return this.selectModalOption(
          Number(e.dataset.modalOption),
          e.dataset.value,
        );
      if (e.hasAttribute("data-tab")) return this.selectTab(e.dataset.tab);
      if (e.hasAttribute("data-modal-add"))
        return this.toggleProduct(this.currentEntry, this.currentVariant, !0);
      if (e.hasAttribute("data-remove"))
        return this.removeProduct(e.dataset.remove);
    }
    openModal(t, e, s) {
      if (!t) return;
      ((this.currentEntry = t),
        (this.currentVariant =
          this.variants(t.product).find(
            (n) => String(n.id) === e?.dataset.variantId,
          ) || this.firstVariant(t.product)),
        (this.modalOptions = [...(this.currentVariant?.options || [])]),
        (this.returnFocus = document.activeElement),
        (this.previousOverflow = document.body.style.overflow),
        (document.body.style.overflow = "hidden"),
        (this.modal.hidden = !1));
      const i = t.product,
        a = !!this.chart(i),
        o = (n, p) =>
          `<button type="button" class="vs-tab" id="vs-tab-${n}-${this.id}" data-tab="${n}" role="tab" aria-controls="vs-panel-${n}-${this.id}" aria-selected="false" tabindex="-1">${p}</button>`,
        r = (n, p) =>
          `<div class="vs-tab-panel" id="vs-panel-${n}-${this.id}" data-tab-panel="${n}" role="tabpanel" aria-labelledby="vs-tab-${n}-${this.id}" tabindex="0" hidden>${p}</div>`;
      ((this.modalContent.innerHTML = `${this.gallery(i, !0)}
        <div class="vs-modal-info"><p class="vs-modal-label">${d(this.label(i))}</p>
          <h2 class="vs-modal-title" id="vs-title-${this.id}">${d(i.title)}</h2>
          <div class="vs-modal-price" data-modal-price></div><p class="vs-offer-copy">${d(this.offerText())}</p>
          <div data-modal-options></div>
        </div>
        <div class="vs-tabs" role="tablist" aria-label="Product information">${o("details", "DETAILS")}${a ? o("size", "SIZE CHART") : ""}${o("shipping", "SHIPPING")}</div>
        ${r("details", i.description || "<p>No additional product details available.</p>")}
        ${a ? r("size", `<img src="${d(this.chart(i))}" alt="Size chart for ${d(i.title)}" width="1200" height="1200" loading="lazy">`) : ""}
        ${r("shipping", this.policyContent("[data-shipping-content]", "<p>Shipping options are shown at checkout.</p>"))}
        <div class="vs-tab-panel" data-policy-panel hidden></div>
        <div class="vs-modal-footer"><p class="vs-modal-error" data-modal-error role="status" hidden></p><button type="button" class="vs-add" data-modal-add></button>
          <a class="vs-full-details" href="${d(t.url || this.root + "products/" + i.handle)}">View Full Details</a>
        </div>`),
        this.setupGalleries(this.modalContent),
        this.renderModalOptions(),
        this.updateModalVariant(),
        this.selectTab(s),
        (this.panel.scrollTop = 0),
        this.panel.focus({ preventScroll: !0 }),
        s !== "details" && requestAnimationFrame(() => this.scrollToInfo()));
    }
    renderModalOptions() {
      const t = this.currentEntry.product,
        e = this.optionDefinitions(t),
        s = e.findIndex((a) => /colou?r/i.test(a.name)),
        i = e
          .map((a, o) => {
            if (a.name === "Title" && a.values[0] === "Default Title")
              return "";
            const r = o === s;
            return `<div class="vs-option-group"><span class="vs-option-label">${d(a.name)}:</span><div class="vs-options">${a.values
              .map((n) => {
                const p = this.variants(t).some(
                  (l) =>
                    l.available &&
                    l.options[o] === n &&
                    l.options.every(
                      (u, h) => h >= o || u === this.modalOptions[h],
                    ),
                );
                return r
                  ? `<button type="button" class="vs-color-swatch" style="--vs-swatch:${this.swatchBackground(n)}" data-modal-option="${o}" data-value="${d(n)}" aria-label="Select ${d(a.name)}: ${d(n)}" title="${d(n)}" aria-pressed="${this.modalOptions[o] === n}" ${p ? "" : "disabled"}><span class="vs-visually-hidden">${d(n)}</span></button>`
                  : `<button type="button" class="vs-size" data-modal-option="${o}" data-value="${d(n)}" aria-pressed="${this.modalOptions[o] === n}" ${p ? "" : "disabled"}>${d(n)}</button>`;
              })
              .join("")}</div></div>`;
          })
          .join("");
      this.modalContent.querySelector("[data-modal-options]").innerHTML = i;
    }
    selectModalOption(t, e) {
      const s = this.variants(this.currentEntry.product);
      this.modalOptions[t] = e;
      const i =
        s.find(
          (a) =>
            a.available &&
            a.options.every((o, r) => o === this.modalOptions[r]),
        ) ||
        s.find(
          (a) =>
            a.available &&
            a.options.every((o, r) => r > t || o === this.modalOptions[r]),
        );
      if (
        ((this.currentVariant = i || null),
        i && (this.modalOptions = [...i.options]),
        this.renderModalOptions(),
        this.updateModalVariant(),
        i?.featured_image)
      ) {
        const a = m(i.featured_image),
          r = (this.currentEntry.product.images || []).map(m).indexOf(a);
        r >= 0 &&
          this.moveGallery(
            this.modalContent.querySelector("[data-gallery]"),
            r,
          );
      }
    }
    priceMarkup(t) {
      if (!t) return "Unavailable";
      const e = t.compare_at_price > t.price;
      return `<strong>${this.money(t.price / 100)}</strong>${e ? `<s>${this.money(t.compare_at_price / 100)}</s><span class="vs-discount">-${Math.round((1 - t.price / t.compare_at_price) * 100)}%</span>` : ""}`;
    }
    updateModalVariant() {
      if (!this.currentEntry) return;
      const t = this.currentVariant,
        e = this.modalContent.querySelector("[data-modal-price]");
      ((e.innerHTML = this.priceMarkup(t)),
        this.setAddButton(
          this.modalContent.querySelector("[data-modal-add]"),
          t,
        ));
      const s = this.modalContent.querySelector(".vs-full-details"),
        i = new URL(
          this.currentEntry.url ||
            this.root + "products/" + this.currentEntry.product.handle,
          window.location.origin,
        );
      (t && i.searchParams.set("variant", t.id), (s.href = i.href));
    }
    selectTab(t) {
      const e = this.modalContent.querySelector("[data-policy-panel]");
      if (((e.hidden = !["offer", "returns"].includes(t)), !e.hidden)) {
        const s =
          t === "offer"
            ? this.section.querySelector("[data-offer-content]").innerHTML
            : this.policyContent("[data-return-content]");
        e.innerHTML = `<h3 class="vs-policy-title">${d(t === "offer" ? this.config.offerLabel || "Rare Offer" : "Return Policy")}</h3>${t === "offer" ? `<p>${d(this.offerText())}</p>` : ""}${s}`;
      }
      (this.modalContent.querySelectorAll("[data-tab]").forEach((s) => {
        const i = s.dataset.tab === t;
        (s.setAttribute("aria-selected", String(i)),
          (s.tabIndex =
            i || (!e.hidden && s.dataset.tab === "details") ? 0 : -1));
      }),
        this.modalContent.querySelectorAll("[data-tab-panel]").forEach((s) => {
          s.hidden = s.dataset.tabPanel !== t;
        }));
    }
    scrollToInfo() {
      if (this.modal.hidden) return;
      const t = this.modalContent.querySelector(".vs-tabs");
      this.panel.scrollTop = Math.max(0, t.offsetTop - 12);
    }
    closeModal() {
      this.modal.hidden ||
        ((this.modal.hidden = !0),
        (document.body.style.overflow = this.previousOverflow || ""),
        (this.currentEntry = null),
        (this.currentVariant = null),
        this.returnFocus?.isConnected &&
          this.returnFocus.focus({ preventScroll: !0 }));
    }
    handleKeydown(t) {
      if (!this.modal.hidden) {
        if (t.key === "Escape") {
          (t.preventDefault(), this.closeModal());
          return;
        }
        if (
          t.target.matches("[data-tab]") &&
          ["ArrowLeft", "ArrowRight", "Home", "End"].includes(t.key)
        ) {
          t.preventDefault();
          const e = [...this.modalContent.querySelectorAll("[data-tab]")];
          let s = e.indexOf(t.target);
          ((s =
            t.key === "Home"
              ? 0
              : t.key === "End"
                ? e.length - 1
                : (s + (t.key === "ArrowRight" ? 1 : -1) + e.length) %
                  e.length),
            this.selectTab(e[s].dataset.tab),
            e[s].focus());
        }
        if (t.key === "Tab") {
          const e = [
              ...this.panel.querySelectorAll(
                'button:not(:disabled), a[href], [tabindex="0"]',
              ),
            ].filter((a) => a.getClientRects().length),
            s = e[0],
            i = e[e.length - 1];
          t.shiftKey &&
          (document.activeElement === s ||
            document.activeElement === this.panel)
            ? (t.preventDefault(), i?.focus())
            : !t.shiftKey &&
              (document.activeElement === i ||
                document.activeElement === this.panel) &&
              (t.preventDefault(), s?.focus());
        }
      }
    }
    setAddButton(t, e, s = !0) {
      const i = this.selected.some((n) => n.variantId === String(e?.id)),
        a = !e?.available,
        o =
          !this.allowAdditionalProducts &&
          this.selected.length >= this.maxProducts &&
          !i;
      ((t.disabled = this.busy || !s || a || o),
        t.classList.toggle("is-added", i));
      const r = s
        ? a
          ? "SOLD OUT"
          : i
            ? "REMOVE FROM PACK"
            : o
              ? "PACK FULL"
              : "ADD TO PACK"
        : "SELECT OPTIONS";
      t.innerHTML = `${i ? '<span aria-hidden="true">\u2713</span>' : ""}${s && !a && !i && !o ? '<span class="vs-add-plus" aria-hidden="true">+</span>' : ""}<span>${r}</span>`;
    }
    updateCard(t, e = null, s = !1) {
      const i = this.products.get(t.dataset.productId)?.product;
      if (!i) return;
      const a = this.variants(i).find(
          (h) => String(h.id) === t.dataset.variantId,
        ),
        o = this.cardSelections(t),
        r = this.cardOptionsReady(i, o),
        n = a || e || this.firstVariant(i);
      (t
        .querySelectorAll("[data-card-option]")
        .forEach((h) =>
          h.setAttribute(
            "aria-pressed",
            String(o[Number(h.dataset.cardOption)] === h.dataset.value),
          ),
        ),
        (t.querySelector("[data-card-price]").innerHTML = this.priceMarkup(n)),
        this.setAddButton(t.querySelector("[data-card-add]"), a, r && !!a));
      const p = a || e;
      if (s && p?.featured_image) {
        const h = m(p.featured_image),
          c = (i.images || []).map(m).indexOf(h);
        c >= 0 && this.moveGallery(t.querySelector("[data-gallery]"), c);
      }
      const l = this.selected.some((h) => h.productId === String(i.id));
      t.classList.toggle("is-added", l);
      let u = t.querySelector(".vs-added-badge");
      l && !u
        ? ((u = document.createElement("span")),
          (u.className = "vs-added-badge"),
          (u.textContent = "\u2713 Added"),
          t.querySelector("[data-gallery]").append(u))
        : l || u?.remove();
    }
    async requestCart(t, e) {
      const s = await fetch(
          this.root + t,
          e
            ? {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(e),
              }
            : {},
        ),
        i = await s.json();
      if (!s.ok || i.status >= 400)
        throw new Error(
          i.description ||
            i.message ||
            "Unable to update your pack. Please try again.",
        );
      return i;
    }
    toggleProduct(t, e, s = !1) {
      if (this.busy || !t || !e?.available) return;
      if (this.selected.find((r) => r.variantId === String(e.id))) {
        (this.removeProduct(String(e.id)), s && this.closeModal());
        return;
      }
      if (
        !this.allowAdditionalProducts &&
        this.selected.length >= this.maxProducts
      )
        return;
      const a = {
        productId: String(t.product.id),
        variantId: String(e.id),
        price: e.price / 100,
        comparePrice: Math.max(e.price, e.compare_at_price || 0) / 100,
        label: this.label(t.product),
        variantTitle: (e.options || [])
          .filter((r) => r !== "Default Title")
          .join(" / "),
        title: t.product.title,
        image: m(e.featured_image) || m(t.product.images?.[0]),
      };
      this.selected.push(a);
      const o = [...this.grid.querySelectorAll(".vs-card")].find(
        (r) => r.dataset.productId === String(t.product.id),
      );
      (o &&
        ((o.dataset.variantId = String(e.id)),
        (o.dataset.cardSelections = JSON.stringify(
          Object.fromEntries((e.options || []).map((r, n) => [n, r])),
        )),
        this.updateCard(o, null, !0)),
        this.saveSelection(),
        this.showMessage(`${t.product.title} added to your pack.`),
        this.updateUI(),
        s && this.closeModal());
    }
    removeProduct(t) {
      if (this.busy) return;
      const e = this.selected.find((s) => s.variantId === t);
      e &&
        ((this.selected = this.selected.filter((s) => s.variantId !== t)),
        this.saveSelection(),
        this.showMessage(`${e.title} removed from your pack.`),
        this.updateUI());
    }
    showMessage(t, e = !1) {
      this.section.querySelector("[data-status]").textContent = t;
      const s = this.modalContent.querySelector("[data-modal-error]");
      s && ((s.hidden = !e), (s.textContent = e ? t : ""));
    }
    saveSelection() {
      try {
        sessionStorage.setItem(this.storageKey, JSON.stringify(this.selected));
      } catch {
        // Storage can be unavailable in private browsing mode.
      }
    }
    async restoreSelection() {
      try {
        const t = JSON.parse(sessionStorage.getItem(this.storageKey) || "[]");
        if (Array.isArray(t) && t.length) {
          const e = t.filter((s) => s.variantId && Number.isFinite(s.price));
          ((this.selected = this.allowAdditionalProducts
            ? e
            : e.slice(0, this.maxProducts)),
            this.grid.querySelectorAll(".vs-card").forEach((s) => {
              const i = this.selected.find(
                (a) => a.productId === s.dataset.productId,
              );
              if (i) {
                s.dataset.variantId = i.variantId;
                const a = this.products.get(s.dataset.productId)?.product,
                  o = this.variants(a || {}).find(
                    (r) => String(r.id) === i.variantId,
                  );
                (o &&
                  (s.dataset.cardSelections = JSON.stringify(
                    Object.fromEntries((o.options || []).map((r, n) => [n, r])),
                  )),
                  this.updateCard(s, null, !0));
              }
            }),
            this.updateUI());
        }
      } catch {
        // Invalid or unavailable stored state is safely ignored.
      }
    }
    async checkoutBundle(t) {
      if (this.canCheckout()) {
        ((this.busy = !0),
          this.updateUI(),
          this.showMessage("Adding your pack to cart\u2026"));
        try {
          await this.requestCart("cart/add.js", {
            items: this.selected.map((e) => ({ id: e.variantId, quantity: 1 })),
          });
          try {
            sessionStorage.removeItem(this.storageKey);
          } catch {
            // A storage failure must not block checkout.
          }
          if (
            (document.dispatchEvent(new CustomEvent("cart:updated")),
            t.hasAttribute("data-native-checkout"))
          )
            return window.location.assign(this.root + "checkout");
          if (t.closest(".gokwik-checkout")) {
            if (typeof window.onCheckoutClick == "function")
              return window.onCheckoutClick(t.querySelector("button") || t);
            throw new Error(
              "GoKwik checkout is not ready. Enable the GoKwik app embed in this published theme and reload the page.",
            );
          }
          return t.closest(".vs-custom-checkout")
            ? this.runCustomCheckout(t)
            : this.handoffToProvider(t);
        } catch (e) {
          ((this.busy = !1),
            this.showMessage(e.message, !0),
            this.destroyed || this.updateUI());
        }
      }
    }
    runCustomCheckout(t) {
      return this.handoffToProvider(t, !0);
    }
    handoffToProvider(t, e = !1) {
      const s = t.matches('button, a, [role="button"]')
        ? t
        : t.querySelector('button, a, [role="button"]');
      if (!s || (e && s.classList.contains("vs-custom-checkout-trigger")))
        throw new Error(
          e
            ? "Custom checkout is not ready. Add the Shoprocket button HTML or custom checkout code, then reload the page."
            : "Shiprocket checkout is not ready. Enable its app embed in this published theme and reload the page.",
        );
      const i = "disabled" in s ? s.disabled : !1,
        a = s.getAttribute("aria-disabled");
      ("disabled" in s && (s.disabled = !1),
        s.setAttribute("aria-disabled", "false"),
        (this.handoffCheckout = !0));
      try {
        s.click();
      } finally {
        ((this.handoffCheckout = !1),
          "disabled" in s && (s.disabled = i),
          a === null
            ? s.removeAttribute("aria-disabled")
            : s.setAttribute("aria-disabled", a));
      }
    }
    canCheckout() {
      return (
        !this.busy &&
        (this.allowAdditionalProducts
          ? this.selected.length >= this.offerProducts
          : this.selected.length === this.offerProducts)
      );
    }
    updateCheckout() {
      const t = this.canCheckout();
      this.checkouts.forEach((e) => {
        (e.setAttribute("aria-disabled", String(!t)),
          (e.matches('button, a, [role="button"]')
            ? [e]
            : [...e.querySelectorAll('button, a, [role="button"]')]
          ).forEach((i) => {
            ("disabled" in i && (i.disabled = !t),
              i.id === "gokwik-buy-now" && i.classList.toggle("disabled", !t),
              i.setAttribute("aria-disabled", String(!t)));
          }));
      });
    }
    updatePackDisclosure() {
      (this.selected.length || (this.packExpanded = !1),
        (this.packDetails.hidden = !this.packExpanded),
        this.packToggle.setAttribute(
          "aria-expanded",
          String(this.packExpanded),
        ));
    }
    updateUI() {
      (this.grid
        .querySelectorAll(".vs-card")
        .forEach((c) => this.updateCard(c)),
        this.currentEntry && this.updateModalVariant());
      const t = this.selected.length;
      ((this.bottomBar.hidden = !t),
        (this.selectedItems.innerHTML = this.selected
          .map(
            (c) => `<div class="vs-selected-item">
        <div class="vs-selected-photo">${c.image ? `<img src="${d(c.image)}" alt="${d(c.title)}" width="45" height="46">` : ""}<span class="vs-item-quantity">1</span></div>
        <div class="vs-selected-copy"><span class="vs-selected-label">${d(c.label || "")}</span><strong class="vs-selected-title">${d(c.title)}</strong><span class="vs-selected-variant">${d(c.variantTitle || "")}</span><span class="vs-selected-price">${this.money(c.price)}</span></div>
        <button type="button" data-remove="${d(c.variantId)}" aria-label="Remove ${d(c.title)} from pack" ${this.busy ? "disabled" : ""}>\xD7</button>
      </div>`,
          )
          .join("")),
        (this.packPreview.innerHTML = this.selected
          .slice(0, 3)
          .filter((c) => c.image)
          .map((c) => `<img src="${d(c.image)}" alt="" width="30" height="32">`)
          .join("")),
        (this.itemCount.textContent = `${t} ${t === 1 ? "item" : "items"}`));
      const e = this.selected.reduce((c, f) => c + f.price, 0),
        s = this.selected.reduce(
          (c, f) => c + Math.max(f.price, f.comparePrice || 0),
          0,
        ),
        i = this.allowAdditionalProducts
          ? t >= this.offerProducts
          : t === this.offerProducts,
        a = this.allowAdditionalProducts
          ? this.selected.slice(0, this.offerProducts)
          : this.selected,
        o = a.reduce((c, f) => c + f.price, 0),
        r = e - o,
        n = i ? this.offerTotal(o, a) + r : e;
      this.total.textContent = this.money(n);
      const p = this.originalTotal;
      ((p.hidden = s <= n), (p.textContent = this.money(s)));
      const l = this.savings;
      ((l.hidden = s <= n),
        (l.textContent = `SAVE ${this.money(Math.max(0, s - n))}`),
        (this.bundleDeal.textContent = this.offerText()));
      const u = Math.max(0, this.offerProducts - t);
      this.offerInfo.innerHTML = u
        ? `Just <strong>${u} more</strong> for best deal!`
        : "<strong>Your pack is complete!</strong>";
      const h =
        '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12 4 4L19 6" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      ((this.packSteps.innerHTML = Array.from(
        { length: this.offerProducts },
        (c, f) =>
          `<li class="vs-pack-step ${f < t ? "is-complete" : f === t ? "is-next" : ""}" aria-label="Product ${f + 1}: ${f < t ? "added" : "remaining"}"><span class="vs-step-circle">${f < t ? h : f + 1}</span></li>`,
      ).join("")),
        this.updatePackDisclosure(),
        this.updateCheckout());
    }
    destroy() {
      (this.closeModal(),
        (this.destroyed = !0),
        this.listeners.forEach(
          ({ target: t, type: e, listener: s, options: i }) =>
            t.removeEventListener(e, s, i),
        ),
        this.events?.abort(),
        this.observer?.disconnect(),
        this.checkoutObserver?.disconnect(),
        this.bottomBar?.remove(),
        this.modal?.remove(),
        delete this.section.vsBundle);
    }
    static mount(t) {
      t.querySelectorAll(".vs-bundle").forEach((e) => {
        e.vsBundle || (e.vsBundle = new g(e));
      });
    }
  }
  ((window.VSBundleSection = g),
    g.mount(document),
    document.addEventListener("DOMContentLoaded", () => g.mount(document), {
      once: !0,
    }),
    document.addEventListener("shopify:section:load", (b) => g.mount(b.target)),
    document.addEventListener("shopify:section:unload", (b) => {
      const t = b.target;
      (t.matches?.(".vs-bundle") && t.vsBundle?.destroy(),
        t
          .querySelectorAll?.(".vs-bundle")
          .forEach((e) => e.vsBundle?.destroy()));
    }));
})();

console.log("now working seprated file and ready to use");

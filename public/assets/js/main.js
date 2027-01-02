
(() => {
  "use strict";

  // =========================================
  // ACCOUNT SESSION AND HEADER
  // =========================================

  async function updateAccountHeader() {
    try {
      const response = await fetch("/api/auth/session", { credentials: "include", cache: "no-store" });
      const result = await response.json();
      const customer = result.success && result.customer;
      if (!customer) return;
      const name = customer.full_name || customer.fullName || "My account";
      document.querySelectorAll(".account-button").forEach(button => {
        button.href = "profile.html";
        button.setAttribute("aria-label", "My account: " + name);
        button.setAttribute("title", name);
        button.classList.add("signed-in");
        let label = button.querySelector("span");
        if (!label) {
          [...button.childNodes].forEach(node => { if (node.nodeType === Node.TEXT_NODE) node.remove(); });
          label = button.appendChild(document.createElement("span"));
        }
        label.textContent = name;
      });
    } catch (error) {
      console.warn("Unable to check customer session.", error.message);
    }
  }

  updateAccountHeader();
  // Refresh after using the back button, or after signing in on this page.
  window.addEventListener("pageshow", updateAccountHeader);
  window.addEventListener("sellex:signed-in", updateAccountHeader);

  // =========================================
  // MOBILE MENU
  // =========================================

  const toggle = document.querySelector(".menu-toggle");
  const panel = document.querySelector(".menu-panel");
  const backdrop = document.querySelector(".menu-backdrop");
  const closeButton = document.querySelector(".menu-close");
  const submenuToggle = document.querySelector(".submenu-toggle");
  const submenu = document.querySelector(".menu-submenu");

  function setMenu(open) {
    if (!toggle || !panel || !backdrop) return;

    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");

    panel.classList.toggle("open", open);
    panel.setAttribute("aria-hidden", String(!open));

    backdrop.classList.toggle("show", open);
    document.body.classList.toggle("menu-open", open);

    if (!open && submenuToggle && submenu) {
      submenuToggle.setAttribute("aria-expanded", "false");
      submenuToggle.setAttribute(
        "aria-label",
        "Show Sell Phone submenu"
      );

      submenu.classList.remove("expanded");
    }
  }

  toggle?.addEventListener("click", () => {
    setMenu(toggle.getAttribute("aria-expanded") !== "true");
  });

  closeButton?.addEventListener("click", () => setMenu(false));
  backdrop?.addEventListener("click", () => setMenu(false));

  panel?.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", () => setMenu(false));
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") setMenu(false);
  });

  submenuToggle?.addEventListener("click", () => {
    const expanded =
      submenuToggle.getAttribute("aria-expanded") === "true";

    submenuToggle.setAttribute("aria-expanded", String(!expanded));

    submenuToggle.setAttribute(
      "aria-label",
      expanded
        ? "Show Sell Phone submenu"
        : "Hide Sell Phone submenu"
    );

    submenu?.classList.toggle("expanded", !expanded);
  });

  // =========================================
  // HERO TEXT ROTATION
  // =========================================

  const phrase = document.querySelector(".rotating-phrase");

  const phrases = [
    "Turn your unused phone into value.",
    "Get a better return from the phone you no longer use.",
    "Your old smartphone could be worth more than you think."
  ];

  if (phrase) {
    let current = Math.max(0, phrases.indexOf(phrase.textContent.trim()));
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Keep the three approved headlines rotating every five seconds.
    // Reduced-motion preferences disable the fade, not the text rotation.
    phrase.textContent = phrases[current];

    window.setInterval(() => {
      if (!reduceMotion) phrase.classList.add("phrase-out");

      window.setTimeout(() => {
        current = (current + 1) % phrases.length;
        phrase.textContent = phrases[current];
        phrase.classList.remove("phrase-out");
      }, reduceMotion ? 0 : 320);
    }, 5000);
  }

  // =========================================
  // BRAND SEARCH
  // =========================================

  const searchForm = document.getElementById("header-search-form");
  const searchInput = document.getElementById("site-search");
  const searchToggle = searchForm?.querySelector(".header-search-toggle");

  function setHeaderSearchOpen(open) {
    if (!searchForm || !searchInput || !searchToggle) return;
    searchForm.classList.toggle("is-open", open);
    searchToggle.setAttribute("aria-expanded", String(open));
    searchToggle.setAttribute("aria-label", open ? "Close search" : "Open search");
    searchInput.setAttribute("aria-hidden", String(!open));
    searchInput.tabIndex = open ? 0 : -1;
    if (open) searchInput.focus();
  }

  searchToggle?.addEventListener("click", () => {
    const isOpen = searchToggle.getAttribute("aria-expanded") === "true";
    if (!isOpen) {
      setHeaderSearchOpen(true);
      return;
    }
    if ((searchInput?.value || "").trim()) {
      searchForm.requestSubmit();
    } else {
      setHeaderSearchOpen(false);
    }
  });

  const brandSearchForm = document.getElementById("brand-search-form");
  const brandSearchInput = document.getElementById("brand-search-input");
  const brandSearchClear = document.getElementById("brand-search-clear");

  const brandCards = [
    ...document.querySelectorAll(".sellex-all-brand-card")
  ];

  const brandStatus = document.getElementById("brand-search-status");
  const noBrandResults = document.getElementById("brand-no-results");

  function filterBrands(rawTerm) {
    const term = (rawTerm || "").trim().toLowerCase();
    let shown = 0;

    brandCards.forEach(card => {
      const haystack = `
        ${card.dataset.brand || ""}
        ${card.dataset.search || ""}
        ${card.querySelector("img")?.alt || ""}
      `.toLowerCase();

      const matches = !term || haystack.includes(term);

      card.hidden = !matches;

      if (matches) shown++;
    });

    if (brandStatus) {
      brandStatus.textContent = term
        ? `Showing ${shown} matching ${shown === 1 ? "brand" : "brands"}`
        : `Showing all ${brandCards.length} brands`;
    }

    if (noBrandResults) {
      noBrandResults.hidden = shown !== 0;
    }
  }

  searchForm?.addEventListener("submit", event => {
    event.preventDefault();

    const term = (searchInput?.value || "").trim();

    window.location.href =
      `brands.html${term ? `?q=${encodeURIComponent(term)}` : ""}`;
  });

  brandSearchForm?.addEventListener("submit", event => {
    event.preventDefault();
    filterBrands(brandSearchInput?.value || "");
  });

  brandSearchInput?.addEventListener("input", () => {
    filterBrands(brandSearchInput.value);
  });

  brandSearchClear?.addEventListener("click", () => {
    if (!brandSearchInput) return;

    brandSearchInput.value = "";
    filterBrands("");
    brandSearchInput.focus();
  });

  if (brandCards.length) {
    const initialTerm =
      new URLSearchParams(window.location.search).get("q") || "";

    if (brandSearchInput) {
      brandSearchInput.value = initialTerm;
    }

    filterBrands(initialTerm);
  }

  // =========================================
  // FAQ ACCORDION
  // =========================================

  document.querySelectorAll(".faq-question").forEach(question => {
    question.addEventListener("click", () => {
      const item = question.closest(".faq-item");

      const isOpen =
        question.getAttribute("aria-expanded") === "true";

      question.setAttribute("aria-expanded", String(!isOpen));

      item?.classList.toggle("open", !isOpen);
    });
  });

  // =========================================
  // SCROLL REVEAL ANIMATIONS
  // =========================================

  const revealTargets = document.querySelectorAll(
    ".hero-copy, .hero-visual, .section-heading, .process-card, .exclusive-copy, .device-strip, .brand-marquee, .sellex-brand-showcase, .sellex-brand-card, .why-visual, .why-copy, .why-market-heading, .why-market-card, .about-inner, .faq-intro, .faq-item, .contact-inner, .footer-brand, .footer-column"
  );

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;

        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    }, {
      threshold: 0.12,
      rootMargin: "0px 0px -70px 0px"
    });

    revealTargets.forEach((element, index) => {
      let direction = "left";

      if (
        element.matches(
          ".device-strip, .why-copy, .faq-item, .footer-column, .brand-marquee, .contact-inner"
        )
      ) {
        direction = "right";
      }

      if (element.matches(".process-card, .why-market-card")) {
        direction = index % 2 === 0 ? "left" : "right";
      }

      element.classList.add("reveal");
      element.dataset.reveal = direction;

      element.style.setProperty(
        "--reveal-delay",
        `${Math.min(index % 3, 2) * 120}ms`
      );

      observer.observe(element);
    });

  } else {
    revealTargets.forEach(element => {
      element.classList.add("is-visible");
    });
  }

  // =========================================
  // FOOTER YEAR
  // =========================================

  const year = document.getElementById("year");

  if (year) {
    year.textContent = new Date().getFullYear();
  }


  // Anonymous SellEx traffic events. No name, phone, email or precise location is collected.
  try {
    let anonymousSession = sessionStorage.getItem("sellex_visitor_session");
    if (!anonymousSession) {
      anonymousSession = (window.crypto && crypto.randomUUID)
        ? crypto.randomUUID()
        : "sx-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
      sessionStorage.setItem("sellex_visitor_session", anonymousSession);
    }
    const path = location.pathname;
    const eventName = path.endsWith("/brands.html") ? "brand_view"
      : path.endsWith("/model.html") ? "model_view"
      : path.endsWith("/evaluation.html") ? "valuation_start"
      : "page_view";
    const brand = new URLSearchParams(location.search).get("brand") || "";
    const deviceType = /Mobi|Android/i.test(navigator.userAgent) ? "mobile" : "desktop";
    fetch("/api/admin/visitor-event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: eventName, page: path, brand, device: deviceType, session: anonymousSession }),
      keepalive: true
    }).catch(() => {});
  } catch (error) {
    // Analytics must never interrupt the customer experience.
  }

})();

// Scroll animation on laptop and desktop screens.
(() => {
  if (!("IntersectionObserver" in window) || !matchMedia("(min-width: 769px)").matches) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    observer.unobserve(entry.target);
    // With reduced motion switched on, fade only, without movement.
    entry.target.animate([{ opacity: 0, transform: still ? "none" : "translateY(60px)" }, { opacity: 1, transform: "none" }], { duration: 800, easing: "ease-out" });
  }), { threshold: 0.15 });
  document.querySelectorAll(".hero-copy, .hero-visual, .section-heading, .process-card, .sellex-brand-card, .why-visual, .why-copy, .why-market-card, .about-inner, .faq-item, .contact-inner").forEach(el => observer.observe(el));
})();


// SELLEX FEATURE TIMELINE: scroll-driven active steps and reversible progress.
(() => {
  const timeline = document.getElementById("sellex-feature-timeline");
  if (!timeline) return;
  const steps = [...timeline.querySelectorAll("[data-timeline-step]")];
  const progress = timeline.querySelector(".feature-timeline-progress");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let activeIndex = 0;
  const setActive = (index) => {
    activeIndex = Math.max(0, Math.min(steps.length - 1, index));
    steps.forEach((step, i) => step.classList.toggle("is-active", i <= activeIndex));
    timeline.style.setProperty("--timeline-progress", String(activeIndex / (steps.length - 1)));
  };
  if (!("IntersectionObserver" in window)) {
    steps.forEach(step => step.classList.add("is-inview"));
    setActive(steps.length - 1);
    return;
  }
  const revealObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => entry.target.classList.toggle("is-inview", entry.isIntersecting));
  }, { threshold: 0.18, rootMargin: "0px 0px -8% 0px" });
  steps.forEach(step => revealObserver.observe(step));
  const activeObserver = new IntersectionObserver(() => {
    const targetY = window.innerHeight * (window.matchMedia("(max-width: 767px)").matches ? 0.48 : 0.55);
    let nearest = 0;
    let distance = Infinity;
    steps.forEach((step, i) => {
      const rect = step.getBoundingClientRect();
      const center = window.matchMedia("(max-width: 767px)").matches ? rect.top + Math.min(rect.height, 68) / 2 : rect.top + rect.height / 2;
      const d = Math.abs(center - targetY);
      if (d < distance) { distance = d; nearest = i; }
    });
    setActive(nearest);
  }, { threshold: [0, .1, .25, .5, .75, 1], rootMargin: "-25% 0px -25% 0px" });
  steps.forEach(step => activeObserver.observe(step));
  if (reduced) steps.forEach(step => step.classList.add("is-inview"));
})();

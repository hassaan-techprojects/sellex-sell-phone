(() => {
  const toggle = document.querySelector('.menu-toggle');
  const panel = document.querySelector('.menu-panel');
  const backdrop = document.querySelector('.menu-backdrop');
  const closeButton = document.querySelector('.menu-close');
  const submenuToggle = document.querySelector('.submenu-toggle');
  const submenu = document.querySelector('.menu-submenu');

  function setMenu(open) {
    if (!toggle || !panel || !backdrop) return;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    panel.classList.toggle('open', open);
    panel.setAttribute('aria-hidden', String(!open));
    backdrop.classList.toggle('show', open);
    document.body.classList.toggle('menu-open', open);
    if (!open && submenuToggle && submenu) {
      submenuToggle.setAttribute('aria-expanded', 'false');
      submenuToggle.setAttribute('aria-label', 'Show Sell Phone submenu');
      submenu.classList.remove('expanded');
    }
  }

  toggle?.addEventListener('click', () => setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
  closeButton?.addEventListener('click', () => setMenu(false));
  backdrop?.addEventListener('click', () => setMenu(false));
  panel?.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', event => { if (event.key === 'Escape') setMenu(false); });

  submenuToggle?.addEventListener('click', () => {
    const expanded = submenuToggle.getAttribute('aria-expanded') === 'true';
    submenuToggle.setAttribute('aria-expanded', String(!expanded));
    submenuToggle.setAttribute('aria-label', expanded ? 'Show Sell Phone submenu' : 'Hide Sell Phone submenu');
    submenu?.classList.toggle('expanded', !expanded);
  });

  // Hero copy rotates every five seconds; the product image remains untouched.
  const phrase = document.querySelector('.rotating-phrase');
  const phrases = [
    'Turn your unused phone into value.',
    'Get a better return from the phone you no longer use.',
    'Your old smartphone could be worth more than you think.'
  ];
  if (phrase && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let current = 0;
    window.setInterval(() => {
      phrase.classList.add('phrase-out');
      window.setTimeout(() => {
        current = (current + 1) % phrases.length;
        phrase.textContent = phrases[current];
        phrase.classList.remove('phrase-out');
      }, 420);
    }, 5000);
  }

  // Brand search: homepage submits to the directory; directory filters its brand cards.
  const searchForm = document.getElementById('header-search-form');
  const searchInput = document.getElementById('site-search');
  const brandSearchForm = document.getElementById('brand-search-form');
  const brandSearchInput = document.getElementById('brand-search-input');
  const brandSearchClear = document.getElementById('brand-search-clear');
  const brandCards = [...document.querySelectorAll('.sellex-all-brand-card')];
  const brandStatus = document.getElementById('brand-search-status');
  const noBrandResults = document.getElementById('brand-no-results');

  function filterBrands(rawTerm) {
    const term = (rawTerm || '').trim().toLowerCase();
    let shown = 0;
    brandCards.forEach(card => {
      const haystack = `${card.dataset.brand || ''} ${card.dataset.search || ''} ${card.querySelector('img')?.alt || ''}`.toLowerCase();
      const matches = !term || haystack.includes(term);
      card.hidden = !matches;
      if (matches) shown++;
    });
    if (brandStatus) brandStatus.textContent = term ? `Showing ${shown} matching ${shown === 1 ? 'brand' : 'brands'}` : `Showing all ${brandCards.length} brands`;
    if (noBrandResults) noBrandResults.hidden = shown !== 0;
  }

  searchForm?.addEventListener('submit', event => {
    event.preventDefault();
    const term = (searchInput?.value || '').trim();
    window.location.href = `brands.html${term ? `?q=${encodeURIComponent(term)}` : ''}`;
  });

  brandSearchForm?.addEventListener('submit', event => {
    event.preventDefault();
    filterBrands(brandSearchInput?.value || '');
  });
  brandSearchInput?.addEventListener('input', () => filterBrands(brandSearchInput.value));
  brandSearchClear?.addEventListener('click', () => {
    if (!brandSearchInput) return;
    brandSearchInput.value = '';
    filterBrands('');
    brandSearchInput.focus();
  });
  if (brandCards.length) {
    const initialTerm = new URLSearchParams(window.location.search).get('q') || '';
    if (brandSearchInput) brandSearchInput.value = initialTerm;
    filterBrands(initialTerm);
  }

  document.querySelectorAll('.faq-question').forEach(question => {
    question.addEventListener('click', () => {
      const item = question.closest('.faq-item');
      const isOpen = question.getAttribute('aria-expanded') === 'true';
      question.setAttribute('aria-expanded', String(!isOpen));
      item?.classList.toggle('open', !isOpen);
    });
  });

  // Scroll-triggered entrance: keep each section hidden until it reaches the viewport,
  // then glide it in from the left or right and leave it in place.
  const revealTargets = document.querySelectorAll(
    '.section-heading, .process-card, .exclusive-copy, .device-strip, .brand-marquee, .why-visual, .why-copy, .why-market-heading, .why-market-card, .about-inner, .faq-intro, .faq-item, .contact-inner, .footer-brand, .footer-column'
  );

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, {
      threshold: 0.12,
      rootMargin: '0px 0px -70px 0px'
    });

    revealTargets.forEach((element, index) => {
      let direction = 'left';
      if (element.matches('.device-strip, .why-copy, .faq-item, .footer-column, .brand-marquee, .contact-inner')) {
        direction = 'right';
      }
      if (element.matches('.process-card, .why-market-card')) {
        direction = index % 2 === 0 ? 'left' : 'right';
      }
      element.classList.add('reveal');
      element.dataset.reveal = direction;
      element.style.setProperty('--reveal-delay', `${Math.min(index % 3, 2) * 120}ms`);
      observer.observe(element);
    });
  } else {
    revealTargets.forEach(element => element.classList.add('is-visible'));
  }

  const year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();
})();

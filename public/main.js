(() => {
  const menuButton = document.querySelector('.menu-toggle');
  const nav = document.querySelector('.nav-wrap');
  menuButton?.addEventListener('click', () => {
    const expanded = menuButton.getAttribute('aria-expanded') === 'true';
    menuButton.setAttribute('aria-expanded', String(!expanded));
    nav.classList.toggle('open', !expanded);
  });
  nav?.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
    nav.classList.remove('open');
    menuButton?.setAttribute('aria-expanded', 'false');
  }));

  const headlines = [
    'Old phone. New possibilities.',
    'Turn unused tech into new value.',
    'Your next upgrade starts here.'
  ];
  const headline = document.querySelector('.rotating-headline');
  let headlineIndex = 0;
  if (headline && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    window.setInterval(() => {
      headlineIndex = (headlineIndex + 1) % headlines.length;
      headline.textContent = headlines[headlineIndex];
      headline.classList.remove('rotating-headline');
      void headline.offsetWidth;
      headline.classList.add('rotating-headline');
    }, 5000);
  }

  const revealItems = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -35px 0px' });
    revealItems.forEach(item => observer.observe(item));
  } else revealItems.forEach(item => item.classList.add('is-visible'));

  const year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();
})();

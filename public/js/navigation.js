(() => {
  const toggle = document.querySelector(".menu-toggle");
  const menu = document.querySelector("#mobile-menu");
  const close = document.querySelector(".menu-close");
  if (!toggle || !menu) return;

  const openMenu = () => {
    menu.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-label", "Close navigation menu");
    document.body.classList.add("menu-open");
  };
  const closeMenu = () => {
    menu.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open navigation menu");
    document.body.classList.remove("menu-open");
  };

  toggle.addEventListener("click", () => menu.hidden ? openMenu() : closeMenu());
  close?.addEventListener("click", closeMenu);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !menu.hidden) closeMenu();
  });
  menu.querySelectorAll("a").forEach(link => link.addEventListener("click", closeMenu));
})();

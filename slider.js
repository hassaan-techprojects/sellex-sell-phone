(() => {
  const dots = [...document.querySelectorAll(".slider-dot")];
  if (!dots.length) return;
  let active = 0;
  const setActive = index => {
    active = index;
    dots.forEach((dot, i) => {
      dot.classList.toggle("is-active", i === active);
      dot.setAttribute("aria-pressed", String(i === active));
    });
  };
  dots.forEach((dot, index) => dot.addEventListener("click", () => setActive(index)));
  // The visual slide content will be connected when the approved banner assets are added.
  setActive(0);
})();

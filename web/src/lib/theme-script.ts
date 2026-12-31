export const THEME_KEY = "sellex-theme";

// Runs inline in <head> so the page never flashes the wrong theme.
// Also honours the older admin-only setting.
export const themeScript = `try{var t=localStorage.getItem("${THEME_KEY}")||localStorage.getItem("sellex-admin-theme");if(t==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`;


(() => {
  "use strict";

  const API = "/api/auth";

  const registerForm = document.getElementById("register-form");
  const loginForm = document.getElementById("login-form");
  const message = document.getElementById("account-message");
  const heading = document.getElementById("account-heading");

  if (!registerForm || !loginForm || !message || !heading) return;

  const eyeOpen = `
    <svg viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="1.8"
      stroke-linecap="round" stroke-linejoin="round">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/>
      <circle cx="12" cy="12" r="3"/>
    </svg>`;

  const eyeClosed = `
    <svg viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="1.8"
      stroke-linecap="round" stroke-linejoin="round">
      <path d="m3 3 18 18"/>
      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/>
      <path d="M9.9 5.2A11 11 0 0 1 12 5c6.5 0 10 7 10 7a15 15 0 0 1-4 4.7"/>
      <path d="M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1.2 0 2.3-.2 3.3-.6"/>
    </svg>`;

  const params = new URLSearchParams(location.search);
  const returnTo = params.get("returnTo");

  const allowedPages = [
    "index.html",
    "evaluation.html",
    "brands.html",
    "model.html",
    "variant.html",
    "price.html"
  ];

  const destination = allowedPages.includes(returnTo)
    ? returnTo
    : "index.html";

  function showMessage(text, type) {
    message.textContent = text;
    message.className = "account-message show " + type;
  }

  function switchTab(tab) {
    const registering = tab === "register";

    registerForm.hidden = !registering;
    loginForm.hidden = registering;

    heading.textContent = registering
      ? "Create your account"
      : "Welcome back";

    document.querySelectorAll(".account-tab").forEach(button => {
      button.classList.toggle("active", button.dataset.tab === tab);
    });

    message.textContent = "";
    message.className = "account-message";
  }

  document.querySelectorAll(".account-tab").forEach(button => {
    button.addEventListener("click", () => {
      switchTab(button.dataset.tab);
    });
  });

  document.querySelectorAll(".password-toggle").forEach(button => {
    button.addEventListener("click", () => {
      const input = document.getElementById(button.dataset.target);

      if (!input) return;

      const shouldShow = input.type === "password";

      input.type = shouldShow ? "text" : "password";
      button.innerHTML = shouldShow ? eyeClosed : eyeOpen;

      button.setAttribute(
        "aria-label",
        shouldShow ? "Hide password" : "Show password"
      );

      button.setAttribute("aria-pressed", String(shouldShow));
    });
  });

  const mobileInput = document.getElementById("mobile-number");

  if (mobileInput) {
    mobileInput.addEventListener("input", () => {
      mobileInput.value = mobileInput.value
        .replace(/\D/g, "")
        .slice(0, 10);
    });
  }

  async function submitForm(form, endpoint, payload) {
    const submitButton = form.querySelector('[type="submit"]');

    const originalText = endpoint === "register"
      ? "Create Account"
      : "Sign In";

    submitButton.disabled = true;
    submitButton.textContent = "Please wait...";

    try {
      const response = await fetch(`${API}/${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        credentials: "include",
        body: JSON.stringify(payload)
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Something went wrong.");
      }

      showMessage(result.message || "Success!", "success");

      if (endpoint === "register") {
        window.location.assign("account.html?mode=login");
      } else {
        const signedInRole = String(
          result.role || result.staff?.role || result.user?.role || ""
        ).toUpperCase();

        if (signedInRole === "ADMIN" || signedInRole === "ANALYST") {
          window.location.replace("/admin/index.html");
          return;
        }
        const savedEvaluationUrl = sessionStorage.getItem("sellex-evaluation-return-url");
        if (savedEvaluationUrl) {
          try {
            const parsed = new URL(savedEvaluationUrl, window.location.origin);
            if (parsed.origin === window.location.origin && parsed.pathname.endsWith("/evaluation.html")) {
              sessionStorage.removeItem("sellex-evaluation-return-url");
              window.location.assign(parsed.pathname + parsed.search + parsed.hash);
              return;
            }
          } catch { sessionStorage.removeItem("sellex-evaluation-return-url"); }
        }
        window.location.assign(destination);
      }

    } catch (error) {
      showMessage(
        error.message || "Unable to connect to SellEx.",
        "error"
      );
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = originalText;
    }
  }

  registerForm.addEventListener("submit", event => {
    event.preventDefault();

    const fullName = document.getElementById("full-name").value.trim();
    const mobileDigits = mobileInput.value.trim();
    const email = document.getElementById("register-email").value.trim();
    const password = document.getElementById("register-password").value;
    const confirmPassword = document.getElementById("confirm-password").value;

    if (!/^[6-9][0-9]{9}$/.test(mobileDigits)) {
      showMessage("Enter a valid 10-digit Indian mobile number.", "error");
      return;
    }

    if (!email.toLowerCase().endsWith("@gmail.com")) {
      showMessage("Please enter a valid Gmail address.", "error");
      return;
    }

    if (password !== confirmPassword) {
      showMessage("Your passwords do not match.", "error");
      return;
    }

    submitForm(registerForm, "register", {
      fullName,
      mobileNumber: "+91" + mobileDigits,
      email,
      password,
      confirmPassword
    });
  });

  loginForm.addEventListener("submit", event => {
    event.preventDefault();

    submitForm(loginForm, "login", {
      email: document.getElementById("login-email").value.trim(),
      password: document.getElementById("login-password").value
    });
  });

  if (params.get("mode") === "login") {
    switchTab("login");
  }
})();

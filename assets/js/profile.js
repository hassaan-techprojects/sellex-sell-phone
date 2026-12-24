
(() => {
  "use strict";

  const API = "/api/auth";

  const $ = (id) => document.getElementById(id);

  const elements = {
    loading: $("profile-loading"),
    error: $("profile-error"),
    signedOut: $("signed-out-view"),
    signedIn: $("signed-in-view"),
    headerName: $("header-customer-name"),
    headerAccount: document.querySelector(".profile-header-account"),
    avatar: $("customer-avatar"),
    name: $("customer-name"),
    customerId: $("customer-id"),
    fullName: $("profile-full-name"),
    mobile: $("profile-mobile"),
    phoneStatus: $("profile-phone-status"),
    email: $("profile-email"),
    city: $("profile-city"),
    editCityButton: $("edit-city-button"),
    cityForm: $("profile-city-form"),
    cityInput: $("profile-city-input"),
    cityMessage: $("profile-city-message"),
    cancelCityEdit: $("cancel-city-button"),
    requestCount: $("request-count"),
    requests: $("requests-container"),
    passwordButton: $("show-password-form"),
    passwordContainer: $("password-form-container"),
    passwordForm: $("change-password-form"),
    passwordMessage: $("password-message"),
    cancelPassword: $("cancel-password-form"),
    logout: $("logout-button")
  };

  function showError(message) {
    if (!elements.error) return;

    elements.error.textContent = message;
    elements.error.hidden = false;
  }

  function hideError() {
    if (!elements.error) return;

    elements.error.textContent = "";
    elements.error.hidden = true;
  }

  function showSignedOut() {
    if (elements.loading) elements.loading.hidden = true;
    if (elements.signedIn) elements.signedIn.hidden = true;
    if (elements.signedOut) elements.signedOut.hidden = false;

    if (elements.headerAccount) {
      elements.headerAccount.href = "account.html?mode=login";
      elements.headerAccount.setAttribute(
        "aria-label",
        "Login or sign up"
      );
    }

    if (elements.headerName) {
      elements.headerName.textContent = "Login / Sign up";
    }

    hideError();
  }

  async function apiRequest(endpoint, options = {}) {
    let response;

    try {
      response = await fetch(`${API}${endpoint}`, {
        credentials: "include",
        ...options,
        headers: {
          ...(options.body
            ? { "Content-Type": "application/json" }
            : {}),
          ...options.headers
        }
      });
    } catch (error) {
      throw new Error("Failed to fetch");
    }

    let result = {};
    const responseText = await response.text();

    if (responseText) {
      try {
        result = JSON.parse(responseText);
      } catch {
        const detail = response.status
          ? ` (HTTP ${response.status})`
          : "";
        throw new Error(
          `The server returned an unexpected response${detail}. Please restart the SellEx server and try again.`
        );
      }
    }

    if (!response.ok || result.success === false) {
      const error = new Error(
        result.message || result.error || "Something went wrong."
      );

      error.status = response.status;
      throw error;
    }

    return result;
  }

  function getCustomer(result) {
    return result.customer ||
      result.user ||
      result.data?.customer ||
      result.data?.user ||
      result.data ||
      result;
  }

  function displayCustomer(customer) {
    const name = customer.full_name || customer.fullName || "Customer";
    const mobile = customer.mobile_number || customer.mobileNumber || "—";
    const email = customer.email || "—";
    const city = customer.city || "Not provided";
    const customerId = customer.customer_id || customer.customerId || "—";

    elements.name.textContent = name;
    elements.avatar.textContent =
      name.trim().charAt(0).toUpperCase() || "S";

    elements.customerId.textContent = customerId;
    elements.fullName.textContent = name;
    elements.mobile.textContent = mobile;
    elements.email.textContent = email;
    elements.city.textContent = customer.city || "Not provided";
    if (elements.cityInput) elements.cityInput.value = customer.city || "";

    elements.phoneStatus.textContent = customer.phone_verified
      ? "Phone verified"
      : "Phone not verified";

    if (elements.headerName) {
      elements.headerName.textContent = name;
    }

    if (elements.headerAccount) {
      elements.headerAccount.href = "profile.html";
      elements.headerAccount.setAttribute("aria-label", "My profile");
    }
  }

  function openCityEditor() {
    if (!elements.cityForm || !elements.cityInput) return;

    elements.cityForm.hidden = false;
    elements.editCityButton.hidden = true;
    elements.cityInput.value =
      elements.city.textContent === "Not provided" ? "" : elements.city.textContent;
    elements.cityMessage.textContent = "";
    elements.cityMessage.className = "profile-message";
    elements.cityInput.focus();
  }

  function closeCityEditor() {
    if (!elements.cityForm) return;

    elements.cityForm.reset();
    elements.cityForm.hidden = true;
    elements.editCityButton.hidden = false;
    elements.cityMessage.textContent = "";
    elements.cityMessage.className = "profile-message";
  }

  async function saveCity(event) {
    event.preventDefault();

    const city = elements.cityInput.value.trim();
    elements.cityMessage.textContent = "";
    elements.cityMessage.className = "profile-message";

    if (city.length < 2 || city.length > 80) {
      elements.cityMessage.textContent =
        "Please enter a city name between 2 and 80 characters.";
      elements.cityMessage.classList.add("profile-error");
      return;
    }

    const submitButton = elements.cityForm.querySelector('[type="submit"]');
    submitButton.disabled = true;
    submitButton.textContent = "Saving...";

    try {
      const result = await apiRequest("/update-city", {
        method: "POST",
        body: JSON.stringify({ city })
      });

      const customer = getCustomer(result);
      const savedCity = customer.city || city;
      elements.city.textContent = savedCity;
      elements.cityInput.value = savedCity;
      elements.cityMessage.textContent =
        result.message || "Your city has been updated successfully.";
      elements.cityMessage.classList.add("profile-success");

      window.setTimeout(closeCityEditor, 900);
    } catch (error) {
      elements.cityMessage.textContent =
        error.message || "Unable to update your city.";
      elements.cityMessage.classList.add("profile-error");
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "Save";
    }
  }

  function formatMoney(value) {
    if (value === null || value === undefined || value === "") {
      return "Not available";
    }

    const number = Number(value);

    if (!Number.isFinite(number)) {
      return String(value);
    }

    return "₹" + number.toLocaleString("en-IN", {
      maximumFractionDigits: 2
    });
  }

  function formatDate(value) {
    if (!value) return "Date not available";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "Date not available";
    }

    return date.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric"
    });
  }

  function getDeviceName(details) {
    if (!details || typeof details !== "object") {
      return "Phone selling request";
    }

    return [
      details.brand,
      details.model,
      details.storage
    ].filter(Boolean).join(" ") || "Phone selling request";
  }

  function createRequestElement(request) {
    const article = document.createElement("article");
    article.className = "request-item";

    const top = document.createElement("div");
    top.className = "request-top";

    const headingArea = document.createElement("div");

    const heading = document.createElement("h3");
    heading.textContent = getDeviceName(request.device_details);

    const number = document.createElement("p");
    number.className = "request-number";
    number.textContent = `Request ID: ${request.request_id || "—"}`;

    headingArea.append(heading, number);

    top.append(headingArea);

    const details = document.createElement("div");
    details.className = "request-details";

    const fields = [
      ["Submitted", formatDate(request.created_at)],
      ["Get Upto Price", formatMoney(request.evaluation_summary?.pricing?.upto)],
      ["Your Best Price", formatMoney(request.quoted_price)]
    ];

    fields.forEach(([label, value]) => {
      const item = document.createElement("div");
      item.className = "request-detail";

      const span = document.createElement("span");
      span.textContent = label;

      const paragraph = document.createElement("p");
      paragraph.textContent = value;

      if (label.includes("Price")) {
        paragraph.className = "request-price";
      }

      item.append(span, paragraph);
      details.appendChild(item);
    });

    article.append(top, details);

    const summary = request.evaluation_summary || {};
    const response = document.createElement("details");
    response.className = "request-response";
    const add = (tag, text) => { const el = document.createElement(tag); el.textContent = text; response.appendChild(el); };
    add("summary", "View response");
    if (summary.pricing) {
      add("h4", "Why this price");
      add("p", `Get upto ${formatMoney(summary.pricing.upto)}, less ${summary.pricing.percent}% = ${formatMoney(summary.pricing.price)}`);
      summary.pricing.applied.forEach(x => add("p", `${x.label}: ${x.answer} (−${x.percent}%)`));
      if (!summary.pricing.applied.length) add("p", "No deductions.");
    }
    if (request.final_price) add("p", `Final amount after inspection: ${formatMoney(request.final_price)}`);
    add("h4", "Your answers");
    (summary.report || []).forEach(row => add("p", `${row[1]}: ${row[2]}`));
    if (!summary.report) add("p", "Detailed answers were not saved for this request.");
    article.appendChild(response);

    return article;
  }

  async function loadRequests() {
    if (!elements.requests) return;

    elements.requests.replaceChildren();

    try {
      const result = await apiRequest("/my-sell-requests");

      const requests =
        result.requests ||
        result.sellRequests ||
        result.data?.requests ||
        result.data ||
        [];

      if (!Array.isArray(requests)) {
        throw new Error("Unable to read your sell requests.");
      }

      elements.requestCount.textContent =
        `${requests.length} ${requests.length === 1 ? "Request" : "Requests"}`;

      if (requests.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";

        const heading = document.createElement("h3");
        heading.textContent = "No sell requests yet";

        const paragraph = document.createElement("p");
        paragraph.textContent =
          "Your phone selling requests will appear here after you submit one.";

        const link = document.createElement("a");
        link.href = "brands.html";
        link.textContent = "Start selling your phone →";

        empty.append(heading, paragraph, link);
        elements.requests.appendChild(empty);
        return;
      }

      requests.forEach(request => {
        elements.requests.appendChild(createRequestElement(request));
      });

    } catch (error) {
      elements.requests.textContent =
        error.message || "Unable to load your sell requests.";
    }
  }

  function openPasswordForm() {
    if (!elements.passwordContainer || !elements.passwordButton) return;

    elements.passwordContainer.hidden = false;
    elements.passwordButton.hidden = true;
    $("current-password")?.focus();
  }

  function closePasswordForm() {
    if (!elements.passwordForm) return;

    elements.passwordForm.reset();
    elements.passwordMessage.textContent = "";
    elements.passwordMessage.className = "form-message";
    elements.passwordContainer.hidden = true;
    elements.passwordButton.hidden = false;
  }

  function setupPasswordToggles() {
    document.querySelectorAll(".profile-password-toggle").forEach(button => {
      button.addEventListener("click", () => {
        const input = $(button.dataset.target);

        if (!input) return;

        const showPassword = input.type === "password";
        input.type = showPassword ? "text" : "password";
        button.textContent = showPassword ? "Hide" : "Show";

        button.setAttribute(
          "aria-label",
          showPassword ? "Hide password" : "Show password"
        );
      });
    });
  }

  async function changePassword(event) {
    event.preventDefault();

    const currentPassword = $("current-password").value;
    const newPassword = $("new-password").value;
    const confirmPassword = $("confirm-new-password").value;

    elements.passwordMessage.textContent = "";
    elements.passwordMessage.className = "form-message";

    if (newPassword.length < 8) {
      elements.passwordMessage.textContent =
        "Your new password must contain at least 8 characters.";
      elements.passwordMessage.classList.add("error");
      return;
    }

    if (newPassword !== confirmPassword) {
      elements.passwordMessage.textContent =
        "Your new passwords do not match.";
      elements.passwordMessage.classList.add("error");
      return;
    }

    if (currentPassword === newPassword) {
      elements.passwordMessage.textContent =
        "Your new password must be different from your current password.";
      elements.passwordMessage.classList.add("error");
      return;
    }

    const submitButton = elements.passwordForm.querySelector(
      '[type="submit"]'
    );

    submitButton.disabled = true;
    submitButton.textContent = "Updating...";

    try {
      const result = await apiRequest("/change-password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword
        })
      });

      elements.passwordMessage.textContent =
        result.message || "Your password has been updated successfully.";

      elements.passwordMessage.classList.add("success");
      elements.passwordForm.reset();

      setTimeout(closePasswordForm, 1500);

    } catch (error) {
      elements.passwordMessage.textContent =
        error.message || "Unable to update your password.";

      elements.passwordMessage.classList.add("error");

    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "Update Password";
    }
  }

  async function logout() {
    const confirmed = window.confirm(
      "Are you sure you want to log out of your SellEx account?"
    );

    if (!confirmed) return;

    elements.logout.disabled = true;
    elements.logout.textContent = "Logging out...";

    try {
      await apiRequest("/logout", {
        method: "POST"
      });

      window.location.assign("index.html");

    } catch (error) {
      elements.logout.disabled = false;
      elements.logout.textContent = "Log Out";
      showError(error.message || "Unable to log out. Please try again.");
    }
  }

  async function initialiseProfile() {
    hideError();

    elements.loading.hidden = false;
    elements.signedOut.hidden = true;
    elements.signedIn.hidden = true;

    try {
      const result = await apiRequest("/session");

      if (!result.authenticated) {
        showSignedOut();
        return;
      }

      const customer = getCustomer(result);

      if (!customer || !(customer.full_name || customer.fullName)) {
        throw new Error("Your profile information could not be loaded.");
      }

      displayCustomer(customer);

      elements.loading.hidden = true;
      elements.signedIn.hidden = false;

      await loadRequests();

    } catch (error) {
      if (
        error.status === 401 ||
        error.status === 403 ||
        error.message === "Failed to fetch"
      ) {
        showSignedOut();
        return;
      }

      elements.loading.hidden = true;
      showError(error.message || "Unable to load your profile.");
    }
  }

  elements.editCityButton?.addEventListener("click", openCityEditor);
  elements.cancelCityEdit?.addEventListener("click", closeCityEditor);
  elements.cityForm?.addEventListener("submit", saveCity);
  elements.passwordButton?.addEventListener("click", openPasswordForm);
  elements.cancelPassword?.addEventListener("click", closePasswordForm);
  elements.passwordForm?.addEventListener("submit", changePassword);
  elements.logout?.addEventListener("click", logout);

  setupPasswordToggles();
  initialiseProfile();

})();

(async () => {
  "use strict";

  const params = new URLSearchParams(location.search);
  const selectedBrand = params.get("brand") || "Apple";

  // Use the same active catalogue that the admin dashboard controls.
  let models = Array.isArray(window.SELLEX_IPHONE_MODELS)
    ? window.SELLEX_IPHONE_MODELS
    : [];
  try {
    const response = await fetch("/api/admin/public-catalogue?brand=" + encodeURIComponent(selectedBrand));
    const result = await response.json();
    if (response.ok && result.success && Array.isArray(result.models)) {
      models = result.models.map(item => ({
        name: item.name,
        series: item.series || "",
        image: item.image_url || "",
        brandImage: item.brand_image || "",
        storage: Array.isArray(item.storages) ? item.storages : []
      }));
    } else if (selectedBrand !== "Apple") {
      models = [];
    }
  } catch (error) {
    if (selectedBrand !== "Apple") models = [];
  }

  // Get the model selected in the URL.
  const getModel = () => {
    const selectedName = params.get("model");

    if (!models.length) return null;

    if (selectedName) {
      return models.find(model => model.name === selectedName) || null;
    }

    return models.find(model => model.name === "iPhone 18 Pro Max") || models[0] || null;
  };

  // Show a useful message if model data is unavailable.
  const showModelError = message => {
    const target =
      document.getElementById("variant-title") ||
      document.getElementById("price-device-title") ||
      document.getElementById("evaluation-question-title");

    if (target) {
      target.textContent = message;
    } else {
      console.error(message);
    }
  };

  // Navigate while preserving the selected model.
  const go = (page, extra = {}) => {
    const model = getModel();

    if (!model) {
      showModelError(
        "Unable to load the selected phone model. Please return and select your model again."
      );
      return;
    }

    const q = new URLSearchParams({
      brand: selectedBrand,
      model: model.name,
      ...extra
    });

    location.href = page + "?" + q.toString();
  };

  // =========================================================
  // MODEL CATALOGUE FILTERS
  // =========================================================

  const grid = document.getElementById("apple-model-grid");

  if (grid) {
    grid.innerHTML = "";
    models.forEach((model, index) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "apple-model-card";
      card.dataset.modelIndex = String(index);
      card.dataset.name = String(model.name || "").toLowerCase();
      card.dataset.series = model.series || "";
      const imageWrap = document.createElement("span");
      imageWrap.className = "apple-model-image";
      const image = document.createElement("img");
      image.src = model.image || "/api/admin/model-image?brand=" + encodeURIComponent(selectedBrand) + "&model=" + encodeURIComponent(model.name);
      image.onerror = () => { image.onerror = null; image.src = "/api/admin/model-image?draw=1&brand=" + encodeURIComponent(selectedBrand) + "&model=" + encodeURIComponent(model.name); };
      image.alt = model.name || "Phone model";
      image.loading = "lazy";
      image.onerror = () => { image.style.visibility = "hidden"; };
      imageWrap.appendChild(image);
      const name = document.createElement("span");
      name.className = "apple-model-name";
      name.textContent = model.name || "Unnamed model";
      card.append(imageWrap, name);
      grid.appendChild(card);
    });
    if (!models.length) {
      const empty = document.getElementById("model-empty");
      if (empty) {
        empty.hidden = false;
        empty.textContent = "No active models are available for " + selectedBrand + " yet. Please check back later.";
      }
    }

    const pageTitle = document.querySelector(".flow-page-title");
    if (pageTitle) pageTitle.textContent = "Choose " + selectedBrand + " Model";

    const seriesList = document.querySelector(".apple-series-list");
    if (seriesList) {
      seriesList.innerHTML = "";
      const seriesValues = ["All", ...new Set(models.map(model => model.series).filter(Boolean))];
      seriesValues.forEach(value => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "apple-series-button" + (value === "All" ? " active" : "");
        button.dataset.seriesFilter = value;
        button.textContent = value;
        seriesList.appendChild(button);
      });
    }

    let active = "All";
    const search = document.getElementById("model-search");
    const cards = [...grid.querySelectorAll(".apple-model-card")];

    const render = () => {
      const term = (search?.value || "").toLowerCase().trim();
      let count = 0;

      cards.forEach(card => {
        const okSeries =
          active === "All" || card.dataset.series === active;

        const okText = (card.dataset.name || "")
          .toLowerCase()
          .includes(term);

        card.hidden = !(okSeries && okText);

        if (!card.hidden) count++;
      });

      const countElement = document.getElementById("model-count");
      const emptyElement = document.getElementById("model-empty");

      if (countElement) {
        countElement.textContent = count + " models";
      }

      if (emptyElement) {
        emptyElement.hidden = count !== 0;
      }
    };

    document.querySelectorAll("[data-series-filter]").forEach(button => {
      button.addEventListener("click", () => {
        active = button.dataset.seriesFilter;

        document.querySelectorAll("[data-series-filter]").forEach(item => {
          item.classList.toggle("active", item === button);
        });

        render();
      });
    });

    search?.addEventListener("input", render);

    cards.forEach(card => {
      card.addEventListener("click", () => {
        const index = Number(card.dataset.modelIndex);
        const model = models[index];

        if (!model || !model.name) {
          showModelError(
            "This phone model is unavailable. Please refresh and try again."
          );
          return;
        }

        const q = new URLSearchParams({
          brand: selectedBrand,
          model: model.name
        });

        location.href = "variant.html?" + q.toString();
      });
    });

    render();
  }

  // =========================================================
  // STORAGE SELECTION
  // =========================================================

  const variantOptions = document.getElementById(
    "variant-storage-options"
  );

  if (variantOptions) {
    const model = getModel();

    const title = document.getElementById("variant-title");
    const image = document.getElementById("variant-image");
    const note = document.getElementById("variant-storage-note");
    const proceed = document.getElementById("variant-proceed");

    if (!model) {
      if (title) {
        title.textContent =
          "Unable to load the selected phone model";
      }

      if (note) {
        note.hidden = false;
        note.textContent =
          models.length
            ? "Please return to the model page and select your phone again."
            : "Phone model data could not be loaded. Please refresh the page.";
      }

      if (proceed) proceed.disabled = true;
    } else {
      if (title) {
        title.textContent =
          `Select your ${selectedBrand} ${model.name} variant`;
      }

      if (image) {
        image.src = model.image || model.brandImage || "";
        image.alt = model.name;
      }

      const storageOptions = Array.isArray(model.storage)
        ? model.storage
        : [];

      if (!storageOptions.length) {
        if (note) {
          note.hidden = false;
          note.textContent =
            "Storage options for this model were not specified in your supplied storage PDF. Please confirm the supported storage before proceeding.";
        }

        if (proceed) proceed.disabled = true;
      } else {
        if (note) note.hidden = true;

        storageOptions.forEach(storage => {
          const button = document.createElement("button");

          button.type = "button";
          button.className = "variant-storage-button";
          button.textContent = storage;

          button.addEventListener("click", () => {
            variantOptions.querySelectorAll("button").forEach(item => {
              item.classList.remove("selected");
            });

            button.classList.add("selected");

            if (proceed) {
              proceed.disabled = false;
              proceed.dataset.storage = storage;
            }
          });

          variantOptions.appendChild(button);
        });
      }

      proceed?.addEventListener("click", () => {
        if (proceed.dataset.storage) {
          go("price.html", {
            storage: proceed.dataset.storage
          });
        }
      });
    }
  }

  // =========================================================
  // PRICE PAGE AND BENGALURU LOCATION SELECTOR
  // =========================================================

  const openLocation = document.getElementById("open-location");

  if (openLocation) {
    const model = getModel();
    const storage = params.get("storage") || "";

    if (!model) {
      showModelError(
        "Unable to load the selected phone. Please return to the model page and select it again."
      );

      openLocation.disabled = true;
    } else {
      const priceImage = document.getElementById("price-image");
      const deviceTitle = document.getElementById("price-device-title");

      if (priceImage) {
        priceImage.src = model.image || "";
        priceImage.alt = model.name;
      }

      if (deviceTitle) {
        deviceTitle.textContent =
          `${selectedBrand} ${model.name} (${storage})`;
      }

      const priceValue = document.getElementById("price-get-upto");
      const openLocationLink = document.getElementById("open-location-link");
      openLocation.disabled = true;
      if (openLocationLink) openLocationLink.disabled = true;
      if (priceValue) {
        priceValue.textContent = "Checking current price…";
        fetch(`/api/admin/public-price?brand=${encodeURIComponent(selectedBrand)}&model=${encodeURIComponent(model.name)}&storage=${encodeURIComponent(storage)}`, { credentials: "same-origin" })
          .then(response => response.ok ? response.json() : Promise.reject(new Error("Price lookup failed")))
          .then(result => {
            if (!result.available || result.price === null || result.price === undefined) {
              priceValue.textContent = "Price not set yet";
              return;
            }
            priceValue.textContent = "₹" + Number(result.price).toLocaleString("en-IN", { maximumFractionDigits: 0 });
            openLocation.disabled = false;
            if (openLocationLink) openLocationLink.disabled = false;
          })
          .catch(() => { priceValue.textContent = "Price unavailable"; });
      }

      const modal = document.getElementById("location-modal");

      const show = () => {
        if (!modal) return;

        modal.classList.add("show");
        modal.setAttribute("aria-hidden", "false");
        document.body.classList.add("menu-open");
      };

      const hide = () => {
        if (!modal) return;

        modal.classList.remove("show");
        modal.setAttribute("aria-hidden", "true");
        document.body.classList.remove("menu-open");
      };

      openLocation.addEventListener("click", show);

      document.getElementById("open-location-link")
        ?.addEventListener("click", show);

      document.getElementById("close-location")
        ?.addEventListener("click", hide);

      modal?.addEventListener("click", event => {
        if (event.target === modal) hide();
      });

      // Bengaluru Urban locality and post-office PIN-code list.
      const pins = {
        "560001": ["Bengaluru G.P.O.", "CMM Court Complex", "Dr. Ambedkar Veedhi", "High Court", "Legislators Home", "Mahatma Gandhi Road", "Rajbhavan", "Vasanthanagar", "Vidhana Soudha"],
        "560002": ["Bengaluru City", "Bengaluru Corporation Building"],
        "560003": ["Malleswaram", "Palace Guttahalli", "Swimming Pool Extension", "Vyalikaval Extension"],
        "560004": ["Basavanagudi", "Gaviopuram Extension", "Mavalli", "Pampamahakavi Road"],
        "560005": ["Fraser Town"],
        "560006": ["J C Nagar", "Training Command IAF"],
        "560007": ["Agram", "Air Force Hospital"],
        "560008": ["HAL II Stage", "Halasur Bazar"],
        "560009": ["Bengaluru District Offices Building", "K G Road"],
        "560010": ["Rajajinagar", "Industrial Estate", "Rajajinagar IV Block"],
        "560011": ["Jayanagar III Block", "Madhavan Park"],
        "560012": ["Science Institute"],
        "560013": ["Jalahalli", "Jalahalli East"],
        "560015": ["Jalahalli West"],
        "560016": ["Doorvaninagar", "Krishnarajapuram Railway Station", "Ramamurthy Nagar"],
        "560017": ["NAL", "Vimanapura"],
        "560018": ["Chamrajpet", "Goripalya"],
        "560020": ["Seshadripuram"],
        "560021": ["Gayathrinagar", "Srirampuram"],
        "560022": ["Yeshwanthpur Bazar", "Yeshwanthpur"],
        "560023": ["Magadi Road"],
        "560024": ["Anandanagar", "H A Farm", "Hebbal Kempapura"],
        "560025": ["CMP Centre and School", "Museum Road", "Richmond Town"],
        "560026": ["Deepanjalinagar", "Government Electric Factory", "Nayandahalli"],
        "560027": ["Sampangiramnagar", "Shanthinagar", "Wilson Garden"],
        "560029": ["Dharmaram College", "Tavarekere"],
        "560030": ["Adugodi"],
        "560032": ["R T Nagar", "P and T Colony Kavalbyrasandra"],
        "560033": ["Maruthi Sevanagar"],
        "560034": ["Koramangala I Block", "Koramangala", "St Johns Medical College", "Agara"],
        "560035": ["Carmelram"],
        "560036": ["Devasandra", "Krishnarajapuram"],
        "560037": ["Doddanekkundi", "Kundalahalli", "Marathahalli Colony", "Rameshnagar"],
        "560038": ["Indiranagar"],
        "560040": ["Chandra Layout", "Vijayanagar East", "Vijayanagar"],
        "560041": ["Jayanagar", "Jayanagar East", "Tilaknagar"],
        "560042": ["Sivan Chetty Gardens"],
        "560043": ["Banaswadi", "Jalavayuvihar", "Kalyananagar"],
        "560045": ["Arabic College"],
        "560046": ["Benson Town"],
        "560047": ["Austin Town", "Viveknagar"],
        "560048": ["Mahadevapura", "Hoodi"],
        "560049": ["Bhattarahalli", "Bidarahalli"],
        "560050": ["Ashoknagar", "Banashankari", "Dasarahalli Srinagar", "State Bank of Mysuru Colony"],
        "560051": ["H K P Road"],
        "560053": ["Chickpet"],
        "560054": ["Mathikere", "MSRIT", "Sri Chowdeshwari"],
        "560055": ["Malleswaram West"],
        "560056": ["Bangalore University", "Mallathahalli"],
        "560057": ["Peenya Dasarahalli"],
        "560058": ["Laggere", "Peenya I Stage", "Peenya Small Industries"],
        "560059": ["RV Niketan"],
        "560060": ["Kengeri", "Chudenapura"],
        "560061": ["Chikkalasandra", "Subramanyapura"],
        "560062": ["Doddakallasandra", "Konanakunte"],
        "560063": ["Air Force Station Yelahanka", "BSF Campus Yelahanka"],
        "560064": ["CRPF Campus Yelahanka", "Yelahanka", "Yelahanka Satellite Town", "Attur", "Jakkur", "Rajanakunte", "Singanayakanahalli"],
        "560065": ["GKVK"],
        "560066": ["EPIP", "Whitefield"],
        "560067": ["Kadugodi"],
        "560068": ["Bommanahalli", "Madiwala", "Singasandra"],
        "560070": ["BSK II Stage", "Padmanabhanagar", "Thyagarajnagar"],
        "560071": ["Domlur"],
        "560072": ["Nagarbhavi II Stage", "Nagarbhavi"],
        "560073": ["Bagalgunte", "Chikkabidarkal", "Nagasandra", "Nelakadiranahalli"],
        "560074": ["Kumbalagodu", "Kumbalgodu Gollahalli", "Ramohalli"],
        "560075": ["Jeevanbhimanagar", "New Thippasandra"],
        "560076": ["Bannerghatta Road", "JP Nagar VIII Phase", "Mico Layout", "Mount St Joseph"],
        "560077": ["Dr Shivarama Karanth Nagar", "Kothanur", "Doddagubbi"],
        "560078": ["JP Nagar", "JP Nagar III Phase", "Yelachenahalli"],
        "560079": ["Basaveshwaranagar", "KHB Colony", "Kamakshipalya"],
        "560080": ["Sadashivanagar"],
        "560081": ["Chandapura"],
        "560082": ["Udaypura", "Thataguni"],
        "560083": ["Bannerghatta", "Gottigere", "Kalkere", "Ragihalli", "Sakalavara"],
        "560084": ["Lingarajapuram", "St Thomas Town"],
        "560085": ["Banashankari III Stage", "Girinagar", "Kathriguppe"],
        "560086": ["Mahalakshmipuram Layout", "West of Chord Road II Stage"],
        "560087": ["Varthur", "Gunjur", "Panathur"],
        "560088": ["Hesaraghatta"],
        "560089": ["Hesaraghatta Lake", "Byatha", "Kakolu", "Shivakote"],
        "560090": ["Chikkabanavara", "Silvepura"],
        "560091": ["Herohalli", "Vishwaneedam", "Bapagrama"],
        "560092": ["Sahakarnagar", "Amruthahalli", "Byatarayanapura", "Kodigehalli"],
        "560093": ["C V Raman Nagar"],
        "560094": ["ISRO Anthariksha Bhavan", "RMV Extension II Stage"],
        "560095": ["Koramangala VI Block"],
        "560096": ["Nandini Layout"],
        "560097": ["Vidyaranyapura"],
        "560098": ["Channasandra", "Pattanagere", "Rajarajeshwarinagar"],
        "560099": ["Bommasandra Industrial Estate", "Huskur"],
        "560100": ["Electronics City"],
        "560102": ["HSR Layout"],
        "560103": ["Bellandur"],
        "560104": ["Hampinagar"],
        "560105": ["Jigani", "Haragadde", "Hennagara", "Hulimangala", "Kallubalu"],
        "560107": ["Achitnagar"],
        "560108": ["Anjanapura"],
        "560109": ["Thalaghattapura"],
        "560110": ["Ullalu Upanagar"],
        "560111": ["Kumaraswamy Layout"],
        "560112": ["Kodigehalli"],
        "560113": ["Horamavu"],
        "560114": ["Begur"],
        "560115": ["Kannamangala"],
        "560116": ["Kaggalipura", "Bolare", "Somanahalli", "Taralu", "Thattekuppe"],
        "560300": ["Bengaluru International Airport"],
        "560500": ["CPC ITD BNPL Booking Hub"],
        "562106": ["Anekal", "Bestamaranahalli", "Byagadadenahalli", "Guddanahalli", "Indalawadi", "Marasur", "Samandur", "Sidihoskote", "Thammanayakanahalli", "Vanakanahalli"],
        "562107": ["Attibele", "Bidaraguppe", "Mayasandra", "Neralur", "Yadavanahalli"],
        "562120": ["Cholanayakanahally"],
        "562125": ["Sarjapura", "Dommasandra", "Handenahalli", "Kugur", "Neriga"],
        "562130": ["Tavarekere", "Chunchanakuppe", "Kadabagere", "Kithanahalli", "Sondekoppa"],
        "562149": ["Bagalur", "Bandikodigehalli", "Kannur"],
        "562157": ["Bettahalsur", "Chikkajala", "Doddajala", "Hunasamaranahalli", "Tarahunise", "Vidyanagara"],
        "562162": ["Madanayakanahalli", "Aluru", "Dasanapura", "Hullegowdanahalli", "Huskur", "Lakshmipura", "Madavara", "Makali", "Mathahalli"],
        "562163": ["Arakere"]
      };

      const records = Object.entries(pins).flatMap(([pin, areas]) =>
        areas.map(area => ({ pin, area }))
      );

      const input = document.getElementById("location-search-input");
      const results = document.getElementById("location-results");
      const selected = document.getElementById("selected-location");
      const cont = document.getElementById("continue-location");

      let choice = null;

      function select(record) {
        choice = record;

        if (selected) {
          selected.hidden = false;
          selected.textContent =
            `Selected: ${record.area}, Bengaluru, Karnataka – ${record.pin}`;
        }

        if (cont) cont.disabled = false;
        if (results) results.innerHTML = "";
      }

      function render() {
        if (!input || !results) return;

        const term = input.value.trim().toLowerCase();

        results.innerHTML = "";

        if (!term) return;

        const found =
          /bengaluru|bangalore/.test(term)
            ? records
            : records.filter(record =>
                record.pin.includes(term) ||
                record.area.toLowerCase().includes(term)
              );

        found.forEach(record => {
          const button = document.createElement("button");

          button.type = "button";
          button.className = "location-result";

          const content = document.createElement("span");
          const area = document.createElement("strong");
          const city = document.createElement("small");
          const pin = document.createElement("b");

          area.textContent = record.area;
          city.textContent = "Bengaluru, Karnataka";
          pin.textContent = record.pin;

          content.append(area, city);
          button.append(content, pin);

          button.addEventListener("click", () => select(record));

          results.appendChild(button);
        });

        if (!found.length) {
          const message = document.createElement("p");

          message.className = "location-no-result";
          message.textContent =
            "No Bengaluru area or PIN code found. Please check the spelling or PIN code.";

          results.appendChild(message);
        }
      }

      input?.addEventListener("input", () => {
        choice = null;

        if (cont) cont.disabled = true;
        if (selected) selected.hidden = true;

        render();
      });

      const cityCard = document.getElementById("bengaluru-city-card");

      cityCard?.addEventListener("click", () => {
        if (!input) return;

        input.value = "Bengaluru";
        render();
      });

      cityCard?.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();

          if (!input) return;

          input.value = "Bengaluru";
          render();
        }
      });

      document.getElementById("detect-location")
        ?.addEventListener("click", () => {
          const status = document.getElementById(
            "location-detect-status"
          );

          if (!status) return;

          if (!navigator.geolocation) {
            status.textContent =
              "Location is not supported by this browser. Search your Bengaluru area or PIN code.";
            return;
          }

          status.textContent = "Requesting your location…";

          navigator.geolocation.getCurrentPosition(
            async position => {
              try {
                const url =
                  `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${position.coords.latitude}&lon=${position.coords.longitude}`;

                const response = await fetch(url, {
                  headers: {
                    "Accept-Language": "en"
                  }
                });

                if (!response.ok) {
                  throw new Error("Location lookup failed.");
                }

                const data = await response.json();
                const address = data.address || {};

                const city = (
                  address.city ||
                  address.town ||
                  address.city_district ||
                  address.county ||
                  ""
                ).toLowerCase();

                const pin = address.postcode || "";

                if (!/bengaluru|bangalore/.test(city)) {
                  status.textContent =
                    "Your detected location is outside the Bengaluru service area. Search a Bengaluru area or PIN code instead.";
                  return;
                }

                const locality = (
                  address.suburb ||
                  address.neighbourhood ||
                  address.quarter ||
                  address.city_district ||
                  ""
                ).toLowerCase();

                const exact = records.find(record =>
                  record.pin === pin &&
                  record.area.toLowerCase() === locality
                );

                if (exact) {
                  select(exact);

                  if (input) {
                    input.value = `${exact.area} ${exact.pin}`;
                  }

                  status.textContent = "Bengaluru location detected.";
                } else if (
                  pin &&
                  records.some(record => record.pin === pin)
                ) {
                  status.textContent =
                    "Bengaluru detected. Choose the correct post-office area for your PIN code.";

                  if (input) {
                    input.value = pin;
                    render();
                  }
                } else {
                  status.textContent =
                    "Bengaluru detected. Please choose your exact area or PIN code from search.";

                  if (input) {
                    input.value = "Bengaluru";
                    render();
                  }
                }
              } catch (error) {
                status.textContent =
                  "Could not identify your exact area. Search your Bengaluru area or PIN code.";
              }
            },
            () => {
              status.textContent =
                "Location access is blocked. Allow it in your browser, or search your Bengaluru area below.";
            },
            {
              enableHighAccuracy: true,
              timeout: 12000,
              maximumAge: 60000
            }
          );
        });

      cont?.addEventListener("click", () => {
        if (!choice) return;

        const q = new URLSearchParams({
          model: model.name,
          storage,
          area: choice.area,
          pincode: choice.pin,
          city: "Bengaluru"
        });

        location.href = "evaluation.html?" + q.toString();
      });
    }
  }

  // =========================================================
  // SELLEX DEVICE EVALUATION: FOUR CONNECTED STAGES
  // =========================================================
  const qTitle = document.getElementById("evaluation-question-title");
  if (qTitle) {
    const model = getModel();
    if (!model) { qTitle.textContent = "Unable to load the selected phone model. Please return to the model page and select it again."; return; }
    const storage = params.get("storage") || "";
    const area = params.get("area") || "";
    const pin = params.get("pincode") || "";
    const image = document.getElementById("evaluation-image");
    if (image) { image.src = model.image || model.brandImage || ""; image.alt = model.name; }
    const deviceTitle = document.getElementById("evaluation-device-title");
    if (deviceTitle) deviceTitle.textContent = `${selectedBrand} ${model.name} (${storage})`;
    const locationLabel = document.getElementById("evaluation-location-label");
    if (locationLabel) locationLabel.textContent = area ? `${area}, Bengaluru – ${pin}` : "Bengaluru";

    const overallQuestions = [
      ["Is the phone in proper working condition?", "Check if the phone powers on and confirm that it is in working condition."],
      ["Is the touchscreen on your phone working properly?", "Check the touch screen functionality of your phone."],
      ["Is the phone’s display original?", "Select Yes if the screen was never changed or was changed by an Authorized Service Center. Select No if it was changed at a local shop or an Unauthorized Service Center."],
      ["Is there a valid warranty for your phone?", "You’ll get a better price if your device has a manufacturer warranty."]
    ];
    const physicalGroups = [
      {key:"screen",title:"Screen Condition",options:[["No Spot","screen-clean",false],["Minor Spot","screen-minor",true],["Major Spot","screen-major",true]]},
      {key:"glass",title:"Touch Glass Condition",options:[["No Scratch or Crack","glass-clean",false],["Minor Scratches or less than 2 scratches","glass-minor",true],["Heavy Scratches","glass-heavy",true],["Screen Cracked or Glass Broken","glass-broken",true]]},
      {key:"back",title:"Back Panel Condition",options:[["No defect on back panel","back-clean",false],["Minor Scratches or less than 2 scratches","back-minor",true],["Heavy Scratches","back-heavy",true],["Back Panel Broken","back-broken",true]]},
      {key:"side",title:"Center or Side Panel Condition",options:[["No defect on center panel","side-clean",false],["Minor dents or scratches","side-minor",true],["Major dents or heavy scratches","side-heavy",true],["Center panel cracked or buttons missing or bent panel","side-broken",true]]}
    ];
    const functionalOptions = [
      ["battery","Battery Health is 83% or below or battery issue","battery"],["frontCamera","Front Camera not working","camera"],
      ["backCamera","Back Camera not working","camera-back"],["cameraGlass","Camera Glass Broken","camera-glass"],
      ["network","Network problem","network"],["speaker","Speaker not working","speaker"],["mic","Mic not working","mic"],
      ["biometric","Touch ID or Face ID not working","fingerprint"],["volume","Volume Button not working","volume"],
      ["wireless","WiFi or Bluetooth not working","wifi"],["charging","Charging Port not working","charging"],
      ["proximity","Proximity Sensor not working","sensor"],["power","Power button not working","power"],
      ["earSpeaker","Ear Speaker not working","earpiece"],["vibrator","Vibrator not working","vibrate"]
    ];
    const next=document.getElementById("evaluation-next"), grid=document.querySelector(".evaluation-answer-buttons"), summary=document.getElementById("evaluation-summary-list"), complete=document.getElementById("evaluation-complete"), wrap=document.querySelector(".evaluation-question-wrap"), progress=document.getElementById("evaluation-progress-fill"), stageLine=document.getElementById("evaluation-stage-line");
    if(!next||!grid||!summary||!complete||!wrap||!progress){console.error("SellEx evaluation page is missing required elements.");return;}
    grid.id="evaluation-options-grid"; grid.classList.add("evaluation-options-grid");
    const stateKey="sellex-evaluation-progress", returnKey="sellex-evaluation-return-url";
    let stage="overall", overallIndex=0, overallAnswers=[], physicalAnswers={}, functionalSelected=[], warrantyAge=null, customAge="", signedIn=false, authChecked=false, pendingAction="", selectedPhotos={front:null,back:null}, confirmedQuote=null;

    const accountPanel=document.createElement("section"); accountPanel.id="evaluation-account-panel"; accountPanel.hidden=true;
    accountPanel.innerHTML=`<div class="evaluation-account-content"><p class="evaluating-label">ACCOUNT REQUIRED</p><h2 id="evaluation-account-title">Create your SellEx account</h2><p id="evaluation-account-description">Create an account to continue your phone evaluation.</p><form id="evaluation-register-form" novalidate><div class="evaluation-account-field"><label for="evaluation-full-name">Full name</label><input id="evaluation-full-name" name="fullName" type="text" placeholder="Enter your full name" autocomplete="name" required></div><div class="evaluation-account-field"><label for="evaluation-mobile">Mobile number</label><div class="evaluation-mobile-input"><span class="evaluation-country-code">+91</span><input id="evaluation-mobile" name="mobileNumber" type="tel" placeholder="Enter your 10-digit mobile number" autocomplete="tel-national" maxlength="10" inputmode="numeric" required></div></div><div class="evaluation-account-field"><label for="evaluation-email">Gmail address</label><input id="evaluation-email" name="email" type="email" placeholder="Enter your Gmail address" autocomplete="email" required></div><div class="evaluation-account-field"><label for="evaluation-password">Password</label><div class="evaluation-password-wrap"><input id="evaluation-password" name="password" type="password" placeholder="Create a password" autocomplete="new-password" minlength="8" required><button type="button" id="evaluation-password-toggle" class="evaluation-password-toggle" aria-label="Show password" aria-pressed="false"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button></div></div><p id="evaluation-account-error" role="alert" hidden></p><button type="submit" class="btn btn-primary evaluation-account-submit">Continue</button></form><form id="evaluation-login-form" hidden novalidate><div class="evaluation-account-field"><label for="evaluation-login-email">Gmail or phone number</label><input id="evaluation-login-email" name="identifier" type="text" autocomplete="username" placeholder="Enter your Gmail or phone number" required></div><div class="evaluation-account-field"><label for="evaluation-login-password">Password</label><input id="evaluation-login-password" name="password" type="password" autocomplete="current-password" placeholder="Enter your password" required></div><p id="evaluation-login-error" role="alert" hidden></p><button type="submit" class="btn btn-primary evaluation-account-submit">Sign in and continue</button></form><p class="evaluation-account-login"><button type="button" id="evaluation-switch-auth">Already have an account? Sign in</button></p><button type="button" id="evaluation-account-back" class="evaluation-account-back">Back to evaluation</button></div>`;
    wrap.insertAdjacentElement("afterend",accountPanel);
    const registerForm=document.getElementById("evaluation-register-form"), loginForm=document.getElementById("evaluation-login-form"), switchAuth=document.getElementById("evaluation-switch-auth"), loginEmail=document.getElementById("evaluation-login-email"), loginPassword=document.getElementById("evaluation-login-password"), loginError=document.getElementById("evaluation-login-error"), accountError=document.getElementById("evaluation-account-error"), accountTitle=document.getElementById("evaluation-account-title"), accountDescription=document.getElementById("evaluation-account-description"), accountBack=document.getElementById("evaluation-account-back"), passwordInput=document.getElementById("evaluation-password"), passwordToggle=document.getElementById("evaluation-password-toggle");
    if(!document.getElementById("evaluation-account-styles")){const st=document.createElement("style");st.id="evaluation-account-styles";st.textContent=`#evaluation-account-panel[hidden]{display:none!important}#evaluation-account-panel{padding:22px 0 10px}.evaluation-account-content{max-width:480px}.evaluation-account-content h2{font-size:21px;margin:8px 0}.evaluation-account-content>p{color:var(--muted);font-size:13px;margin-bottom:18px}.evaluation-account-field{margin-bottom:13px}.evaluation-account-field label{display:block;font-size:12px;font-weight:600;margin-bottom:6px}.evaluation-account-field input{display:block;width:100%;min-height:43px;padding:10px 12px;border:1px solid var(--border);border-radius:7px;background:#fff;color:var(--ink);font:inherit;font-size:13px;box-sizing:border-box}.evaluation-mobile-input{display:flex;align-items:center;gap:9px;min-height:43px;padding:0 12px;border:1px solid var(--border);border-radius:7px}.evaluation-mobile-input input{flex:1;min-width:0;border:0;outline:0}.evaluation-password-wrap{position:relative}.evaluation-password-wrap input{padding-right:45px}.evaluation-password-toggle{position:absolute;right:5px;top:50%;transform:translateY(-50%);width:35px;height:35px;border:0;background:transparent;cursor:pointer}.evaluation-account-submit{width:100%;margin-top:8px;min-height:44px}.evaluation-account-login{margin:16px 0 8px!important;font-size:13px}.evaluation-account-login button{border:0;background:transparent;padding:0;color:var(--wine);font:inherit;font-weight:700;cursor:pointer}.evaluation-account-back{border:0;background:transparent;color:var(--muted);padding:8px 0;cursor:pointer;font:inherit;font-size:12px}#evaluation-account-error{color:#a32135;background:#fff1f2;border:1px solid #f0cbd1;border-radius:7px;padding:10px;font-size:12px;margin:10px 0}`;document.head.appendChild(st);}
    passwordToggle.addEventListener("click",()=>{const show=passwordInput.type==="password";passwordInput.type=show?"text":"password";passwordToggle.setAttribute("aria-label",show?"Hide password":"Show password");passwordToggle.setAttribute("aria-pressed",String(show));});

    function save(){sessionStorage.setItem(stateKey,JSON.stringify({model:model.name,storage,area,pin,stage,overallIndex,overallAnswers,physicalAnswers,functionalSelected,warrantyAge,customAge,pendingAction}));}
    function restore(){try{const x=JSON.parse(sessionStorage.getItem(stateKey)||"null");if(!x||x.model!==model.name||x.storage!==storage)return;stage=["overall","physical","functional","warranty"].includes(x.stage)?x.stage:"overall";overallIndex=Number.isInteger(x.overallIndex)?x.overallIndex:0;overallAnswers=Array.isArray(x.overallAnswers)?x.overallAnswers:[];physicalAnswers=x.physicalAnswers&&typeof x.physicalAnswers==="object"?x.physicalAnswers:{};functionalSelected=Array.isArray(x.functionalSelected)?x.functionalSelected:[];warrantyAge=x.warrantyAge??null;customAge=x.customAge||"";pendingAction=x.pendingAction||"";}catch{sessionStorage.removeItem(stateKey);}}
    function summaryGroup(title,rows){const li=document.createElement("li");li.className="evaluation-summary-group";const strong=document.createElement("strong");strong.textContent=title;li.appendChild(strong);const ul=document.createElement("ul");rows.forEach(t=>{const row=document.createElement("li");row.textContent=t;ul.appendChild(row);});li.appendChild(ul);summary.appendChild(li);}
    const accessoryList=[["charger","Original charger of the device",'<rect x="24" y="30" width="24" height="28" rx="4"/><path d="M30 30V16M42 30V16"/>'],["box","Box with the same IMEI",'<path d="M14 26l22-10 22 10v24L36 60 14 50zM14 26l22 10 22-10M36 36v24"/>'],["bill","Bill with the same IMEI",'<path d="M20 12h32v48l-6-4-5 4-5-4-5 4-5-4-6 4zM28 24h16M28 34h16M28 44h10"/>']];
    let accessories=[],draftTimer;
    function accessoryCards(){const h=document.createElement("h3");h.className="accessory-title";h.textContent="Select all accessories you have";grid.appendChild(h);accessoryList.forEach(([key,label,icon])=>grid.appendChild(card(label,`<svg class="functional-illustration" viewBox="0 0 72 72" fill="none" stroke="#70283d" stroke-width="2.5">${icon}</svg>`,accessories.includes(key),()=>{accessories=accessories.includes(key)?accessories.filter(k=>k!==key):[...accessories,key];renderWarranty();})));}
    function report(){const yes=v=>v?"Yes":"No",age=hasFault()?"Skipped (fault reported)":warrantyAge==="custom"?customAge+" month(s)":["Below 3 months","3 to 6 months","6 to 11 months","Above 11 months"][String(warrantyAge).slice(-1)]||"Not answered";return [...overallQuestions.map((q,i)=>["Overall condition",q[0],overallAnswers.find(a=>a.index===i)?.answer||"Not answered"]),...physicalGroups.map(g=>["Physical condition",g.title,physicalAnswers[g.key]||"Not answered"]),...functionalOptions.map(x=>["Functional issue",x[1],yes(functionalSelected.includes(x[0]))]),["Warranty","Age of the mobile",age],...accessoryList.map(a=>["Accessories",a[1],yes(accessories.includes(a[0]))])];}
    function saveDraft(){clearTimeout(draftTimer);draftTimer=setTimeout(()=>fetch("/api/admin/draft",{method:"POST",keepalive:true,credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({brand:selectedBrand,model:model.name,storage,report:report()})}).catch(()=>{}),250);}
// Same chart as server/price.js. Change both together.
const chart = {
  "Screen Condition": { "Minor Spot": 5, "Major Spot": 12 },
  "Touch Glass Condition": { "Minor Scratches or less than 2 scratches": 2, "Heavy Scratches": 5, "Screen Cracked or Glass Broken": 20 },
  "Back Panel Condition": { "Minor Scratches or less than 2 scratches": 2, "Heavy Scratches": 5, "Back Panel Broken": 12 },
  "Center or Side Panel Condition": { "Minor dents or scratches": 2, "Major dents or heavy scratches": 5, "Center panel cracked or buttons missing or bent panel": 15 },
  "Original charger of the device": { No: 1 },
  "Box with the same IMEI": { No: 1 },
  "Bill with the same IMEI": { No: 2 }
};
[["Battery Health is 83% or below or battery issue", 5], ["Front Camera not working", 8], ["Back Camera not working", 12], ["Camera Glass Broken", 5], ["Network problem", 20], ["Speaker not working", 4], ["Mic not working", 4], ["Touch ID or Face ID not working", 15], ["Volume Button not working", 3], ["WiFi or Bluetooth not working", 8], ["Charging Port not working", 6], ["Proximity Sensor not working", 3], ["Power button not working", 4], ["Ear Speaker not working", 4], ["Vibrator not working", 2]]
  .forEach(([fault, percent]) => { chart[fault] = { Yes: percent }; });

function priceFor(upto, report) {
  const applied = new Map();
  for (const [, label, answer] of report) {
    const percent = Object.hasOwn(chart, label) && Object.hasOwn(chart[label], answer) ? chart[label][answer] : 0;
    if (percent) applied.set(label, { label, answer, percent });
  }
  const percent = [...applied.values()].reduce((sum, a) => sum + a.percent, 0);
  const price = Math.round(Number(upto) * Math.max(0, 100 - percent) / 100);
  return { upto: Number(upto), percent, price, applied: [...applied.values()] };
}
    function paintSummary(){saveDraft();summary.innerHTML="";summaryGroup("Overall Condition",overallQuestions.map((q,i)=>{const a=overallAnswers.find(v=>v.index===i);return `${a?a.answer:"Pending"} — ${q[0]}`;}));summaryGroup("Physical Condition",physicalGroups.map(g=>`${physicalAnswers[g.key]||"Pending"} — ${g.title}`));const f=functionalOptions.filter(x=>functionalSelected.includes(x[0])).map(x=>x[1]);const reachedFunctional=["functional","warranty"].includes(stage);summaryGroup("Functional & Accessories",!reachedFunctional?["Pending"]:f.length?f:["No faults selected"]);const warrantyText=hasFault()&&stage==="warranty"?"Skipped — a fault was reported":warrantyAge===null?"Pending":warrantyAge==="custom"?`Device age: ${customAge} month(s)`:(["range-0","range-1","range-2","range-3"].includes(warrantyAge)?["Purchase date below 3 months","Purchase date between 3 to 6 months","Purchase date between 6 to 11 months","Above 11 months"][Number(warrantyAge.slice(-1))]:warrantyAge);summaryGroup("Warranty Condition",[warrantyText]);}
    function setStage(){const order=["overall","physical","functional","warranty"],idx=order.indexOf(stage);if(stageLine)stageLine.querySelectorAll("[data-stage]").forEach(n=>{const ni=order.indexOf(n.dataset.stage);n.classList.toggle("stage-active",ni===idx);n.classList.toggle("stage-done",ni<idx);});progress.style.width=`${stage==="overall"?overallIndex*6.25:stage==="physical"?25:stage==="functional"?50:75}%`;}
    function clearGrid(){grid.innerHTML="";grid.className="evaluation-answer-buttons evaluation-options-grid";}
    function svg(kind){const phone=(back=false,broken=false,mark="")=>`<svg class="condition-illustration" viewBox="0 0 72 88"><rect x="19" y="4" width="34" height="80" rx="5" fill="#fff" stroke="#202124" stroke-width="2.4"/>${back?'<rect x="23" y="10" width="13" height="15" rx="3" fill="#eee" stroke="#222"/><circle cx="28" cy="15" r="2"/><circle cx="28" cy="21" r="2"/>':'<path d="M31 9h10" stroke="#222"/>'}<path d="M31 77h10" stroke="#222"/>${mark}${broken?'<path d="m42 12-7 17 7 5-10 18" stroke="#d7193f" stroke-width="2.5" fill="none"/>':''}</svg>`;const side=(mark="",broken=false)=>`<svg class="condition-illustration" viewBox="0 0 72 88"><path d="M34 5q5-2 5 4v70q0 5-5 4l-3-2V8z" fill="#fff" stroke="#222" stroke-width="2"/>${mark}${broken?'<path d="m35 23-5 12 8 7-8 13" stroke="#d7193f" stroke-width="2.2" fill="none"/>':''}</svg>`;const phones={"screen-clean":phone(),"screen-minor":phone(false,false,'<circle cx="44" cy="24" r="3" fill="#d7193f"/>'),"screen-major":phone(false,false,'<circle cx="43" cy="24" r="5" fill="#d7193f"/><circle cx="31" cy="53" r="3" fill="#d7193f"/>'),"glass-clean":phone(),"glass-minor":phone(false,false,'<path d="m28 36 7 6 5-7" stroke="#d7193f" fill="none"/>'),"glass-heavy":phone(false,false,'<path d="m26 26 8 9-5 7 12 8-7 9" stroke="#d7193f" fill="none"/>'),"glass-broken":phone(false,true),"back-clean":phone(true),"back-minor":phone(true,false,'<path d="m30 43 9 4m-8 5 10 3" stroke="#d7193f"/>'),"back-heavy":phone(true,false,'<path d="m29 38 13 5m-13 7 13 5m-12 7 10 4" stroke="#d7193f"/>'),"back-broken":phone(true,true),"side-clean":side(),"side-minor":side('<path d="m32 36 7 3m-7 8 7 3" stroke="#d7193f"/>'),"side-heavy":side('<path d="m32 26 7 5m-7 13 7 5m-7 12 7 5" stroke="#d7193f"/>'),"side-broken":side('',true)};if(phones[kind])return phones[kind];const shapes={battery:'<rect x="25" y="13" width="22" height="42" rx="4"/><path d="M31 8h10M31 28l6-8-2 9h6l-8 12 2-9z"/>',camera:'<circle cx="36" cy="34" r="13"/><circle cx="36" cy="34" r="5"/>',"camera-back":'<rect x="16" y="18" width="40" height="38" rx="6"/><circle cx="28" cy="30" r="5"/><circle cx="44" cy="30" r="5"/>',"camera-glass":'<circle cx="36" cy="36" r="17"/><path d="m25 25 22 22m0-22L25 47"/>',network:'<path d="M15 49a30 30 0 0 1 42 0M22 42a20 20 0 0 1 28 0M29 35a10 10 0 0 1 14 0"/>',speaker:'<path d="M15 30h10l15-12v36L25 42H15zM47 27q12 9 0 18"/>',mic:'<rect x="29" y="13" width="14" height="31" rx="7"/><path d="M22 34a14 14 0 0 0 28 0M36 48v9"/>',fingerprint:'<path d="M36 13c-12 0-20 9-20 20 0 8 3 13 5 19M36 21c-7 0-12 5-12 12 0 7 2 11 4 16M44 24c5 4 7 10 7 17 0 7-1 12-3 17"/>',volume:'<path d="M14 30h10l13-11v36L24 44H14zM47 28q10 8 0 16"/>',wifi:'<path d="M12 29a36 36 0 0 1 48 0M20 38a24 24 0 0 1 32 0M28 47a12 12 0 0 1 16 0M36 55v1"/>',charging:'<rect x="17" y="17" width="38" height="36" rx="5"/><path d="M32 8v9m8-9v9m-8 36v8m8-8v8m-3-31-7 12h7l-4 9 10-14h-7z"/>',sensor:'<circle cx="36" cy="35" r="17"/><circle cx="36" cy="35" r="7"/>',power:'<path d="M36 10v23M22 18a20 20 0 1 0 28 0"/>',earpiece:'<rect x="17" y="18" width="38" height="42" rx="7"/><path d="M27 25h18"/>',vibrate:'<rect x="25" y="13" width="22" height="42" rx="4"/><path d="M15 22q-7 14 0 27m42-27q7 14 0 27"/>'};return `<svg class="functional-illustration" viewBox="0 0 72 72"><g fill="none" stroke="#171717" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round">${shapes[kind]||shapes.sensor}</g><circle cx="54" cy="54" r="10" fill="#d7193f"/><path d="m50 50 8 8m0-8-8 8" stroke="#fff" stroke-width="2.2"/></svg>`;}
    function card(label,icon,selected,click){const b=document.createElement("button");b.type="button";b.className=`evaluation-option-card${selected?" selected":""}`;b.setAttribute("aria-pressed",String(!!selected));const v=document.createElement("span");v.className="evaluation-option-visual";v.innerHTML=icon;const t=document.createElement("span");t.className="evaluation-option-label";t.textContent=label;b.append(v,t);b.addEventListener("click",click);return b;}
    function renderOverall(){const q=overallQuestions[overallIndex],chosen=overallAnswers.find(a=>a.index===overallIndex)?.answer;document.getElementById("question-count").textContent=`Overall Condition · Question ${overallIndex+1} of 4`;qTitle.textContent=q[0];document.getElementById("evaluation-question-help").textContent=q[1];clearGrid();["Yes","No"].forEach(a=>grid.appendChild(card(a,`<svg class="functional-illustration" viewBox="0 0 72 72"><circle cx="36" cy="36" r="25" fill="#f7f7f7" stroke="#222" stroke-width="2"/><path d="${a==="Yes"?'m22 36 9 9 19-20':'m25 25 22 22m0-22L25 47'}" fill="none" stroke="${a==="Yes"?'#17834b':'#d7193f'}" stroke-width="5" stroke-linecap="round"/></svg>`,chosen===a,()=>{overallAnswers=overallAnswers.filter(x=>x.index!==overallIndex);overallAnswers.push({index:overallIndex,answer:a});overallAnswers.sort((x,y)=>x.index-y.index);renderOverall();save();})));next.disabled=!chosen;next.textContent=overallIndex===3?"Continue to Physical Condition":"Next";setStage();paintSummary();}
    function renderPhysical(){document.getElementById("question-count").textContent="Physical Condition · 4 compulsory sections";qTitle.textContent="Select the condition of each part of your phone";document.getElementById("evaluation-question-help").textContent="Choose exactly one option in every row. The Next button will be enabled only after all four sections have an answer.";clearGrid();grid.classList.add("evaluation-physical-groups");physicalGroups.forEach(group=>{const section=document.createElement("section");section.className="evaluation-physical-group";const heading=document.createElement("h3");heading.textContent=group.title;section.appendChild(heading);const row=document.createElement("div");row.className="evaluation-physical-options";group.options.forEach(([label,ico])=>row.appendChild(card(label,svg(ico),physicalAnswers[group.key]===label,()=>{physicalAnswers[group.key]=label;renderPhysical();save();})));section.appendChild(row);grid.appendChild(section);});const done=physicalGroups.every(g=>Boolean(physicalAnswers[g.key]));next.disabled=!done;next.textContent=done?"Continue to Functional & Accessories":"Select one option in every section";setStage();paintSummary();}
    function renderFunctional(){document.getElementById("question-count").textContent="Functional & Accessories · Optional multi-select";qTitle.textContent="Select all functional or accessory issues";document.getElementById("evaluation-question-help").textContent="Select all faults, select a few, or leave everything unselected if there are no faults.";clearGrid();grid.classList.add("evaluation-functional-grid");functionalOptions.forEach(([key,label,ico])=>grid.appendChild(card(label,svg(ico),functionalSelected.includes(key),()=>{functionalSelected=functionalSelected.includes(key)?functionalSelected.filter(x=>x!==key):[...functionalSelected,key];renderFunctional();save();})));next.disabled=false;next.textContent="Continue to Warranty Condition";setStage();paintSummary();}
    function hasFault(){const overallFault=overallAnswers.some(a=>a.index<3&&a.answer==="No");return overallFault||physicalGroups.some(g=>g.options.find(o=>o[0]===physicalAnswers[g.key])?.[2])||functionalSelected.length>0;}
    function renderWarranty(){document.getElementById("question-count").textContent="Warranty Condition";clearGrid();if(hasFault()){warrantyAge=null;customAge="";qTitle.textContent="Warranty condition";document.getElementById("evaluation-question-help").textContent="A physical or functional fault was reported. The device-age question is skipped as requested.";const note=document.createElement("p");note.className="evaluation-warranty-skip";note.textContent="Device age is not required because a fault was selected in the previous stages.";grid.appendChild(note);next.disabled=false;next.textContent="Complete Evaluation";}else{qTitle.textContent="Age of the mobile";document.getElementById("evaluation-question-help").textContent="Select the purchase-age range, or enter the exact age in months. A valid bill is mandatory for the first three options.";["Purchase date below 3 months","Purchase date between 3 to 6 months","Purchase date between 6 to 11 months","Above 11 months"].forEach((label,i)=>grid.appendChild(card(label,`<svg class="functional-illustration" viewBox="0 0 72 72"><rect x="15" y="17" width="42" height="40" rx="5" fill="#fff" stroke="#222" stroke-width="2.5"/><path d="M24 11v12M48 11v12M15 28h42" stroke="#222" stroke-width="2.5"/><path d="M25 38h6m10 0h6m-22 9h6m10 0h6" stroke="#d7193f" stroke-width="2.5"/></svg>`,warrantyAge===`range-${i}`,()=>{warrantyAge=`range-${i}`;customAge="";renderWarranty();save();})));const box=document.createElement("div");box.className="evaluation-custom-age";box.innerHTML=`<label for="evaluation-custom-age-input">Or enter the device age yourself (months)</label><input id="evaluation-custom-age-input" type="number" min="0" max="240" step="1" inputmode="numeric" placeholder="Example: 14" value="${customAge}"><span>Enter a whole number of months.</span>`;grid.appendChild(box);box.querySelector("input").addEventListener("input",e=>{customAge=e.target.value;const validAge=/^\d+$/.test(customAge.trim())&&Number(customAge)>=0&&Number(customAge)<=240;warrantyAge=validAge?"custom":null;next.disabled=!warrantyAge;next.textContent="Complete Evaluation";paintSummary();save();});next.disabled=warrantyAge===null;next.textContent="Complete Evaluation";}accessoryCards();setStage();paintSummary();}
    function render(){wrap.hidden=false;complete.hidden=true;accountPanel.hidden=true;if(stage==="overall")renderOverall();else if(stage==="physical")renderPhysical();else if(stage==="functional")renderFunctional();else renderWarranty();}
    function showAccount(){save();wrap.hidden=true;complete.hidden=true;accountPanel.hidden=false;accountError.hidden=true;accountError.textContent="";loginError.hidden=true;loginError.textContent="";registerForm.hidden=false;loginForm.hidden=true;switchAuth.textContent="Already have an account? Sign in";accountTitle.textContent="Create your SellEx account";accountDescription.textContent="Sign in or create an account to submit your completed phone evaluation.";accountBack.hidden=false;const b=registerForm.querySelector('button[type="submit"]');b.disabled=false;b.textContent="Continue";}
    function finish(){
      if(!document.getElementById("evaluation-photo-styles")){const style=document.createElement("style");style.id="evaluation-photo-styles";style.textContent=`.evaluation-submit-panel{max-width:560px;padding:8px 0}.evaluation-submit-panel>p{font-size:13px;line-height:1.7;color:var(--muted)}.evaluation-photo-field{padding:15px;margin:14px 0;border:1px solid var(--border);border-radius:9px;background:#fff}.evaluation-photo-field>label{display:block;font-size:13px;font-weight:700;margin-bottom:11px}.evaluation-photo-actions{display:flex;gap:9px;flex-wrap:wrap}.evaluation-photo-button{position:relative;display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 13px;border:1px solid var(--border);border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;color:var(--ink);background:#fafafa}.evaluation-photo-button input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}.evaluation-photo-field small{display:block;color:var(--muted);font-size:11px;margin-top:9px;overflow-wrap:anywhere}#evaluation-submit-error{padding:10px;background:#fff0f1;color:#9e2337;border-radius:6px;font-size:12px}#submit-sell-request{margin-top:12px;min-height:46px}`;document.head.appendChild(style);}
      wrap.hidden=true;accountPanel.hidden=true;complete.hidden=false;progress.style.width="100%";
      complete.innerHTML=`<div class="evaluation-submit-panel">
        <div class="final-device"><img src="${model.image||"/api/admin/model-image?brand="+encodeURIComponent(selectedBrand)+"&model="+encodeURIComponent(model.name)}" alt=""><div><h2>${model.name}</h2><p>${storage}</p></div></div>
        <details class="final-summary"><summary>View summary</summary><table>${report().map(r=>`<tr><td>${r[1]}</td><th>${r[2]}</th></tr>`).join("")}</table></details>
        <h2>Upload your phone photos</h2>
        <p>Please upload clear front and back photos of your phone. You can take a photo using your camera or choose an image/PDF from your device.</p>
        <div class="evaluation-photo-field"><label>Front side of phone</label><div class="evaluation-photo-actions"><label class="evaluation-photo-button">Take front photo<input id="front-camera-photo" type="file" accept="image/*" capture="environment"></label><label class="evaluation-photo-button">Choose front file<input id="front-file-photo" type="file" accept="image/*,application/pdf"></label></div><small id="front-photo-name">No file selected</small></div>
        <div class="evaluation-photo-field"><label>Back side of phone</label><div class="evaluation-photo-actions"><label class="evaluation-photo-button">Take back photo<input id="back-camera-photo" type="file" accept="image/*" capture="environment"></label><label class="evaluation-photo-button">Choose back file<input id="back-file-photo" type="file" accept="image/*,application/pdf"></label></div><small id="back-photo-name">No file selected</small></div>
        <p id="evaluation-submit-error" role="alert" hidden></p>
        <button class="sellex-primary-button" id="submit-sell-request" type="button">Show my best price</button>
        <p id="best-price" role="status"></p>
        <h3 class="ask-text">Would you like to see your best price?</h3>
      </div>`;
      const picture=complete.querySelector(".final-device img");picture.onerror=()=>{picture.onerror=null;picture.src="/api/admin/model-image?draw=1&brand="+encodeURIComponent(selectedBrand)+"&model="+encodeURIComponent(model.name);};
      const shrinkPhoto=async file=>{
        if(!file.type.startsWith("image/"))return file;
        try{
          const img=await createImageBitmap(file);
          for(const [max,quality] of [[1600,.82],[1280,.75],[960,.7]]){
            const k=Math.min(1,max/Math.max(img.width,img.height)),c=document.createElement("canvas");
            c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
            c.getContext("2d").drawImage(img,0,0,c.width,c.height);
            const blob=await new Promise(done=>c.toBlob(done,"image/jpeg",quality));
            if(blob&&blob.size<=1024*1024)return new File([blob],file.name.replace(/\.[^.]*$/,"")+".jpg",{type:"image/jpeg"});
          }
        }catch(e){}
        return file;
      };
      const bind=(side,id)=>document.getElementById(id).addEventListener("change",async event=>{
        let file=event.target.files&&event.target.files[0];if(!file)return;file=await shrinkPhoto(file);
        if(file.size>1024*1024){event.target.value="";selectedPhotos[side]=null;document.getElementById(side+"-photo-name").textContent="Choose a smaller file.";return;}
        if(!(file.type==="application/pdf"||file.type.startsWith("image/"))){event.target.value="";selectedPhotos[side]=null;document.getElementById(side+"-photo-name").textContent="Choose an image or PDF file.";return;}
        selectedPhotos[side]=file;document.getElementById(side+"-photo-name").textContent=file.name+" ("+(file.size/1024).toFixed(0)+" KB)";
        const other=side==="front"?"front-file-photo":"back-file-photo";
        const camera=side+"-camera-photo";
        if(id===other)document.getElementById(camera).value="";else document.getElementById(other).value="";
      });
      bind("front","front-camera-photo");bind("front","front-file-photo");bind("back","back-camera-photo");bind("back","back-file-photo");
      document.getElementById("submit-sell-request").addEventListener("click",async()=>{
        const error=document.getElementById("evaluation-submit-error"),button=document.getElementById("submit-sell-request");
        error.hidden=true;
        const panel=complete.querySelector(".evaluation-submit-panel");
        if(!button.dataset.step){button.dataset.step="ask";panel.classList.add("step-ask");button.textContent="Yes, proceed";saveDraft();return;}
        if(!signedIn){pendingAction="submit";showAccount();return;}
        if(button.dataset.confirmed!=="yes"){
          try{const r=await fetch(`/api/admin/public-price?brand=${encodeURIComponent(selectedBrand)}&model=${encodeURIComponent(model.name)}&storage=${encodeURIComponent(storage)}`,{credentials:"include",cache:"no-store"});
          const found=await r.json().catch(()=>({}));
          if(!found.available)throw new Error(r.ok?"No get upto price is set for this model and storage.":"Server error "+r.status+".");
          const d=priceFor(found.price,report());
          document.getElementById("best-price").innerHTML=`<small>Get upto ₹${d.upto.toLocaleString("en-IN")}</small><div>Your best price: ₹${d.price.toLocaleString("en-IN")}</div><small>${d.percent?d.applied.map(x=>x.label+(x.answer==="Yes"?"":": "+x.answer)+" (−"+x.percent+"%)").join("<br>"):"No deductions"}<br>The final amount is confirmed after inspection.</small>`;
          panel.classList.add("step-price");
          confirmedQuote=d.price;
          button.dataset.confirmed="yes";button.dataset.priceAccepted="";button.textContent="Yes, proceed";error.hidden=true;}catch(e){error.textContent="The price could not be loaded. "+e.message;error.hidden=false;}
          return;}
        if(button.dataset.priceAccepted!=="yes"){button.dataset.priceAccepted="yes";button.textContent="Submit sell request";return;}
        if(!signedIn){pendingAction="submit";showAccount();return;}
        if(!selectedPhotos.front||!selectedPhotos.back){error.textContent="Please upload both the front and back photos before submitting your sell request.";error.hidden=false;return;}
        button.disabled=true;button.textContent="Submitting…";
        const form=new FormData();
        if(selectedPhotos.front)form.append("frontPhoto",selectedPhotos.front);if(selectedPhotos.back)form.append("backPhoto",selectedPhotos.back);
        form.append("quotedPrice",String(confirmedQuote));
        form.append("deviceDetails",JSON.stringify({brand:selectedBrand,model:model.name,storage,area,pincode:pin,city:params.get("city")||"Bengaluru"}));
        form.append("evaluationSummary",JSON.stringify({
          overallQuestions:overallQuestions.map((q,index)=>({question:q[0],help:q[1],answer:overallAnswers.find(a=>a.index===index)?.answer||null})),
          overallAnswers,physicalGroups:physicalGroups.map(g=>({key:g.key,title:g.title,answer:physicalAnswers[g.key]||null})),
          physicalAnswers,functionalIssues:functionalOptions.filter(x=>functionalSelected.includes(x[0])).map(x=>({key:x[0],label:x[1]})),
          functionalSelected,warranty:{value:warrantyAge,customAgeMonths:customAge||null,skipped:hasFault()},hasFault:hasFault(),report:report()
        }));
        try{
          const response=await fetch("/api/admin/requests",{method:"POST",credentials:"include",body:form});
          const result=await response.json().catch(()=>({}));
          if(!response.ok||!result.success)throw new Error(result.message||"Your request could not be submitted.");
          complete.querySelector(".evaluation-submit-panel").innerHTML=`<h2>Sell request submitted successfully</h2><p>Your application has been saved to SellEx. Your request ID is <strong>${result.request.request_id}</strong>.</p><p>You can view your request from your account profile.</p><button class="sellex-primary-button" id="evaluation-home-button" type="button">Back to Home</button>`;
          document.getElementById("evaluation-home-button").addEventListener("click",()=>{sessionStorage.removeItem(stateKey);location.assign("index.html");});
        }catch(err){error.textContent=err.message;error.hidden=false;button.disabled=false;button.textContent="Submit Sell Request";}
      });
      paintSummary();
    }
    function resumeAuth(){signedIn=true;window.dispatchEvent(new Event("sellex:signed-in"));saveDraft();authChecked=true;accountPanel.hidden=true;if(pendingAction==="submit"){pendingAction="";save();complete.hidden=false;const submit=document.getElementById("submit-sell-request");if(submit){submit.click();return;}}if(pendingAction==="finish"){pendingAction="";save();finish();return;}if(pendingAction==="resume-next"){pendingAction="";stage="overall";overallIndex=1;}save();render();}
    async function checkAuth(){try{const r=await fetch("/api/auth/me",{credentials:"include",headers:{Accept:"application/json"}});if(r.ok){signedIn=true;authChecked=true;return true;}if(r.status===401||r.status===403){signedIn=false;authChecked=true;return false;}throw new Error("Could not verify your account session. Please refresh and try again.");}catch(e){authChecked=false;next.disabled=true;accountError.textContent=e.message;accountError.hidden=false;return null;}}
    next.addEventListener("click",()=>{if(!authChecked||next.disabled)return;if(stage==="overall"){const a=overallAnswers.find(x=>x.index===overallIndex);if(!a)return;if(overallIndex<3)overallIndex++;else stage="physical";}else if(stage==="physical"){if(!physicalGroups.every(g=>physicalAnswers[g.key]))return;stage="functional";}else if(stage==="functional")stage="warranty";else if(stage==="warranty"){if(!hasFault()&&warrantyAge===null)return;finish();return;}save();render();});
    accountBack.addEventListener("click",()=>{const wasSubmitting=pendingAction==="submit";pendingAction="";save();if(wasSubmitting){accountPanel.hidden=true;wrap.hidden=true;complete.hidden=false;return;}render();});
    switchAuth.addEventListener("click",()=>{const showLogin=loginForm.hidden;registerForm.hidden=showLogin;loginForm.hidden=!showLogin;accountTitle.textContent=showLogin?"Sign in to SellEx":"Create your SellEx account";accountDescription.textContent=showLogin?"Sign in to submit your completed phone evaluation.":"Create an account to submit your completed phone evaluation.";switchAuth.textContent=showLogin?"New to SellEx? Create an account":"Already have an account? Sign in";accountError.hidden=true;loginError.hidden=true;});
    loginForm.addEventListener("submit",async e=>{e.preventDefault();loginError.hidden=true;const submit=loginForm.querySelector('button[type="submit"]');const email=loginEmail.value.trim(),password=loginPassword.value;if(!email||!password){loginError.textContent="Enter your Gmail or phone number and password.";loginError.hidden=false;return;}submit.disabled=true;submit.textContent="Signing in…";try{const r=await fetch("/api/auth/login",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({identifier:email,password})});const result=await r.json().catch(()=>({}));if(!r.ok||!result.success||result.role==="ADMIN"||result.role==="ANALYST")throw new Error(result.message||"Unable to sign in to your customer account.");if(await checkAuth()!==true)throw new Error("Your sign-in could not be verified. Please try again.");resumeAuth();}catch(err){loginError.textContent=err.message;loginError.hidden=false;submit.disabled=false;submit.textContent="Sign in and continue";}});
    registerForm.addEventListener("submit",async e=>{e.preventDefault();accountError.hidden=true;const submit=registerForm.querySelector('button[type="submit"]');const fullName=document.getElementById("evaluation-full-name").value.trim(),mobile=document.getElementById("evaluation-mobile").value.trim(),email=document.getElementById("evaluation-email").value.trim(),password=passwordInput.value;if(!fullName||!mobile||!email||!password){accountError.textContent="Please complete all fields.";accountError.hidden=false;return;}if(!/^[6-9]\d{9}$/.test(mobile)){accountError.textContent="Enter a valid 10-digit Indian mobile number.";accountError.hidden=false;return;}if(!/^[a-zA-Z0-9._%+-]+@gmail\.com$/i.test(email)){accountError.textContent="Please enter a valid Gmail address.";accountError.hidden=false;return;}if(password.length<8){accountError.textContent="Your password must contain at least 8 characters.";accountError.hidden=false;return;}save();submit.disabled=true;submit.textContent="Creating account…";try{const r=await fetch("/api/auth/register",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({fullName,mobileNumber:`+91${mobile}`,email,password,confirmPassword:password,city:params.get("city")||"Bengaluru"})});const result=await r.json().catch(()=>({}));if(!r.ok||result.success===false)throw new Error(result.message||"Unable to create your account. Please try again.");const customer=result.customer||result.user||result.data?.customer,button=document.querySelector(".account-button"),name=customer?.full_name||customer?.fullName||fullName;if(button){button.href="profile.html";button.setAttribute("aria-label","My profile");const span=button.querySelector("span");if(span)span.textContent=name;}submit.textContent="Verifying account…";if(await checkAuth()!==true)throw new Error("Your account was created, but your sign-in session could not be verified. Please sign in to continue.");resumeAuth();}catch(err){accountError.textContent=err.message;accountError.hidden=false;submit.disabled=false;submit.textContent="Continue";}});
    restore();paintSummary();render();
    (async()=>{const ok=await checkAuth();if(ok===null)return;if(ok){if(pendingAction)resumeAuth();else render();}else render();})();
  }
})();